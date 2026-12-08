import { describe, expect, it } from 'vitest';
import { LocalRepo, type Storage } from './localRepo';
import {
  INVITE_INVALID,
  actorFor,
  createExpense,
  createGroup,
  createInvite,
  deleteVotesMissing,
  editGroup,
  everyoneAgreedToDelete,
  isGroupOwner,
  linkEvent,
  setExpenseDeleted,
  spendInvite,
  unvoteDelete,
  updateExpense,
  voteDelete,
  type ExpenseDraft,
} from './ops';
import { type ActivityEvent, type Expense, type Group } from '../domain/types';

class MemoryStorage implements Storage {
  private m = new Map<string, string>();
  getItem(k: string) {
    return this.m.get(k) ?? null;
  }
  setItem(k: string, v: string) {
    this.m.set(k, v);
  }
  removeItem(k: string) {
    this.m.delete(k);
  }
}

const gabo = { uid: 'uid-gabo', name: 'Gabo' };
const imman = { uid: 'uid-imman', name: 'Imman' };

function newGroup() {
  return createGroup({ name: 'Casa', emoji: '🏠', currency: 'EUR', memberNames: ['Gabo', 'Imman', ' '], meIndex: 0 }, gabo, 1000);
}

function draft(group: Group, p: Partial<ExpenseDraft> = {}): ExpenseDraft {
  const [g, i] = group.members;
  return {
    kind: 'expense',
    title: 'Super',
    category: '🛒',
    amount: 2000,
    date: '2026-12-05',
    payers: { [g.id]: 2000 },
    splitMode: 'equal',
    split: { [g.id]: 1, [i.id]: 1 },
    ...p,
  };
}

const next = <T,>(subscribe: (cb: (v: T) => void) => () => void) =>
  new Promise<T>((resolve) => {
    const un = subscribe((v) => {
      un();
      resolve(v);
    });
  });

describe('ops', () => {
  it('createGroup descarta nombres vacíos y vincula al creador', () => {
    const { group } = newGroup();
    expect(group.members.map((m) => m.name)).toEqual(['Gabo', 'Imman']);
    expect(group.links[gabo.uid]).toBe(group.members[0].id);
    expect(group.memberUids).toEqual([gabo.uid]);
  });

  it('createExpense registra quién y cuándo, y deja resumen en el grupo', () => {
    const { group } = newGroup();
    const w = createExpense(group, draft(group), gabo, 5000);
    expect(w.expense).toMatchObject({ createdBy: gabo, updatedBy: gabo, createdAt: 5000, updatedAt: 5000 });
    expect(w.event).toMatchObject({ type: 'expense.created', actor: gabo, title: 'Super' });
    expect(w.groupPatch.lastActivity).toMatchObject({ type: 'expense.created', at: 5000 });
  });

  it('updateExpense guarda el autor de la edición y los cambios; null si no cambió nada', () => {
    const { group } = newGroup();
    const created = createExpense(group, draft(group), gabo, 5000).expense!;
    expect(updateExpense(group, created, draft(group), imman, 6000)).toBeNull();
    const w = updateExpense(group, created, draft(group, { title: 'Supermercado' }), imman, 6000)!;
    expect(w.expense).toMatchObject({ createdBy: gabo, updatedBy: imman, updatedAt: 6000 });
    expect(w.event.changes).toEqual([{ field: 'title', label: 'Título', before: 'Super', after: 'Supermercado' }]);
  });

  it('borrar y restaurar dejan rastro', () => {
    const { group } = newGroup();
    const e = createExpense(group, draft(group), gabo).expense!;
    expect(setExpenseDeleted(group, e, true, imman).event.type).toBe('expense.deleted');
    expect(setExpenseDeleted(group, e, false, imman).event.type).toBe('expense.restored');
  });

  it('editGroup detecta cambios de nombre y participantes', () => {
    const { group } = newGroup();
    expect(editGroup(group, { name: group.name, emoji: group.emoji, members: group.members }, gabo)).toBeNull();
    const r = editGroup(group, { name: 'Casa 2', emoji: group.emoji, members: [...group.members, { id: 'x', name: 'Ali' }] }, gabo)!;
    expect(r.event.changes!.map((c) => c.field)).toEqual(['name', 'members']);
  });

  it('actorFor usa el nombre del miembro vinculado', () => {
    const { group } = newGroup();
    const linked = { ...group, ...linkEvent(group, imman, group.members[1].id).groupPatch };
    expect(actorFor(linked, imman.uid, 'Cuenta de Google')).toEqual({ uid: imman.uid, name: 'Imman' });
    expect(actorFor(group, 'otro', 'Cuenta de Google')).toEqual({ uid: 'otro', name: 'Cuenta de Google' });
  });
});

describe('LocalRepo', () => {
  it('guarda gasto + actividad juntos y lo notifica en vivo', async () => {
    const repo = new LocalRepo(new MemoryStorage());
    const { group, event } = newGroup();
    await repo.addGroup(group, event);
    await repo.commit(createExpense(group, draft(group), gabo));

    const [groups, expenses, activity] = await Promise.all([
      next<Group[]>((cb) => repo.watchGroups(gabo.uid, cb)),
      next<Expense[]>((cb) => repo.watchExpenses(group.id, cb)),
      next<ActivityEvent[]>((cb) => repo.watchActivity(group.id, cb)),
    ]);
    expect(groups).toHaveLength(1);
    expect(groups[0].lastActivity?.type).toBe('expense.created');
    expect(expenses).toHaveLength(1);
    expect(activity.map((a) => a.type)).toEqual(['expense.created', 'group.created']);
  });

  it('otra cuenta no ve el grupo hasta unirse', async () => {
    const repo = new LocalRepo(new MemoryStorage());
    const { group, event } = newGroup();
    await repo.addGroup(group, event);
    expect(await next<Group[]>((cb) => repo.watchGroups(imman.uid, cb))).toHaveLength(0);
    const invite = createInvite(group, gabo.uid);
    await repo.createInvite(invite);
    await repo.join(group.id, invite.id, imman.uid);
    const [g] = await next<Group[]>((cb) => repo.watchGroups(imman.uid, cb));
    expect(g.memberUids).toEqual([gabo.uid, imman.uid]);
    expect(g.joinedVia).toEqual({ [imman.uid]: invite.id });
  });

  describe('borrar entre todos', () => {
    // Gabo e Imman, cada uno en su nombre: así queda un grupo ya armado de verdad.
    const shared = () => {
      const { group } = newGroup();
      const [g1, i1] = group.members;
      return { ...group, memberUids: [gabo.uid, imman.uid], links: { [gabo.uid]: g1.id, [imman.uid]: i1.id } };
    };

    it('mientras falte alguien el grupo queda archivado y no se borra', () => {
      const g = shared();
      const r = voteDelete(g, gabo.uid)!;
      expect(r.groupPatch.deleteVotes).toEqual([gabo.uid]);
      expect(r.groupPatch.archived).toBe(true);
      const after = { ...g, ...r.groupPatch };
      expect(deleteVotesMissing(after)).toBe(1);
      expect(everyoneAgreedToDelete(after)).toBe(false);
    });

    it('cuando aceptan todas las cuentas, el grupo se puede borrar', () => {
      const g = shared();
      const one = { ...g, ...voteDelete(g, gabo.uid)!.groupPatch };
      const both = { ...one, ...voteDelete(one, imman.uid)!.groupPatch };
      expect(deleteVotesMissing(both)).toBe(0);
      expect(everyoneAgreedToDelete(both)).toBe(true);
    });

    it('cuenta la gente, no las sesiones: dos cuentas en el mismo nombre valen un voto', () => {
      const { group } = newGroup();
      const [g1, i1] = group.members;
      // Imman entró dos veces con el link, así que hay tres cuentas para dos nombres.
      const tres = {
        ...group,
        memberUids: [gabo.uid, imman.uid, 'uid-imman-viejo'],
        links: { [gabo.uid]: g1.id, [imman.uid]: i1.id, 'uid-imman-viejo': i1.id },
      };
      expect(deleteVotesMissing(tres)).toBe(2);

      const uno = { ...tres, ...voteDelete(tres, gabo.uid)!.groupPatch };
      expect(deleteVotesMissing(uno)).toBe(1);

      // Imman vota una vez y se lleva su sesión vieja con él: con dos votos alcanza.
      const dos = { ...uno, ...voteDelete(uno, imman.uid)!.groupPatch };
      expect(dos.deleteVotes).toContain('uid-imman-viejo');
      expect(deleteVotesMissing(dos)).toBe(0);
      expect(everyoneAgreedToDelete(dos)).toBe(true);

      // Y si se arrepiente, también saca las dos.
      const nada = { ...dos, ...unvoteDelete(dos, 'uid-imman-viejo')!.groupPatch };
      expect(nada.deleteVotes).toEqual([gabo.uid]);
      expect(deleteVotesMissing(nada)).toBe(1);
    });

    it('la cuenta que entró y no eligió nombre no cuenta como persona ni bloquea el borrado', () => {
      const g = shared();
      // Alguien abrió el link, entró y nunca eligió quién era.
      const conCuriosa = { ...g, memberUids: [...g.memberUids, 'uid-curiosa'] };
      expect(deleteVotesMissing(conCuriosa)).toBe(2);

      const uno = { ...conCuriosa, ...voteDelete(conCuriosa, gabo.uid)!.groupPatch };
      expect(deleteVotesMissing(uno)).toBe(1);
      expect(everyoneAgreedToDelete(uno)).toBe(false);

      // Con Gabo e Imman alcanza, y la curiosa se va con ellos para que Firestore deje borrarlo.
      const dos = { ...uno, ...voteDelete(uno, imman.uid)!.groupPatch };
      expect(deleteVotesMissing(dos)).toBe(0);
      expect(everyoneAgreedToDelete(dos)).toBe(true);
      expect(dos.deleteVotes).toContain('uid-curiosa');

      // Si alguno se arrepiente, la curiosa también sale de la lista.
      const nada = { ...dos, ...unvoteDelete(dos, imman.uid)!.groupPatch };
      expect(nada.deleteVotes).toEqual([gabo.uid]);
      expect(everyoneAgreedToDelete(nada)).toBe(false);
    });

    it('aceptar dos veces no suma, y arrepentirse desarchiva', () => {
      const g = shared();
      const one = { ...g, ...voteDelete(g, gabo.uid)!.groupPatch };
      expect(voteDelete(one, gabo.uid)).toBeNull();
      const undone = { ...one, ...unvoteDelete(one, gabo.uid)!.groupPatch };
      expect(undone.deleteVotes).toEqual([]);
      expect(undone.archived).toBe(false);
      expect(everyoneAgreedToDelete(undone)).toBe(false);
      expect(unvoteDelete(undone, gabo.uid)).toBeNull();
    });

    it('quien no es del grupo no puede aceptar, y un grupo sin cuentas no se borra solo', () => {
      expect(voteDelete(shared(), 'uid-ajeno')).toBeNull();
      expect(everyoneAgreedToDelete({ ...shared(), memberUids: [], deleteVotes: [] })).toBe(false);
    });

    it('el repo borra el grupo entero cuando lo aceptaron todos', async () => {
      const repo = new LocalRepo(new MemoryStorage());
      const { group, event } = newGroup();
      await repo.addGroup(group, event);
      const invite = createInvite(group, gabo.uid);
      await repo.createInvite(invite);
      await repo.join(group.id, invite.id, imman.uid);
      let [g] = await next<Group[]>((cb) => repo.watchGroups(gabo.uid, cb));
      // Imman elige su nombre al entrar: hasta que lo hace no es una persona del grupo.
      const link = linkEvent(g, { uid: imman.uid, name: 'Imman' }, g.members[1].id);
      await repo.patchGroup(g.id, link.groupPatch, link.event);
      [g] = await next<Group[]>((cb) => repo.watchGroups(gabo.uid, cb));
      const one = voteDelete(g, gabo.uid)!;
      await repo.patchGroup(g.id, one.groupPatch, one.event);
      const two = voteDelete({ ...g, ...one.groupPatch }, imman.uid)!;
      await repo.patchGroup(g.id, two.groupPatch, two.event);
      await repo.removeGroups([g.id], gabo.uid);
      // Se fue para los dos, no solo para quien lo borró.
      expect(await next<Group[]>((cb) => repo.watchGroups(gabo.uid, cb))).toHaveLength(0);
      expect(await next<Group[]>((cb) => repo.watchGroups(imman.uid, cb))).toHaveLength(0);
    });
  });

  describe('links de invitación', () => {
    const third = { uid: 'uid-tercero', name: 'Tercero' };

    it('un solo link sirve para todo el grupo; el que ya entró puede volver a abrirlo', async () => {
      const repo = new LocalRepo(new MemoryStorage());
      const { group, event } = newGroup();
      await repo.addGroup(group, event);
      const invite = createInvite(group, gabo.uid);
      await repo.createInvite(invite);
      await repo.join(group.id, invite.id, imman.uid);
      await repo.join(group.id, invite.id, imman.uid); // abrirlo de nuevo no falla
      await repo.join(group.id, invite.id, third.uid);
      await repo.join(group.id, invite.id, 'uid-cuarto');
      expect(await next<Group[]>((cb) => repo.watchGroups(third.uid, cb))).toHaveLength(1);
      const [g] = await next<Group[]>((cb) => repo.watchGroups(gabo.uid, cb));
      expect(g.memberUids).toEqual([gabo.uid, imman.uid, third.uid, 'uid-cuarto']);
    });

    it('cualquier miembro puede hacer un link, no solo quien creó el grupo', async () => {
      const repo = new LocalRepo(new MemoryStorage());
      const { group, event } = newGroup();
      await repo.addGroup(group, event);
      const joined = { ...group, memberUids: [gabo.uid, imman.uid] };
      expect(isGroupOwner(joined, gabo.uid)).toBe(true);
      const invite = createInvite(joined, imman.uid);
      expect(invite.createdBy).toBe(imman.uid);
      await repo.createInvite(invite);
      await repo.join(group.id, invite.id, third.uid);
      expect(await next<Group[]>((cb) => repo.watchGroups(third.uid, cb))).toHaveLength(1);
    });

    it('un código inexistente o de otro grupo no sirve; quien ya entró no se anota dos veces', async () => {
      const repo = new LocalRepo(new MemoryStorage());
      const a = newGroup();
      const b = newGroup();
      await repo.addGroup(a.group, a.event);
      await repo.addGroup(b.group, b.event);
      const invA = createInvite(a.group, gabo.uid);
      await repo.createInvite(invA);
      await expect(repo.join(a.group.id, 'no-existe', imman.uid)).rejects.toThrow(INVITE_INVALID);
      await expect(repo.join(b.group.id, invA.id, imman.uid)).rejects.toThrow(INVITE_INVALID);
      await repo.join(a.group.id, invA.id, gabo.uid); // el creador abre su propio link
      await repo.join(a.group.id, invA.id, imman.uid);
      expect(spendInvite({ ...invA, usedBy: [imman.uid] }, a.group.id, imman.uid).usedBy).toEqual([imman.uid]);
    });

    it('los links sobreviven a recargar los datos guardados', async () => {
      const storage = new MemoryStorage();
      const repo = new LocalRepo(storage);
      const { group, event } = newGroup();
      await repo.addGroup(group, event);
      const invite = createInvite(group, gabo.uid);
      await repo.createInvite(invite);
      await new LocalRepo(storage).join(group.id, invite.id, imman.uid);
      await new LocalRepo(storage).join(group.id, invite.id, third.uid);
      const [g] = await next<Group[]>((cb) => new LocalRepo(storage).watchGroups(gabo.uid, cb));
      expect(g.memberUids).toEqual([gabo.uid, imman.uid, third.uid]);
    });
  });

  it('la sesión persiste y se puede renombrar', async () => {
    const storage = new MemoryStorage();
    const repo = new LocalRepo(storage);
    await repo.signIn('Gabo');
    await repo.rename('Gabriel');
    const s = await next<{ name: string } | null>((cb) => new LocalRepo(storage).watchSession(cb));
    expect(s?.name).toBe('Gabriel');
  });
});
