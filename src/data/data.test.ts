import { describe, expect, it } from 'vitest';
import { LocalRepo, type Storage } from './localRepo';
import { actorFor, createExpense, createGroup, editGroup, linkEvent, setExpenseDeleted, updateExpense, type ExpenseDraft } from './ops';
import type { ActivityEvent, Expense, Group } from '../domain/types';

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
    await repo.join(group.id, imman.uid);
    expect(await next<Group[]>((cb) => repo.watchGroups(imman.uid, cb))).toHaveLength(1);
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
