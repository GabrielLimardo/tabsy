import { initializeApp, type FirebaseOptions } from 'firebase/app';
import {
  deleteUser,
  getAuth,
  indexedDBLocalPersistence,
  initializeAuth,
  onAuthStateChanged,
  signInAnonymously,
  signOut,
  updateProfile,
  type Auth,
  type User,
} from 'firebase/auth';
import {
  addDoc,
  arrayRemove,
  arrayUnion,
  collection,
  deleteDoc,
  deleteField,
  doc,
  getDoc,
  getDocs,
  getFirestore,
  updateDoc,
  initializeFirestore,
  limit,
  onSnapshot,
  orderBy,
  persistentLocalCache,
  persistentMultipleTabManager,
  query,
  runTransaction,
  setDoc,
  where,
  writeBatch,
  type Firestore,
} from 'firebase/firestore';
import { isNative } from '../app/native';
import type { ErrorReport } from '../app/errorReports';
import { queuePush } from '../app/push';
import { REDEEM_ERRORS, redeemCheck, type Entitlement, type PlusCode, type RemoteConfig } from '../domain/plus';
import type { AutoBackup, Reminder, AccountTransfer, ActivityEvent, Expense, Group, Invite, StoredFile } from '../domain/types';
import { spendInvite, type Write, everyoneAgreedToDelete} from './ops';
import type { Repo, Session, Unsub } from './repo';

/**
 * Backend en la nube (Firestore + Firebase Auth: sin login (anónimo) o con Google).
 * Estructura:
 *   groups/{groupId}                      ← Group (memberUids controla el acceso)
 *   groups/{groupId}/expenses/{expenseId} ← Expense
 *   groups/{groupId}/activity/{eventId}   ← ActivityEvent (historial, nunca se edita)
 *   groups/{groupId}/invites/{code}       ← Invite (link de invitación; el código es el secreto)
 *   groups/{groupId}/files/{fileId}       ← StoredFile (comprobante; se lee solo al abrirlo)
 * La caché persistente de Firestore deja usar la app sin conexión y sincroniza al volver.
 */

/** Firestore no acepta `undefined` en los documentos. */
function clean<T extends object>(o: T): T {
  return JSON.parse(JSON.stringify(o)) as T;
}

/**
 * Patch de un documento que ya existe: un campo con valor `undefined` significa
 * "borra este campo". clean() lo tiraría a la basura y el campo quedaría como estaba.
 */
function patchOps<T extends object>(o: T): Record<string, unknown> {
  const out = clean(o) as Record<string, unknown>;
  for (const [k, v] of Object.entries(o)) if (v === undefined) out[k] = deleteField();
  return out;
}

export class FirebaseRepo implements Repo {
  readonly mode = 'cloud' as const;
  private db: Firestore;
  private auth: Auth;

  constructor(config: FirebaseOptions) {
    const app = initializeApp(config);
    try {
      this.db = initializeFirestore(app, { localCache: persistentLocalCache({ tabManager: persistentMultipleTabManager() }) });
    } catch {
      this.db = getFirestore(app);
    }
    // En el WebView de Android, getAuth() carga el iframe de popups/redirect que no se usa: initializeAuth sin él.
    this.auth = isNative() ? initializeAuth(app, { persistence: indexedDBLocalPersistence }) : getAuth(app);
  }

  private toSession(u: User | null): Session | null {
    if (!u) return null;
    return { uid: u.uid, name: u.displayName || u.email?.split('@')[0] || 'Yo', email: u.email ?? undefined, anonymous: u.isAnonymous };
  }

  /** updateProfile no dispara onAuthStateChanged: avisamos a mano para que el nombre nuevo se vea al instante. */
  private sessionListeners = new Set<(s: Session | null) => void>();
  private emitSession() {
    const s = this.toSession(this.auth.currentUser);
    this.sessionListeners.forEach((cb) => cb(s));
  }

  watchSession(cb: (s: Session | null) => void): Unsub {
    this.sessionListeners.add(cb);
    const off = onAuthStateChanged(this.auth, (u) => cb(this.toSession(u)));
    return () => {
      this.sessionListeners.delete(cb);
      off();
    };
  }

  async signIn(name: string) {
    // Sin cuenta: Firebase anónimo. Anda igual en la web y dentro del APK (no hay popup).
    const { user } = await signInAnonymously(this.auth);
    await updateProfile(user, { displayName: name.trim() });
    this.emitSession();
  }

  async signOut() {
    await signOut(this.auth);
  }

  async rename(name: string) {
    if (!this.auth.currentUser) return;
    await updateProfile(this.auth.currentUser, { displayName: name });
    this.emitSession();
  }

  async removeGroups(groupIds: string[], uid: string) {
    for (const id of groupIds) {
      const ref = doc(this.db, 'groups', id);
      const snap = await getDoc(ref);
      if (!snap.exists()) continue;
      const group = snap.data() as Group;
      if (!group.memberUids.includes(uid)) continue;
      if (group.memberUids.length === 1 || everyoneAgreedToDelete(group)) {
        // Se borra entero: o soy la única cuenta, o todas aceptaron borrarlo.
        for (const sub of ['expenses', 'activity', 'invites', 'files']) {
          const docs = (await getDocs(collection(this.db, 'groups', id, sub))).docs;
          for (let i = 0; i < docs.length; i += 400) {
            const b = writeBatch(this.db);
            docs.slice(i, i + 400).forEach((d) => b.delete(d.ref));
            await b.commit();
          }
        }
        await deleteDoc(ref);
      } else {
        // Grupo compartido: salgo yo y los demás lo siguen viendo igual.
        await updateDoc(ref, {
          memberUids: arrayRemove(uid),
          [`links.${uid}`]: deleteField(),
          [`joinedVia.${uid}`]: deleteField(),
          updatedAt: Date.now(),
        });
      }
    }
  }

  async deleteAccount() {
    const u = this.auth.currentUser;
    if (!u) return;
    const uid = u.uid;
    const groups = await getDocs(query(collection(this.db, 'groups'), where('memberUids', 'array-contains', uid)));
    for (const g of groups.docs) {
      const group = g.data() as Group;
      if (group.memberUids.length === 1 || everyoneAgreedToDelete(group)) {
        // Se borra entero: o soy la única cuenta, o todas aceptaron borrarlo.
        for (const sub of ['expenses', 'activity', 'invites', 'files']) {
          const docs = (await getDocs(collection(this.db, 'groups', g.id, sub))).docs;
          for (let i = 0; i < docs.length; i += 400) {
            const b = writeBatch(this.db);
            docs.slice(i, i + 400).forEach((d) => b.delete(d.ref));
            await b.commit();
          }
        }
        await deleteDoc(g.ref);
      } else {
        // Grupo compartido: salgo yo; los gastos quedan porque son parte de las cuentas de los demás.
        await updateDoc(g.ref, {
          memberUids: arrayRemove(uid),
          [`links.${uid}`]: deleteField(),
          [`joinedVia.${uid}`]: deleteField(),
          updatedAt: Date.now(),
        });
      }
    }
    // Sin cuenta no hay a quién avisar: se borran sus tokens de avisos.
    await deleteDoc(doc(this.db, 'pushTokens', uid)).catch(() => {});
    try {
      await deleteUser(u);
    } catch (e) {
      const code = (e as { code?: string }).code ?? '';
      if (code === 'auth/requires-recent-login') {
        // Ya no hay inicio de sesión con el que reautenticar: sus datos ya no están en ningún grupo; cerramos la sesión.
        await signOut(this.auth);
      } else throw e;
    }
  }

  watchGroups(uid: string, cb: (groups: Group[]) => void): Unsub {
    const q = query(collection(this.db, 'groups'), where('memberUids', 'array-contains', uid));
    return onSnapshot(q, (snap) => cb(snap.docs.map((d) => d.data() as Group).sort((a, b) => b.updatedAt - a.updatedAt)));
  }

  watchGroup(groupId: string, cb: (g: Group | null) => void): Unsub {
    return onSnapshot(
      doc(this.db, 'groups', groupId),
      (snap) => cb(snap.exists() ? (snap.data() as Group) : null),
      () => cb(null),
    );
  }

  watchExpenses(groupId: string, cb: (es: Expense[]) => void): Unsub {
    return onSnapshot(collection(this.db, 'groups', groupId, 'expenses'), (snap) => cb(snap.docs.map((d) => d.data() as Expense)));
  }

  watchActivity(groupId: string, cb: (evs: ActivityEvent[]) => void): Unsub {
    const q = query(collection(this.db, 'groups', groupId, 'activity'), orderBy('at', 'desc'), limit(200));
    return onSnapshot(q, (snap) => cb(snap.docs.map((d) => d.data() as ActivityEvent)));
  }

  async addGroup(group: Group, event: ActivityEvent) {
    const b = writeBatch(this.db);
    b.set(doc(this.db, 'groups', group.id), clean(group));
    b.set(doc(this.db, 'groups', group.id, 'activity', event.id), clean(event));
    await b.commit();
  }

  async patchGroup(groupId: string, patch: Partial<Group>, event: ActivityEvent) {
    const b = writeBatch(this.db);
    b.update(doc(this.db, 'groups', groupId), patchOps(patch));
    b.set(doc(this.db, 'groups', groupId, 'activity', event.id), clean(event));
    await b.commit();
    queuePush(groupId, event, () => this.idToken());
  }

  async commit(w: Write) {
    const gid = w.event.groupId;
    const b = writeBatch(this.db);
    if (w.expense) b.set(doc(this.db, 'groups', gid, 'expenses', w.expense.id), clean(w.expense));
    b.set(doc(this.db, 'groups', gid, 'activity', w.event.id), clean(w.event));
    b.update(doc(this.db, 'groups', gid), patchOps(w.groupPatch));
    await b.commit();
    queuePush(gid, w.event, () => this.idToken());
  }

  async savePushToken(token: string, lang: string, on: boolean, kind: 'native' | 'web' = 'native') {
    const uid = this.auth.currentUser?.uid;
    if (!uid) return;
    const field = kind === 'web' ? 'webTokens' : 'tokens';
    await setDoc(doc(this.db, 'pushTokens', uid), { [field]: on ? arrayUnion(token) : arrayRemove(token), lang, updatedAt: Date.now() }, { merge: true });
  }

  async reportError(report: ErrorReport) {
    if (!this.auth.currentUser) return;
    await addDoc(collection(this.db, 'errorReports'), report);
  }

  async idToken() {
    return (await this.auth.currentUser?.getIdToken()) ?? null;
  }

  async createInvite(invite: Invite) {
    await setDoc(doc(this.db, 'groups', invite.groupId, 'invites', invite.id), clean(invite));
  }

  async join(groupId: string, inviteId: string, uid: string) {
    const groupRef = doc(this.db, 'groups', groupId);
    // Si ya soy miembro puedo leer el grupo: no gasto un uso del link.
    try {
      const g = await getDoc(groupRef);
      if (g.exists() && (g.data() as Group).memberUids.includes(uid)) return;
    } catch {
      /* sin permiso de lectura: todavía no soy miembro */
    }
    const inviteRef = doc(this.db, 'groups', groupId, 'invites', inviteId);
    await runTransaction(this.db, async (tx) => {
      const snap = await tx.get(inviteRef);
      const before = snap.exists() ? (snap.data() as Invite) : null;
      const after = spendInvite(before, groupId, uid);
      if (after === before) return;
      tx.update(inviteRef, { usedBy: after.usedBy });
      // Escritura "a ciegas" sobre el grupo: las reglas solo dejan sumarse a uno mismo y con un link con usos libres.
      tx.update(groupRef, { memberUids: arrayUnion(uid), [`joinedVia.${uid}`]: inviteId, updatedAt: Date.now() });
    });
  }

  async createTransfer(transfer: AccountTransfer) {
    await setDoc(doc(this.db, 'transfers', transfer.id), clean(transfer));
  }

  async getTransfer(id: string) {
    try {
      const snap = await getDoc(doc(this.db, 'transfers', id));
      return snap.exists() ? (snap.data() as AccountTransfer) : null;
    } catch {
      return null; // vencido: las reglas no dejan leerlo
    }
  }

  async deleteTransfer(id: string) {
    await deleteDoc(doc(this.db, 'transfers', id));
  }

  watchConfig(cb: (c: RemoteConfig | null) => void): Unsub {
    return onSnapshot(
      doc(this.db, 'config', 'app'),
      (s) => {
        if (!s.exists()) return cb(null);
        const d = s.data() as RemoteConfig;
        // La marca de tiempo pasa a milisegundos: así se guarda bien en el dispositivo.
        const p = d.paidSince;
        cb(p && typeof p === 'object' ? { ...d, paidSince: p.toMillis() } : d);
      },
      () => {}, // sin conexión: se queda con lo último conocido
    );
  }

  watchEntitlement(uid: string, cb: (e: Entitlement | null) => void): Unsub {
    return onSnapshot(
      doc(this.db, 'entitlements', uid),
      (s) => cb(s.exists() ? (s.data() as Entitlement) : null),
      () => cb(null),
    );
  }

  async redeemCode(code: string, uid: string) {
    const codeRef = doc(this.db, 'codes', code);
    const entRef = doc(this.db, 'entitlements', uid);
    await runTransaction(this.db, async (tx) => {
      const snap = await tx.get(codeRef);
      const c = snap.exists() ? (snap.data() as PlusCode) : null;
      const check = redeemCheck(c, uid);
      if (check === 'invalid') throw new Error(REDEEM_ERRORS.invalid);
      if (check === 'full') throw new Error(REDEEM_ERRORS.full);
      if (check === 'ok') tx.update(codeRef, { uids: arrayUnion(uid) });
      const ent: Entitlement = { plus: true, code, since: Date.now() };
      tx.set(entRef, ent);
    });
  }

  async putAutoBackup(code: string, backup: AutoBackup) {
    await setDoc(doc(this.db, 'backups', code), clean(backup));
  }

  async getAutoBackup(code: string) {
    try {
      const snap = await getDoc(doc(this.db, 'backups', code));
      return snap.exists() ? (snap.data() as AutoBackup) : null;
    } catch {
      return null;
    }
  }

  watchReminders(uid: string, groupId: string, cb: (r: Reminder[]) => void): Unsub {
    const q = query(collection(this.db, 'reminders'), where('uid', '==', uid), where('groupId', '==', groupId));
    return onSnapshot(
      q,
      (snap) => cb(snap.docs.map((d) => d.data() as Reminder).sort((a, b) => a.at - b.at)),
      () => cb([]),
    );
  }

  async saveReminder(r: Reminder) {
    await setDoc(doc(this.db, 'reminders', r.id), clean(r));
  }

  async deleteReminder(id: string) {
    await deleteDoc(doc(this.db, 'reminders', id));
  }

  async readGroup(groupId: string) {
    const snap = await getDoc(doc(this.db, 'groups', groupId));
    return snap.exists() ? (snap.data() as Group) : null;
  }

  async putFile(file: StoredFile) {
    await setDoc(doc(this.db, 'groups', file.groupId, 'files', file.id), clean(file));
  }

  async getFile(groupId: string, fileId: string) {
    const snap = await getDoc(doc(this.db, 'groups', groupId, 'files', fileId));
    return snap.exists() ? (snap.data() as StoredFile) : null;
  }
}
