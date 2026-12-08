import type { ActivityEvent, Actor, Expense, Group } from '../domain/types';
import { newId, type Write } from './ops';

/**
 * Copia de seguridad: todos tus grupos y sus gastos en un archivo JSON.
 * Sirve para no perder nada, pasar a otro teléfono o cuenta, o migrar a otra base de datos algún día.
 * Los comprobantes (fotos) no van: pesarían demasiado.
 */
export interface Backup {
  app: 'tabsy';
  version: 1;
  exportedAt: number;
  /** Cuenta que exportó: al restaurar, el participante que era ella pasa a ser la cuenta nueva. */
  exportedBy: string;
  groups: { group: Group; expenses: Expense[] }[];
}

export function makeBackup(groups: Group[], expensesByGroup: Record<string, Expense[]>, uid: string, now = Date.now()): Backup {
  return {
    app: 'tabsy',
    version: 1,
    exportedAt: now,
    exportedBy: uid,
    groups: groups.map((group) => ({ group, expenses: (expensesByGroup[group.id] ?? []).filter((e) => !e.deleted) })),
  };
}

export const BACKUP_INVALID = 'Ese archivo no es una copia de seguridad de Tabsy.';

export function parseBackup(text: string): Backup {
  let b: Backup;
  try {
    b = JSON.parse(text);
  } catch {
    throw new Error(BACKUP_INVALID);
  }
  const ok =
    b?.app === 'tabsy' &&
    b.version === 1 &&
    Array.isArray(b.groups) &&
    b.groups.every((x) => x?.group?.id && typeof x.group.name === 'string' && Array.isArray(x.group.members) && Array.isArray(x.expenses));
  if (!ok) throw new Error(BACKUP_INVALID);
  return b;
}

export interface RestoredGroup {
  group: Group;
  event: ActivityEvent;
  writes: Write[];
}

/**
 * Cómo volver a crear cada grupo de la copia: grupos nuevos (id nuevo, solo con tu cuenta; a los demás
 * se los vuelve a invitar), con los mismos participantes y gastos. Los gastos quedan firmados por quien
 * restaura (las reglas no dejan escribir a nombre de otro); los comprobantes no vienen en la copia.
 */
export function restorePlan(b: Backup, actor: Actor, now = Date.now()): RestoredGroup[] {
  return b.groups.map(({ group: old, expenses }) => {
    const id = newId();
    const mine = old.links[b.exportedBy] ?? old.members[0]?.id;
    const group: Group = {
      ...old,
      id,
      links: mine ? { [actor.uid]: mine } : {},
      memberUids: [actor.uid],
      joinedVia: undefined,
      createdAt: now,
      updatedAt: now,
    };
    const event: ActivityEvent = { id: newId(), groupId: id, type: 'group.created', actor, at: now, title: group.name };
    group.lastActivity = { type: event.type, actor, at: now, title: group.name };
    const writes: Write[] = expenses
      .filter((e) => !e.deleted)
      .map((e, i) => {
        const expense: Expense = { ...e, groupId: id, receipt: undefined, createdBy: actor, updatedBy: actor, createdAt: e.createdAt, updatedAt: now };
        const ev: ActivityEvent = { id: newId(), groupId: id, type: 'expense.created', actor, at: now + i + 1, expenseId: e.id, title: e.title, amount: e.amount };
        return { expense, event: ev, groupPatch: { updatedAt: now + i + 1 } };
      });
    return { group, event, writes };
  });
}

/** El archivo, con nombre "tabsy-copia-AAAA-MM-DD.json". */
export function backupFileName(now = new Date()): string {
  const p = (n: number) => String(n).padStart(2, '0');
  return `tabsy-copia-${now.getFullYear()}-${p(now.getMonth() + 1)}-${p(now.getDate())}.json`;
}
