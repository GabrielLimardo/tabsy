import type { ActivityEvent, Expense, Group } from '../domain/types';
import type { Write } from './ops';

export type Unsub = () => void;

export interface Session {
  uid: string;
  name: string;
  email?: string;
}

/**
 * Backend de datos. Todas las lecturas son suscripciones en vivo: cuando otro
 * dispositivo (o pestaña) cambia algo, la pantalla se actualiza sola.
 */
export interface Repo {
  readonly mode: 'local' | 'cloud';

  // Sesión
  watchSession(cb: (s: Session | null) => void): Unsub;
  signIn(name?: string): Promise<void>;
  signOut(): Promise<void>;
  rename(name: string): Promise<void>;

  // Lecturas
  watchGroups(uid: string, cb: (groups: Group[]) => void): Unsub;
  watchGroup(groupId: string, cb: (g: Group | null) => void): Unsub;
  watchExpenses(groupId: string, cb: (es: Expense[]) => void): Unsub;
  watchActivity(groupId: string, cb: (evs: ActivityEvent[]) => void): Unsub;

  // Escrituras (siempre gasto/grupo + evento de actividad en una sola operación)
  addGroup(group: Group, event: ActivityEvent): Promise<void>;
  patchGroup(groupId: string, patch: Partial<Group>, event: ActivityEvent): Promise<void>;
  commit(write: Write): Promise<void>;
  /** Suma la cuenta actual al grupo (link de invitación). */
  join(groupId: string, uid: string): Promise<void>;
}
