import type { ActivityEvent, Expense, Group, Invite, StoredFile } from '../domain/types';
import type { Write } from './ops';

export type Unsub = () => void;

export interface Session {
  uid: string;
  name: string;
  email?: string;
  /** Cuenta sin login (Firebase anónimo): vive en este dispositivo hasta que se vincule con Google. */
  anonymous?: boolean;
}

/**
 * Backend de datos. Todas las lecturas son suscripciones en vivo: cuando otro
 * dispositivo (o pestaña) cambia algo, la pantalla se actualiza sola.
 */
export interface Repo {
  readonly mode: 'local' | 'cloud';
  /** Se puede entrar o vincular con Google (en la web sí; dentro del APK el popup de Google no anda). */
  readonly canUseGoogle: boolean;

  // Sesión
  watchSession(cb: (s: Session | null) => void): Unsub;
  /** Con nombre: entra sin cuenta (local, o anónimo en la nube). Sin nombre: entra con Google. */
  signIn(name?: string): Promise<void>;
  signOut(): Promise<void>;
  rename(name: string): Promise<void>;
  /** Pasa la cuenta sin login a una cuenta de Google (mismo uid: conserva los grupos). */
  linkGoogle(): Promise<void>;
  /**
   * Borra la cuenta: sale de todos los grupos (los que solo tenía ella se borran enteros) y elimina el usuario.
   * Lo exige Google Play para las apps donde se crea una cuenta.
   */
  deleteAccount(): Promise<void>;
  /**
   * Saca de la cuenta los grupos elegidos: los que solo tenía esta cuenta se borran enteros,
   * de los compartidos se sale (los gastos quedan, son parte de las cuentas de los demás).
   */
  removeGroups(groupIds: string[], uid: string): Promise<void>;

  // Lecturas
  watchGroups(uid: string, cb: (groups: Group[]) => void): Unsub;
  watchGroup(groupId: string, cb: (g: Group | null) => void): Unsub;
  watchExpenses(groupId: string, cb: (es: Expense[]) => void): Unsub;
  watchActivity(groupId: string, cb: (evs: ActivityEvent[]) => void): Unsub;

  // Escrituras (siempre gasto/grupo + evento de actividad en una sola operación)
  addGroup(group: Group, event: ActivityEvent): Promise<void>;
  patchGroup(groupId: string, patch: Partial<Group>, event: ActivityEvent): Promise<void>;
  commit(write: Write): Promise<void>;
  /** Guarda un link de invitación nuevo (ver createInvite). */
  createInvite(invite: Invite): Promise<void>;
  /**
   * Suma la cuenta al grupo con un link de invitación y gasta un uso del link.
   * Si ya era miembro no gasta nada. Tira error si el link no existe o ya se usó.
   */
  join(groupId: string, inviteId: string, uid: string): Promise<void>;

  // Comprobantes (foto o archivo de un gasto)
  putFile(file: StoredFile): Promise<void>;
  getFile(groupId: string, fileId: string): Promise<StoredFile | null>;

  // Avisos push (solo en la nube)
  /** Suma o saca el token de este teléfono en pushTokens/{uid}. */
  savePushToken(token: string, lang: string, on: boolean): Promise<void>;
  /** Token de identidad (JWT) para que el Worker de avisos sepa quién sos. null en modo local. */
  idToken(): Promise<string | null>;
}
