import { initializeApp, type FirebaseOptions } from 'firebase/app';
import {
  GoogleAuthProvider,
  deleteUser,
  getAuth,
  indexedDBLocalPersistence,
  initializeAuth,
  linkWithPopup,
  onAuthStateChanged,
  reauthenticateWithPopup,
  signInAnonymously,
  signInWithPopup,
  signInWithRedirect,
  signOut,
  updateProfile,
  type Auth,
  type User,
} from 'firebase/auth';
import {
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
import type { ActivityEvent, Expense, Group, Invite } from '../domain/types';
import { spendInvite, type Write } from './ops';
import type { Repo, Session, Unsub } from './repo';

/**
 * Backend en la nube (Firestore + Firebase Auth: sin login (anónimo) o con Google).
 * Estructura:
 *   groups/{groupId}                      ← Group (memberUids controla el acceso)
 *   groups/{groupId}/expenses/{expenseId} ← Expense
 *   groups/{groupId}/activity/{eventId}   ← ActivityEvent (historial, nunca se edita)
 *   groups/{groupId}/invites/{code}       ← Invite (link de invitación; el código es el secreto)
 * La caché persistente de Firestore deja usar la app sin conexión y sincroniza al volver.
 */

/** Firestore no acepta `undefined` en los documentos. */
function clean<T extends object>(o: T): T {
  return JSON.parse(JSON.stringify(o)) as T;
}

export class FirebaseRepo implements Repo {
  readonly mode = 'cloud' as const;
  /** Dentro del APK el popup de Google no anda (haría falta login nativo): solo cuenta sin login. */
  readonly canUseGoogle = !isNative();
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

  async signIn(name?: string) {
    if (name?.trim()) {
      // Sin cuenta: Firebase anónimo. Anda igual en la web y dentro del APK (no hay popup).
      const { user } = await signInAnonymously(this.auth);
      await updateProfile(user, { displayName: name.trim() });
      this.emitSession();
      return;
    }
    const provider = new GoogleAuthProvider();
    try {
      await signInWithPopup(this.auth, provider);
    } catch (e) {
      // En algunos móviles el popup está bloqueado: probamos con redirección.
      const code = (e as { code?: string }).code ?? '';
      if (code.includes('popup')) await signInWithRedirect(this.auth, provider);
      else throw e;
    }
  }

  async signOut() {
    await signOut(this.auth);
  }

  async rename(name: string) {
    if (!this.auth.currentUser) return;
    await updateProfile(this.auth.currentUser, { displayName: name });
    this.emitSession();
  }

  async linkGoogle() {
    const u = this.auth.currentUser;
    if (!u) return;
    const name = u.displayName;
    try {
      await linkWithPopup(u, new GoogleAuthProvider());
    } catch (e) {
      const code = (e as { code?: string }).code ?? '';
      if (code === 'auth/credential-already-in-use')
        throw new Error('Esa cuenta de Google ya se usa en Tabsy. Cerrá sesión y entrá con Google (los grupos de esta cuenta sin login no pasan a esa).');
      throw e;
    }
    // Conservamos el nombre que ya usaba en los grupos (link no lo pisa, pero por las dudas).
    if (name && this.auth.currentUser) await updateProfile(this.auth.currentUser, { displayName: name });
    this.emitSession();
  }

  async deleteAccount() {
    const u = this.auth.currentUser;
    if (!u) return;
    const uid = u.uid;
    const groups = await getDocs(query(collection(this.db, 'groups'), where('memberUids', 'array-contains', uid)));
    for (const g of groups.docs) {
      const group = g.data() as Group;
      if (group.memberUids.length === 1) {
        // Grupo solo mío: se borra entero (las reglas lo permiten únicamente si sos el único miembro).
        for (const sub of ['expenses', 'activity', 'invites']) {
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
    try {
      await deleteUser(u);
    } catch (e) {
      const code = (e as { code?: string }).code ?? '';
      if (code === 'auth/requires-recent-login' && !u.isAnonymous) {
        await reauthenticateWithPopup(u, new GoogleAuthProvider());
        await deleteUser(u);
      } else if (code === 'auth/requires-recent-login') {
        // Cuenta anónima vieja: sus datos ya no están en ningún grupo; cerramos la sesión.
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
    b.update(doc(this.db, 'groups', groupId), clean(patch));
    b.set(doc(this.db, 'groups', groupId, 'activity', event.id), clean(event));
    await b.commit();
  }

  async commit(w: Write) {
    const gid = w.event.groupId;
    const b = writeBatch(this.db);
    if (w.expense) b.set(doc(this.db, 'groups', gid, 'expenses', w.expense.id), clean(w.expense));
    b.set(doc(this.db, 'groups', gid, 'activity', w.event.id), clean(w.event));
    b.update(doc(this.db, 'groups', gid), clean(w.groupPatch));
    await b.commit();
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
}
