import { makeBackup, parseBackup, restorePlan } from '../data/backup';
import { createInvite } from '../data/ops';
import type { Repo, Session } from '../data/repo';
import { autoBackupDue, groupsKey, planAutoBackup } from '../domain/autoBackup';
import type { AutoBackup, Expense, Group } from '../domain/types';
import { joinSeats } from './seats';
import { readExpensesOnce } from './store';

const LAST_KEY = 'tabsy:autobackup:v1';
const INVITES_KEY = 'tabsy:autobackup:invites:v1';

const readJson = <T>(k: string, fallback: T): T => {
  try {
    return (JSON.parse(localStorage.getItem(k) || 'null') as T) ?? fallback;
  } catch {
    return fallback;
  }
};

export function lastAutoBackup(): { at: number; groups: string } | null {
  return readJson<{ at: number; groups: string } | null>(LAST_KEY, null);
}

let running = false;

/** Tabsy+: guarda la copia automática si toca (se llama al abrir Inicio). No hace nada si falla. */
export async function runAutoBackup(repo: Repo, session: Session, groups: Group[], code: string, force = false): Promise<boolean> {
  if (running || repo.mode !== 'cloud') return false;
  const now = Date.now();
  if (!force && !autoBackupDue(lastAutoBackup(), groups, now)) return false;
  running = true;
  try {
    const byGroup: Record<string, Expense[]> = {};
    for (const g of groups) byGroup[g.id] = await readExpensesOnce(repo, g.id);
    const known = readJson<Record<string, string>>(INVITES_KEY, {});
    const { doc, newInvites } = planAutoBackup(groups, makeBackup(groups, byGroup, session.uid, now), session.uid, session.name, known, (g) => createInvite(g, session.uid, now), now);
    for (const inv of newInvites) {
      await repo.createInvite(inv);
      known[inv.groupId] = inv.id;
    }
    localStorage.setItem(INVITES_KEY, JSON.stringify(known));
    await repo.putAutoBackup(code, doc);
    localStorage.setItem(LAST_KEY, JSON.stringify({ at: now, groups: groupsKey(groups) }));
    return true;
  } catch (e) {
    console.warn('autobackup', e);
    return false;
  } finally {
    running = false;
  }
}

/**
 * Recupera la copia en esta instalación: vuelve a entrar a los mismos grupos y, los que ya no se
 * pueden (borrados o el link anulado), los recrea desde la copia como grupos nuevos.
 */
export async function restoreAutoBackup(repo: Repo, session: Session, backup: AutoBackup, onProgress: (text: { key: string; i: number; n: number }) => void): Promise<{ joined: number; recreated: number; lost: number }> {
  const failed = await joinSeats(repo, session, backup.seats, backup.name, (i, n) => onProgress({ key: 'join', i, n }));
  let recreated = 0;
  if (failed.length && backup.data) {
    const b = parseBackup(backup.data);
    const missing = new Set(failed.map((s) => s.groupId));
    const plan = restorePlan({ ...b, groups: b.groups.filter((x) => missing.has(x.group.id)) }, { uid: session.uid, name: backup.name || session.name });
    for (const [i, r] of plan.entries()) {
      onProgress({ key: 'restore', i: i + 1, n: plan.length });
      await repo.addGroup(r.group, r.event);
      for (const w of r.writes) await repo.commit(w);
      recreated++;
    }
  }
  if (backup.name && backup.name !== session.name) await repo.rename(backup.name).catch(() => undefined);
  return { joined: backup.seats.length - failed.length, recreated, lost: failed.length - recreated };
}
