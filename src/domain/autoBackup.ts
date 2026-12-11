import type { Backup } from '../data/backup';
import type { AutoBackup, Group, Invite, TransferSeat } from './types';

export const AUTO_BACKUP_EVERY_MS = 24 * 60 * 60 * 1000;
/** Tope del JSON dentro del documento (Firestore admite 1 MiB). */
export const AUTO_BACKUP_MAX_DATA = 900_000;

/** ¿Toca hacer la copia? Una vez por día como mucho, y siempre si cambió la lista de grupos. */
export function autoBackupDue(last: { at: number; groups: string } | null, groups: Group[], now: number): boolean {
  if (!last) return true;
  if (last.groups !== groupsKey(groups)) return true;
  return now - last.at >= AUTO_BACKUP_EVERY_MS;
}

export const groupsKey = (groups: Group[]) =>
  groups
    .map((g) => g.id)
    .sort()
    .join(',');

/**
 * Arma la copia: un lugar por grupo donde ocupo un nombre (reusando el link de invitación que ya creé
 * para la copia anterior, así no se llenan los grupos de links) y la copia en JSON si entra.
 */
export function planAutoBackup(
  groups: Group[],
  backup: Backup,
  uid: string,
  name: string,
  knownInvites: Record<string, string>,
  makeInvite: (g: Group) => Invite,
  now: number,
): { doc: AutoBackup; newInvites: Invite[] } {
  const newInvites: Invite[] = [];
  const seats: TransferSeat[] = [];
  for (const g of groups) {
    const memberId = g.links[uid] ?? (g.members.length === 1 ? g.members[0].id : undefined);
    if (!memberId || !g.memberUids.includes(uid)) continue;
    let inviteId = knownInvites[g.id];
    if (!inviteId) {
      const inv = makeInvite(g);
      newInvites.push(inv);
      inviteId = inv.id;
    }
    seats.push({ groupId: g.id, inviteId, memberId, groupName: g.name, emoji: g.emoji });
  }
  const doc: AutoBackup = { at: now, by: uid, name, seats };
  const data = JSON.stringify(backup);
  if (data.length <= AUTO_BACKUP_MAX_DATA) doc.data = data;
  return { doc, newInvites };
}
