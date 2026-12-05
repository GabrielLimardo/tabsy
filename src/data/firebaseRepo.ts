import { initializeApp, type FirebaseOptions } from 'firebase/app';
import {
  GoogleAuthProvider,
  getAuth,
  onAuthStateChanged,
  signInWithPopup,
  signInWithRedirect,
  signOut,
  updateProfile,
} from 'firebase/auth';
import {
  arrayUnion,
  collection,
  doc,
  getFirestore,
  initializeFirestore,
  limit,
  onSnapshot,
  orderBy,
  persistentLocalCache,
  persistentMultipleTabManager,
  query,
  updateDoc,
  where,
  writeBatch,
  type Firestore,
} from 'firebase/firestore';
import type { ActivityEvent, Expense, Group } from '../domain/types';
import type { Write } from './ops';
import type { Repo, Session, Unsub } from './repo';

/**
 * Backend en la nube (Firestore + Firebase Auth con Google).
 * Estructura:
 *   groups/{groupId}                      ← Group (memberUids controla el acceso)
 *   groups/{groupId}/expenses/{expenseId} ← Expense
 *   groups/{groupId}/activity/{eventId}   ← ActivityEvent (historial, nunca se edita)
 * La caché persistente de Firestore deja usar la app sin conexión y sincroniza al volver.
 */

/** Firestore no acepta `undefined` en los documentos. */
function clean<T extends object>(o: T): T {
  return JSON.parse(JSON.stringify(o)) as T;
}

export class FirebaseRepo implements Repo {
  readonly mode = 'cloud' as const;
  private db: Firestore;
  private auth;

  constructor(config: FirebaseOptions) {
    const app = initializeApp(config);
    try {
      this.db = initializeFirestore(app, { localCache: persistentLocalCache({ tabManager: persistentMultipleTabManager() }) });
    } catch {
      this.db = getFirestore(app);
    }
    this.auth = getAuth(app);
  }

  watchSession(cb: (s: Session | null) => void): Unsub {
    return onAuthStateChanged(this.auth, (u) =>
      cb(u ? { uid: u.uid, name: u.displayName || u.email?.split('@')[0] || 'Yo', email: u.email ?? undefined } : null),
    );
  }

  async signIn() {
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
    if (this.auth.currentUser) await updateProfile(this.auth.currentUser, { displayName: name });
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

  async join(groupId: string, uid: string) {
    // Escritura "a ciegas": todavía no podemos leer el grupo; las reglas solo permiten sumarse a uno mismo.
    await updateDoc(doc(this.db, 'groups', groupId), { memberUids: arrayUnion(uid), updatedAt: Date.now() });
  }
}
