import type { Repo, Session } from '../data/repo';
import { linkEvent } from '../data/ops';
import type { TransferSeat } from '../domain/types';

/**
 * Entra a cada grupo con su link de invitación y se sienta en el mismo nombre que tenía.
 * Devuelve los lugares que no se pudieron recuperar (grupo borrado, link anulado, sin conexión…).
 */
export async function joinSeats(repo: Repo, session: Session, seats: TransferSeat[], name: string, onProgress?: (i: number, n: number) => void): Promise<TransferSeat[]> {
  const failed: TransferSeat[] = [];
  for (const [i, seat] of seats.entries()) {
    onProgress?.(i + 1, seats.length);
    try {
      await repo.join(seat.groupId, seat.inviteId, session.uid);
      const g = await repo.readGroup(seat.groupId);
      if (g && g.links[session.uid] !== seat.memberId && g.members.some((m) => m.id === seat.memberId)) {
        const r = linkEvent(g, { uid: session.uid, name }, seat.memberId);
        await repo.patchGroup(g.id, r.groupPatch, r.event);
      }
    } catch (e) {
      console.warn('seat', seat.groupId, e);
      failed.push(seat);
    }
  }
  return failed;
}
