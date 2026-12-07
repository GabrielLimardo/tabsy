import { diffExpense } from '../domain/diff';
import { DEFAULT_REQUIRED, MAX_INVITE_USES, type ActivityEvent, type Invite, type ActivitySummary, type Actor, type Expense, type Group, type Member, type RequiredFields } from '../domain/types';

/**
 * Operaciones puras: dado el estado actual y lo que quiere hacer el usuario, devuelven
 * qué documentos escribir (gasto, evento de actividad, resumen en el grupo).
 * Los dos backends (local y Firebase) persisten exactamente esto, así el historial
 * se comporta igual en ambos.
 */

/** IDs aleatorios que también funcionan fuera de HTTPS (crypto.randomUUID no existe en http://192.168…). */
export function newId(len = 20): string {
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
  const bytes = new Uint8Array(len);
  crypto.getRandomValues(bytes);
  let out = '';
  for (const b of bytes) out += alphabet[b % alphabet.length];
  return out;
}

export interface Write {
  expense?: Expense;
  event: ActivityEvent;
  groupPatch: Partial<Group>;
}

function summary(e: ActivityEvent): ActivitySummary {
  return { type: e.type, actor: e.actor, at: e.at, title: e.title };
}

function event(groupId: string, actor: Actor, at: number, rest: Omit<ActivityEvent, 'id' | 'groupId' | 'actor' | 'at'>): ActivityEvent {
  return { id: newId(), groupId, actor, at, ...rest };
}

export type ExpenseDraft = Omit<Expense, 'id' | 'groupId' | 'createdBy' | 'createdAt' | 'updatedBy' | 'updatedAt' | 'deleted'>;

export function createExpense(group: Group, draft: ExpenseDraft, actor: Actor, now = Date.now()): Write {
  const expense: Expense = { ...draft, id: newId(), groupId: group.id, createdBy: actor, createdAt: now, updatedBy: actor, updatedAt: now };
  const ev = event(group.id, actor, now, { type: 'expense.created', expenseId: expense.id, title: expense.title, amount: expense.amount });
  return { expense, event: ev, groupPatch: { lastActivity: summary(ev), updatedAt: now } };
}

/** Devuelve null si no cambió nada (no ensuciamos el historial). */
export function updateExpense(group: Group, before: Expense, draft: ExpenseDraft, actor: Actor, now = Date.now()): Write | null {
  const after: Expense = { ...before, ...draft, updatedBy: actor, updatedAt: now };
  const changes = diffExpense(before, after, group.members, group.currency);
  if (!changes.length) return null;
  const ev = event(group.id, actor, now, { type: 'expense.updated', expenseId: after.id, title: after.title, amount: after.amount, changes });
  return { expense: after, event: ev, groupPatch: { lastActivity: summary(ev), updatedAt: now } };
}

export function setExpenseDeleted(group: Group, e: Expense, deleted: boolean, actor: Actor, now = Date.now()): Write {
  const expense: Expense = { ...e, deleted, updatedBy: actor, updatedAt: now };
  const ev = event(group.id, actor, now, {
    type: deleted ? 'expense.deleted' : 'expense.restored',
    expenseId: e.id,
    title: e.title,
    amount: e.amount,
  });
  return { expense, event: ev, groupPatch: { lastActivity: summary(ev), updatedAt: now } };
}

export interface GroupDraft {
  name: string;
  emoji: string;
  currency: string;
  memberNames: string[];
  /** Índice en memberNames de quien crea el grupo. */
  meIndex: number;
}

export function createGroup(draft: GroupDraft, actor: Actor, now = Date.now()): { group: Group; event: ActivityEvent } {
  const members: Member[] = draft.memberNames.map((name) => ({ id: newId(8), name: name.trim() })).filter((m) => m.name);
  const me = members[Math.min(draft.meIndex, members.length - 1)];
  const id = newId();
  const ev = event(id, actor, now, { type: 'group.created', title: draft.name.trim() });
  const group: Group = {
    id,
    name: draft.name.trim(),
    emoji: draft.emoji,
    currency: draft.currency,
    members,
    links: me ? { [actor.uid]: me.id } : {},
    memberUids: [actor.uid],
    createdAt: now,
    updatedAt: now,
    lastActivity: summary(ev),
  };
  return { group, event: ev };
}

export function editGroup(
  group: Group,
  patch: Pick<Group, 'name' | 'emoji' | 'members'> & { archived?: boolean; required?: RequiredFields },
  actor: Actor,
  now = Date.now(),
): { groupPatch: Partial<Group>; event: ActivityEvent } | null {
  const changes: ActivityEvent['changes'] = [];
  if (patch.name !== group.name) changes.push({ field: 'name', label: 'Nombre', before: group.name, after: patch.name });
  if (patch.emoji !== group.emoji) changes.push({ field: 'emoji', label: 'Emoji', before: group.emoji, after: patch.emoji });
  const names = (ms: Member[]) => ms.map((m) => m.name).join(', ');
  if (names(patch.members) !== names(group.members))
    changes.push({ field: 'members', label: 'Participantes', before: names(group.members), after: names(patch.members) });
  if (Boolean(patch.archived) !== Boolean(group.archived))
    changes.push({ field: 'archived', label: 'Archivado', before: group.archived ? 'sí' : 'no', after: patch.archived ? 'sí' : 'no' });
  if (patch.required) {
    const describe = (r: RequiredFields) =>
      [r.title && 'Título', r.category && 'Categoría', r.note && 'Nota'].filter(Boolean).join(', ') || '—';
    const before = describe(group.required ?? DEFAULT_REQUIRED);
    const after = describe(patch.required);
    if (before !== after) changes.push({ field: 'required', label: 'Obligatorios', before, after });
  }
  if (!changes.length) return null;
  const ev = event(group.id, actor, now, { type: 'group.updated', title: patch.name, changes });
  return { groupPatch: { ...patch, lastActivity: summary(ev), updatedAt: now }, event: ev };
}

export function linkEvent(group: Group, actor: Actor, memberId: string, now = Date.now()): { groupPatch: Partial<Group>; event: ActivityEvent } {
  const name = group.members.find((m) => m.id === memberId)?.name ?? actor.name;
  const ev = event(group.id, actor, now, { type: 'member.joined', title: name });
  return {
    groupPatch: { links: { ...group.links, [actor.uid]: memberId }, lastActivity: summary(ev), updatedAt: now },
    event: ev,
  };
}

/** Nombre visible del usuario dentro de un grupo: el del miembro que eligió ser. */
export function actorFor(group: Group | undefined, uid: string, fallbackName: string): Actor {
  const memberId = group?.links[uid];
  const name = group?.members.find((m) => m.id === memberId)?.name ?? fallbackName;
  return { uid, name };
}

// ── Invitaciones ────────────────────────────────────────────────────────

/** Quien creó el grupo (el primero en memberUids: las reglas de Firestore obligan a crearlo así). */
export function isGroupOwner(group: Group, uid: string): boolean {
  return group.memberUids[0] === uid;
}

/** Solo quien creó el grupo puede hacer links para más de un dispositivo. */
export function createInvite(group: Group, uid: string, maxUses = 1, now = Date.now()): Invite {
  const uses = isGroupOwner(group, uid) ? Math.min(Math.max(1, Math.floor(maxUses)), MAX_INVITE_USES) : 1;
  return { id: newId(24), groupId: group.id, createdBy: uid, createdAt: now, maxUses: uses, usedBy: [] };
}

export const INVITE_INVALID = 'Este link de invitación no es válido. Pedí uno nuevo a alguien del grupo.';
export const INVITE_USED = 'Este link ya se usó. Pedí uno nuevo a alguien del grupo.';

/**
 * ¿Puede `uid` entrar con este link? Devuelve el link con el uso sumado, el mismo si ya lo había usado,
 * o tira un error (texto en español, se traduce al mostrarlo).
 */
export function spendInvite(invite: Invite | null | undefined, groupId: string, uid: string): Invite {
  if (!invite || invite.groupId !== groupId) throw new Error(INVITE_INVALID);
  if (invite.usedBy.includes(uid)) return invite;
  if (invite.usedBy.length >= invite.maxUses) throw new Error(INVITE_USED);
  return { ...invite, usedBy: [...invite.usedBy, uid] };
}
