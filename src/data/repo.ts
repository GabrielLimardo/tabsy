import type { AccountTransfer, AutoBackup, Reminder, ActivityEvent, Expense, Group, Invite, StoredFile } from '../domain/types';
import type { ErrorReport } from '../app/errorReports';
import type { Write } from './ops';
import type { Entitlement, RemoteConfig } from '../domain/plus';

export type Unsub = () => void;

export interface Session {
  uid: string;
  name: string;
  email?: string;
  /** Cuenta sin login (Firebase anónimo): vive en este dispositivo. Para pasar los datos a otro, la copia de seguridad. */
  anonymous?: boolean;
}

/**
 * Backend de datos. Todas las lecturas son suscripciones en vivo: cuando otro
 * dispositivo (o pestaña) cambia algo, la pantalla se actualiza sola.
 */
export interface Repo {
  readonly mode: 'local' | 'cloud';

  // Sesión
  watchSession(cb: (s: Session | null) => void): Unsub;
  /** Entra sin cuenta, con un nombre (local, o anónimo en la nube). */
  signIn(name: string): Promise<void>;
  signOut(): Promise<void>;
  rename(name: string): Promise<void>;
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

  // Pasar la cuenta a otro móvil
  createTransfer(transfer: AccountTransfer): Promise<void>;
  /** null si no existe o ya venció. */
  getTransfer(id: string): Promise<AccountTransfer | null>;
  deleteTransfer(id: string): Promise<void>;
  /** Lee el grupo una vez (ya siendo miembro). */
  readGroup(groupId: string): Promise<Group | null>;

  // Tabsy+
  /** Interruptor remoto config/app (null = no existe). */
  watchConfig(cb: (c: RemoteConfig | null) => void): Unsub;
  /** Ventajas de esta cuenta (null = gratis). En modo local siempre null. */
  watchEntitlement(uid: string, cb: (e: Entitlement | null) => void): Unsub;
  /** Canjea un código ya normalizado. Tira error con un texto de REDEEM_ERRORS si no se puede. */
  redeemCode(code: string, uid: string): Promise<void>;
  /** Copia automática guardada bajo el código de Tabsy+ (solo la leen y escriben sus instalaciones). */
  putAutoBackup(code: string, backup: AutoBackup): Promise<void>;
  getAutoBackup(code: string): Promise<AutoBackup | null>;
  /** Mis recordatorios en un grupo (los manda el Worker de avisos; en modo local no hay). */
  watchReminders(uid: string, groupId: string, cb: (r: Reminder[]) => void): Unsub;
  saveReminder(r: Reminder): Promise<void>;
  deleteReminder(id: string): Promise<void>;

  // Comprobantes (foto o archivo de un gasto)
  putFile(file: StoredFile): Promise<void>;
  getFile(groupId: string, fileId: string): Promise<StoredFile | null>;

  // Avisos push (solo en la nube)
  /** Suma o saca el token de este dispositivo en pushTokens/{uid}: `native` (APK, por defecto) o `web` (navegador/PWA). */
  savePushToken(token: string, lang: string, on: boolean, kind?: 'native' | 'web'): Promise<void>;
  /** Informe de fallo ya limpiado (solo si la persona lo activó). En modo local no hace nada. */
  reportError(report: ErrorReport): Promise<void>;
  /** Token de identidad (JWT) para que el Worker de avisos sepa quién eres. null en modo local. */
  idToken(): Promise<string | null>;
}
