import { REDEEM_ERRORS, type Entitlement, type RemoteConfig } from '../domain/plus';
import type { AutoBackup, Reminder, AccountTransfer, ActivityEvent, Expense, Group, Invite, StoredFile } from '../domain/types';
import { newId, spendInvite, type Write, everyoneAgreedToDelete} from './ops';
import type { Repo, Session, Unsub } from './repo';

/**
 * Backend sin servidor: guarda todo en localStorage de este navegador.
 * Sirve para probar la app sin configurar Firebase. Las pestañas del mismo
 * navegador se sincronizan con BroadcastChannel, pero no hay sincronización
 * entre dispositivos.
 */

interface Db {
  groups: Record<string, Group>;
  expenses: Record<string, Expense>;
  activity: Record<string, ActivityEvent>;
  invites: Record<string, Invite>;
  transfers?: Record<string, AccountTransfer>;
}

const DB_KEY = 'tabsy:db:v1';
const SESSION_KEY = 'tabsy:session:v1';

export interface Storage {
  getItem(k: string): string | null;
  setItem(k: string, v: string): void;
  removeItem(k: string): void;
}

export class LocalRepo implements Repo {
  readonly mode = 'local' as const;
  // Modo local: no hay servidor, así que no hay avisos push.
  async savePushToken() {}
  async reportError() {}
  async idToken() {
    return null;
  }
  private listeners = new Set<() => void>();
  private channel: BroadcastChannel | null;
  private db: Db;

  constructor(private storage: Storage = localStorage) {
    this.db = this.load();
    this.channel = typeof BroadcastChannel !== 'undefined' ? new BroadcastChannel('cc-sync') : null;
    this.channel?.addEventListener('message', () => {
      this.db = this.load();
      this.emit();
    });
  }

  private load(): Db {
    try {
      const raw = this.storage.getItem(DB_KEY);
      if (raw) {
        const db = JSON.parse(raw) as Partial<Db>;
        return { groups: {}, expenses: {}, activity: {}, ...db, invites: db.invites ?? {} };
      }
    } catch {
      /* datos corruptos: empezamos de cero */
    }
    return { groups: {}, expenses: {}, activity: {}, invites: {} };
  }

  private save() {
    this.storage.setItem(DB_KEY, JSON.stringify(this.db));
    this.channel?.postMessage('changed');
    this.emit();
  }

  private emit() {
    for (const l of [...this.listeners]) l();
  }

  private watch<T>(read: () => T, cb: (v: T) => void): Unsub {
    const run = () => cb(read());
    this.listeners.add(run);
    queueMicrotask(run);
    return () => this.listeners.delete(run);
  }

  // ── Sesión ────────────────────────────────────────────────────────────
  private readSession(): Session | null {
    const raw = this.storage.getItem(SESSION_KEY);
    return raw ? (JSON.parse(raw) as Session) : null;
  }

  watchSession(cb: (s: Session | null) => void): Unsub {
    return this.watch(() => this.readSession(), cb);
  }

  async signIn(name: string) {
    const s: Session = this.readSession() ?? { uid: newId(), name };
    s.name = name.trim() || s.name;
    this.storage.setItem(SESSION_KEY, JSON.stringify(s));
    this.emit();
  }

  async signOut() {
    this.storage.removeItem(SESSION_KEY);
    this.emit();
  }

  async rename(name: string) {
    const s = this.readSession();
    if (!s) return;
    this.storage.setItem(SESSION_KEY, JSON.stringify({ ...s, name }));
    this.emit();
  }

  async removeGroups(groupIds: string[], uid: string) {
    for (const id of groupIds) {
      const g = this.db.groups[id];
      if (!g || !g.memberUids.includes(uid)) continue;
      if (g.memberUids.length === 1 || everyoneAgreedToDelete(g)) {
        for (const e of Object.values(this.db.expenses)) if (e.groupId === id) delete this.db.expenses[e.id];
        for (const a of Object.values(this.db.activity)) if (a.groupId === id) delete this.db.activity[a.id];
        for (const [k, inv] of Object.entries(this.db.invites)) if (inv.groupId === id) delete this.db.invites[k];
        delete this.db.groups[id];
      } else {
        const links = { ...g.links };
        delete links[uid];
        const joinedVia = { ...(g.joinedVia ?? {}) };
        delete joinedVia[uid];
        this.db.groups[id] = { ...g, memberUids: g.memberUids.filter((u) => u !== uid), links, joinedVia, updatedAt: Date.now() };
      }
    }
    this.save();
  }

  /** En modo local "la cuenta" son los datos de este navegador: se borra todo. */
  async deleteAccount() {
    this.db = { groups: {}, expenses: {}, activity: {}, invites: {} };
    this.storage.removeItem(DB_KEY);
    this.storage.removeItem(SESSION_KEY);
    this.channel?.postMessage('changed');
    this.emit();
  }

  // ── Lecturas ──────────────────────────────────────────────────────────
  watchGroups(uid: string, cb: (groups: Group[]) => void): Unsub {
    return this.watch(
      () => Object.values(this.db.groups).filter((g) => g.memberUids.includes(uid)).sort((a, b) => b.updatedAt - a.updatedAt),
      cb,
    );
  }

  watchGroup(groupId: string, cb: (g: Group | null) => void): Unsub {
    return this.watch(() => this.db.groups[groupId] ?? null, cb);
  }

  watchExpenses(groupId: string, cb: (es: Expense[]) => void): Unsub {
    return this.watch(() => Object.values(this.db.expenses).filter((e) => e.groupId === groupId), cb);
  }

  watchActivity(groupId: string, cb: (evs: ActivityEvent[]) => void): Unsub {
    return this.watch(
      () => Object.values(this.db.activity).filter((a) => a.groupId === groupId).sort((a, b) => b.at - a.at),
      cb,
    );
  }

  // ── Escrituras ────────────────────────────────────────────────────────
  async addGroup(group: Group, event: ActivityEvent) {
    this.db.groups[group.id] = group;
    this.db.activity[event.id] = event;
    this.save();
  }

  async patchGroup(groupId: string, patch: Partial<Group>, event: ActivityEvent) {
    const g = this.db.groups[groupId];
    if (!g) throw new Error('El grupo no existe');
    this.db.groups[groupId] = { ...g, ...patch };
    this.db.activity[event.id] = event;
    this.save();
  }

  async commit(w: Write) {
    const g = this.db.groups[w.event.groupId];
    if (!g) throw new Error('El grupo no existe');
    if (w.expense) this.db.expenses[w.expense.id] = w.expense;
    this.db.activity[w.event.id] = w.event;
    this.db.groups[g.id] = { ...g, ...w.groupPatch };
    this.save();
  }

  async createInvite(invite: Invite) {
    if (!this.db.groups[invite.groupId]) throw new Error('El grupo no existe');
    this.db.invites[invite.id] = invite;
    this.save();
  }

  // En modo local los datos viven en este navegador: el traspaso solo sirve dentro del mismo navegador.
  async createTransfer(transfer: AccountTransfer) {
    this.db.transfers = { ...(this.db.transfers ?? {}), [transfer.id]: transfer };
    this.save();
  }

  async getTransfer(id: string) {
    const tr = this.db.transfers?.[id];
    return tr && tr.expiresAt > Date.now() ? tr : null;
  }

  async deleteTransfer(id: string) {
    if (!this.db.transfers?.[id]) return;
    delete this.db.transfers[id];
    this.save();
  }

  watchConfig(cb: (c: RemoteConfig | null) => void): Unsub {
    cb(null);
    return () => {};
  }

  // Tabsy+ se canjea contra la nube: en modo local no hay dónde validar el código.
  watchEntitlement(_uid: string, cb: (e: Entitlement | null) => void): Unsub {
    cb(null);
    return () => {};
  }

  async redeemCode(): Promise<void> {
    throw new Error(REDEEM_ERRORS.local);
  }

  async putAutoBackup(_code: string, _backup: AutoBackup): Promise<void> {}

  async getAutoBackup(): Promise<AutoBackup | null> {
    return null;
  }

  watchReminders(_uid: string, _groupId: string, cb: (r: Reminder[]) => void): Unsub {
    cb([]);
    return () => {};
  }

  async saveReminder(): Promise<void> {
    throw new Error(REDEEM_ERRORS.local);
  }

  async deleteReminder(): Promise<void> {}

  async readGroup(groupId: string) {
    return this.db.groups[groupId] ?? null;
  }

  async join(groupId: string, inviteId: string, uid: string) {
    const g = this.db.groups[groupId];
    if (!g) throw new Error('Ese grupo no existe en este dispositivo (modo local).');
    if (g.memberUids.includes(uid)) return;
    const invite = spendInvite(this.db.invites[inviteId], groupId, uid);
    this.db.invites[inviteId] = invite;
    this.db.groups[groupId] = { ...g, memberUids: [...g.memberUids, uid], joinedVia: { ...g.joinedVia, [uid]: inviteId } };
    this.save();
  }

  /** Cada comprobante en su propia clave, para no releerlos al cargar los gastos. */
  async putFile(file: StoredFile) {
    try {
      this.storage.setItem(`tabsy:file:${file.id}`, JSON.stringify(file));
    } catch {
      throw new Error('No hay espacio en este navegador para guardar el comprobante.');
    }
  }

  async getFile(_groupId: string, fileId: string) {
    const raw = this.storage.getItem(`tabsy:file:${fileId}`);
    return raw ? (JSON.parse(raw) as StoredFile) : null;
  }
}
