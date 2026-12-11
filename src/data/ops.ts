import { diffExpense } from '../domain/diff';
import { dueRuns, recurringExpenseId } from '../domain/recurring';
import { COMMENT_MAX, DEFAULT_REQUIRED, type CustomCategory, type UndoMode, type ActivityEvent, type Invite, type ActivitySummary, type AccountTransfer, type TransferSeat, type Actor, type Expense, type Group, type Member, type RecurringExpense, type RepeatEvery, type RequiredFields } from '../domain/types';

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
  const ev = event(group.id, actor, now, { type: 'expense.updated', expenseId: after.id, title: after.title, amount: after.amount, changes, before: snapshot(before) });
  return { expense: after, event: ev, groupPatch: { lastActivity: summary(ev), updatedAt: now } };
}

/** Campos que el usuario edita en un gasto (lo que se guarda para poder deshacer una edición). */
const DRAFT_KEYS = ['kind', 'title', 'category', 'amount', 'date', 'payers', 'splitMode', 'split', 'note', 'currency', 'originalAmount', 'rate', 'items', 'receipt'] as const;

function snapshot(e: Expense): Record<string, unknown> {
  return Object.fromEntries(DRAFT_KEYS.filter((k) => e[k] !== undefined).map((k) => [k, e[k]]));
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
  patch: Pick<Group, 'name' | 'emoji' | 'members'> & { archived?: boolean; required?: RequiredFields; categories?: CustomCategory[]; undo?: UndoMode; color?: string; recurring?: RecurringExpense[]; budget?: number; categoryBudgets?: Record<string, number> },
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
  if (patch.categories) {
    const list = (cs: CustomCategory[] = []) => cs.map((c) => `${c.emoji} ${c.name}`).join(', ');
    if (list(patch.categories) !== list(group.categories)) changes.push({ field: 'categories', label: 'Categorías', before: list(group.categories), after: list(patch.categories) });
  }
  if (patch.undo && patch.undo !== (group.undo ?? 'all')) {
    const label = { all: 'Todos', owner: 'Solo quien creó el grupo', off: 'Nadie' } as const;
    changes.push({ field: 'undo', label: 'Deshacer', before: label[group.undo ?? 'all'], after: label[patch.undo] });
  }
  if (patch.color !== undefined && patch.color !== (group.color ?? '')) changes.push({ field: 'color', label: 'Color', before: group.color ?? '—', after: patch.color || '—' });
  if (patch.recurring) {
    const list = (rs: RecurringExpense[] = []) => rs.map((r) => r.template.title).join(', ');
    if (list(patch.recurring) !== list(group.recurring)) changes.push({ field: 'recurring', label: 'Gastos fijos', before: list(group.recurring), after: list(patch.recurring) });
  }
  if (patch.budget !== undefined && patch.budget !== (group.budget ?? 0)) {
    const fmt = (c?: number) => (c ? (c / 100).toFixed(2).replace('.', ',') : '—');
    changes.push({ field: 'budget', label: 'Presupuesto', before: fmt(group.budget), after: fmt(patch.budget) });
  }
  if (patch.categoryBudgets) {
    const fmt = (b: Record<string, number> = {}) =>
      Object.entries(b)
        .filter(([, v]) => v > 0)
        .map(([k, v]) => `${k} ${(v / 100).toFixed(2).replace('.', ',')}`)
        .join(', ');
    if (fmt(patch.categoryBudgets) !== fmt(group.categoryBudgets)) changes.push({ field: 'categoryBudgets', label: 'Presupuesto por categoría', before: fmt(group.categoryBudgets) || '—', after: fmt(patch.categoryBudgets) || '—' });
  }
  // Fotos y emojis de los participantes también cuentan como cambio (sin detalle: una foto no se lee en el historial).
  const looks = (ms: Member[]) => ms.map((m) => `${m.emoji ?? ''}${m.photo ? m.photo.length : ''}${m.payAlias ?? ''}`).join('|');
  if (!changes.length && looks(patch.members) !== looks(group.members)) changes.push({ field: 'avatars', label: 'Avatares y alias', before: '', after: '✓' });
  if (!changes.length) return null;
  const ev = event(group.id, actor, now, { type: 'group.updated', title: patch.name, changes });
  return { groupPatch: { ...patch, lastActivity: summary(ev), updatedAt: now }, event: ev };
}

// ── Gastos fijos ────────────────────────────────────────────────────────

/**
 * Carga los gastos fijos que vencieron (uno por mes, con id fijo para no duplicar si dos teléfonos
 * lo hacen a la vez) y deja anotado hasta qué mes se cargó: va en el groupPatch de la última escritura.
 */
export function materializeRecurring(group: Group, existingIds: Set<string>, actor: Actor, today: string, now = Date.now()): Write[] {
  const writes: Write[] = [];
  let changed = false;
  const next = (group.recurring ?? []).map((r) => {
    const runs = dueRuns(r, today);
    if (!runs.length) return r;
    changed = true;
    for (const run of runs) {
      const id = recurringExpenseId(r.id, run.key);
      if (existingIds.has(id)) continue;
      const w = createExpense(group, { ...r.template, date: run.date }, actor, now);
      writes.push({ ...w, expense: { ...w.expense!, id }, event: { ...w.event, expenseId: id } });
    }
    const lastRun = runs[runs.length - 1];
    return r.every === 'week' ? { ...r, lastDate: lastRun.date, lastMonth: lastRun.date.slice(0, 7) } : { ...r, lastMonth: lastRun.key };
  });
  if (!changed || !writes.length) return [];
  const last = writes[writes.length - 1];
  last.groupPatch = { ...last.groupPatch, recurring: next };
  return writes;
}

/**
 * Nuevo gasto fijo a partir de un gasto recién cargado: esa vez ya cuenta, sigue la próxima.
 * Sin frecuencia = cada mes (como los de antes, sin campos nuevos).
 */
export function newRecurring(template: RecurringExpense['template'], date: string, actor: Actor, every: RepeatEvery = 'month', interval = 1): RecurringExpense {
  const base: RecurringExpense = { id: newId(10), day: Math.min(Number(date.slice(8, 10)), 28), lastMonth: date.slice(0, 7), template, createdBy: actor };
  return withRepeat(base, date, every, interval);
}

/** Cambia la frecuencia de un gasto fijo tomando `date` como la última vez cargada. */
export function withRepeat(r: RecurringExpense, date: string, every: RepeatEvery, interval: number): RecurringExpense {
  const { every: _e, interval: _i, lastDate: _l, ...rest } = r;
  const out: RecurringExpense = { ...rest, day: Math.min(Number(date.slice(8, 10)), 28) };
  if (every !== 'month') out.every = every;
  if (interval > 1) out.interval = interval;
  if (every === 'week') out.lastDate = date;
  return out;
}

// ── Deshacer desde Actividad ────────────────────────────────────────────

/** Quien creó el grupo elige si pueden deshacer todos, solo él o nadie. */
export function canUndo(group: Group, uid: string): boolean {
  const mode = group.undo ?? 'all';
  return mode === 'all' || (mode === 'owner' && isGroupOwner(group, uid));
}

/**
 * Lo contrario de un evento de gasto, si todavía tiene sentido:
 * agregado/restaurado → se borra · borrado → se restaura · editado → vuelve a como estaba
 * (solo si fue el último cambio; si alguien lo editó después, no pisamos lo nuevo).
 */
export function undoEvent(group: Group, ev: ActivityEvent, current: Expense | undefined, actor: Actor, now = Date.now()): Write | null {
  if (!current) return null;
  switch (ev.type) {
    case 'expense.created':
    case 'expense.restored':
      return current.deleted ? null : setExpenseDeleted(group, current, true, actor, now);
    case 'expense.deleted':
      return current.deleted ? setExpenseDeleted(group, current, false, actor, now) : null;
    case 'expense.updated': {
      if (!ev.before || current.deleted || current.updatedAt !== ev.at) return null;
      const empty = Object.fromEntries(DRAFT_KEYS.map((k) => [k, undefined]));
      return updateExpense(group, current, { ...empty, ...ev.before } as ExpenseDraft, actor, now);
    }
    default:
      return null;
  }
}

/** Comentario en un gasto ("¿esto incluía la propina?"): queda en el historial del gasto y del grupo. */
export function commentExpense(group: Group, expense: Expense, text: string, actor: Actor, now = Date.now()): Write | null {
  const comment = text.trim().slice(0, COMMENT_MAX);
  if (!comment) return null;
  const ev = event(group.id, actor, now, { type: 'expense.commented', expenseId: expense.id, title: expense.title, comment });
  return { event: ev, groupPatch: { lastActivity: summary(ev), updatedAt: now } };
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

/**
 * Un único link por grupo alcanza: cualquiera que lo tenga entra y elige quién es de la lista.
 * El código de 24 caracteres del link es el secreto; no hay PIN ni tope de usos.
 */
export function createInvite(group: Group, uid: string, now = Date.now()): Invite {
  return { id: newId(24), groupId: group.id, createdBy: uid, createdAt: now, usedBy: [] };
}

export const INVITE_INVALID = 'Este link de invitación no es válido. Pide uno nuevo a alguien del grupo.';

/**
 * ¿Puede `uid` entrar con este link? Devuelve el link con el uid anotado, el mismo si ya había entrado,
 * o tira un error (texto en español, se traduce al mostrarlo).
 */
export function spendInvite(invite: Invite | null | undefined, groupId: string, uid: string): Invite {
  if (!invite || invite.groupId !== groupId) throw new Error(INVITE_INVALID);
  if (invite.usedBy.includes(uid)) return invite;
  return { ...invite, usedBy: [...invite.usedBy, uid] };
}

// ── Salir del grupo / Eliminar grupo ────────────────────────────────────

/** Salir de un grupo (elimina el uid de memberUids). */
export function leaveGroup(group: Group, uid: string, now = Date.now()): { groupPatch: Partial<Group>; event: ActivityEvent } | null {
  if (!group.memberUids.includes(uid)) return null;
  const remaining = group.memberUids.filter((id) => id !== uid);
  const name = group.members.find((m) => m.id === group.links[uid])?.name ?? 'Usuario';
  const ev = event(group.id, { uid, name }, now, { type: 'member.joined', title: `${name} salió del grupo` });
  const isLast = remaining.length === 0;
  return {
    groupPatch: {
      memberUids: remaining,
      links: isLast ? {} : Object.fromEntries(Object.entries(group.links).filter(([u]) => u !== uid)),
      updatedAt: now,
    },
    event: ev,
  };
}

// ── Borrar entre todos ──────────────────────────────────────────────────

/**
 * Los nombres del grupo que tienen alguna cuenta detrás, con las cuentas de cada uno.
 *
 * Con el link abierto a cualquiera, dos cuentas pueden sentarse en el mismo nombre (el mismo que
 * cambia de teléfono, o alguien que entró de nuevo). Para borrar cuenta la gente, no las cuentas:
 * si el grupo es Gabo e Imman, con dos votos alcanza aunque haya tres sesiones abiertas.
 */
function seats(group: Group): Map<string, string[]> {
  const out = new Map<string, string[]>();
  for (const uid of group.memberUids) {
    const seat = seatOf(group, uid);
    if (seat) out.set(seat, [...(out.get(seat) ?? []), uid]);
  }
  return out;
}

/**
 * El nombre que ocupa esta cuenta, o undefined si no ocupa ninguno: entró por el link y todavía
 * no eligió quién es, o el nombre que tenía ya no está. Esas cuentas no son una persona más;
 * si contaran, una que entró de curiosa y nunca volvió dejaría el grupo sin poder borrarse nunca.
 */
function seatOf(group: Group, uid: string): string | undefined {
  const seat = group.links[uid];
  return seat && group.members.some((m) => m.id === seat) ? seat : undefined;
}

/** Cuentas del grupo que no ocupan ningún nombre. No votan: las arrastra el último voto. */
function strays(group: Group): string[] {
  return group.memberUids.filter((uid) => !seatOf(group, uid));
}

/** Las cuentas sentadas en el mismo nombre que `uid`, él incluido. Una vota por todas. */
function seatMates(group: Group, uid: string): string[] {
  const seat = seatOf(group, uid);
  if (!seat) return [uid];
  return group.memberUids.filter((u) => seatOf(group, u) === seat);
}

/** ¿Aceptaron borrar el grupo todos los nombres que tienen cuenta? */
export function everyoneAgreedToDelete(group: Group): boolean {
  const votes = new Set(group.deleteVotes ?? []);
  const s = seats(group);
  // Las cuentas sin nombre también tienen que estar en la lista: las reglas de Firestore piden
  // todos los uids para dejar borrar. Las mete el voto que completa a la gente.
  return s.size > 0
    && [...s.values()].every((uids) => uids.some((u) => votes.has(u)))
    && strays(group).every((u) => votes.has(u));
}

/** Cuántas personas faltan para que el grupo se borre. */
export function deleteVotesMissing(group: Group): number {
  const votes = new Set(group.deleteVotes ?? []);
  return [...seats(group).values()].filter((uids) => !uids.some((u) => votes.has(u))).length;
}

/**
 * Esta cuenta acepta borrar el grupo entero, y con ella las demás sentadas en su mismo nombre.
 * El grupo queda archivado mientras falte gente; cuando aceptan todos, `everyoneAgreedToDelete`
 * da true y quien lo note lo borra. Devuelve null si ese nombre ya había aceptado.
 */
export function voteDelete(group: Group, uid: string, now = Date.now()): { groupPatch: Partial<Group>; event: ActivityEvent } | null {
  if (!group.memberUids.includes(uid)) return null;
  const votes = group.deleteVotes ?? [];
  const mates = seatMates(group, uid);
  if (mates.every((u) => votes.includes(u))) return null;
  let after = [...votes, ...mates.filter((u) => !votes.includes(u))];
  const name = group.members.find((m) => m.id === group.links[uid])?.name ?? 'Alguien';
  const missing = deleteVotesMissing({ ...group, deleteVotes: after });
  // Al completarse la gente, el grupo se borra de verdad: arrastramos a las cuentas sin nombre
  // para que la lista tenga todos los uids y Firestore deje borrarlo.
  if (!missing) after = [...after, ...strays(group).filter((u) => !after.includes(u))];
  const ev = event(group.id, { uid, name }, now, {
    type: 'group.updated',
    title: missing ? `${name} quiere borrar el grupo` : 'Lo aceptaron todos: el grupo se borra',
  });
  return { groupPatch: { deleteVotes: after, archived: true, lastActivity: summary(ev), updatedAt: now }, event: ev };
}

/** Se arrepintió: saca su aceptación y desarchiva el grupo. Devuelve null si no había aceptado. */
export function unvoteDelete(group: Group, uid: string, now = Date.now()): { groupPatch: Partial<Group>; event: ActivityEvent } | null {
  const votes = group.deleteVotes ?? [];
  const mates = seatMates(group, uid);
  if (!mates.some((u) => votes.includes(u))) return null;
  const sueltas = strays(group);
  const after = votes.filter((u) => !mates.includes(u) && !sueltas.includes(u));
  const name = group.members.find((m) => m.id === group.links[uid])?.name ?? 'Alguien';
  const ev = event(group.id, { uid, name }, now, { type: 'group.updated', title: `${name} ya no quiere borrar el grupo` });
  return { groupPatch: { deleteVotes: after, archived: false, lastActivity: summary(ev), updatedAt: now }, event: ev };
}

// ── Pasar la cuenta a otro móvil ────────────────────────────────────────

export const TRANSFER_TTL_MS = 30 * 60 * 1000;

/**
 * Lo que crea el móvil viejo: un link de invitación por cada grupo donde ocupa un nombre, y el
 * traspaso que los junta. Los grupos donde todavía no eligió quién es no se pasan.
 */
export function planTransfer(groups: Group[], uid: string, name: string, now = Date.now(), plusCode?: string): { transfer: AccountTransfer; invites: Invite[] } {
  const invites: Invite[] = [];
  const seats: TransferSeat[] = [];
  for (const g of groups) {
    const memberId = g.links[uid] ?? (g.members.length === 1 ? g.members[0].id : undefined);
    if (!memberId || !g.memberUids.includes(uid)) continue;
    const inv = createInvite(g, uid, now);
    invites.push(inv);
    seats.push({ groupId: g.id, inviteId: inv.id, memberId, groupName: g.name, emoji: g.emoji });
  }
  const transfer: AccountTransfer = { id: newId(24), createdBy: uid, createdAt: now, expiresAt: now + TRANSFER_TTL_MS, name, seats };
  if (plusCode) transfer.plusCode = plusCode; // Firestore no acepta undefined
  return { transfer, invites };
}
