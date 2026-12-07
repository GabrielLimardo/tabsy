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
  getDoc,
  getFirestore,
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
import type { ActivityEvent, Expense, Group, Invite } from '../domain/types';
import { spendInvite, type Write } from './ops';
import type { Repo, Session, Unsub } from './repo';

/**
 * Backend en la nube (Firestore + Firebase Auth con Google).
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
