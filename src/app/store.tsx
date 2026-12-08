import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { firebaseConfigFromEnv } from '../data/config';
import { LocalRepo } from '../data/localRepo';
import type { Repo, Session, Unsub } from '../data/repo';
import type { ActivityEvent, Expense, Group } from '../domain/types';

/** Firebase (~650 KB) solo se descarga si está configurado. */
async function makeRepo(): Promise<Repo> {
  const cfg = firebaseConfigFromEnv();
  if (!cfg) return new LocalRepo();
  const { FirebaseRepo } = await import('../data/firebaseRepo');
  return new FirebaseRepo(cfg);
}

interface Ctx {
  repo: Repo;
  session: Session | null | undefined; // undefined = cargando
}

const StoreCtx = createContext<Ctx | null>(null);

export function StoreProvider({ children }: { children: ReactNode }) {
  const [repo, setRepo] = useState<Repo | null>(null);
  const [session, setSession] = useState<Session | null | undefined>(undefined);
  useEffect(() => {
    makeRepo().then(setRepo);
  }, []);
  useEffect(() => repo?.watchSession(setSession), [repo]);
  if (!repo) return <div className="loading" aria-busy="true" />;
  return <StoreCtx.Provider value={{ repo, session }}>{children}</StoreCtx.Provider>;
}

export function useStore(): Ctx {
  const c = useContext(StoreCtx);
  if (!c) throw new Error('StoreProvider falta');
  return c;
}

/** Sesión ya iniciada (las pantallas internas solo se muestran con sesión). */
export function useSession(): Session {
  const { session } = useStore();
  if (!session) throw new Error('Sin sesión');
  return session;
}

/** Suscripción en vivo genérica: devuelve undefined mientras carga. */
function useLive<T>(subscribe: ((cb: (v: T) => void) => () => void) | null, deps: unknown[]): T | undefined {
  const [value, setValue] = useState<T | undefined>(undefined);
  useEffect(() => {
    setValue(undefined);
    if (!subscribe) return;
    return subscribe(setValue);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
  return value;
}

export function useGroups(): Group[] | undefined {
  const { repo, session } = useStore();
  return useLive<Group[]>(session ? (cb) => repo.watchGroups(session.uid, cb) : null, [repo, session?.uid]);
}

export function useGroup(id: string): Group | null | undefined {
  const { repo } = useStore();
  return useLive<Group | null>((cb) => repo.watchGroup(id, cb), [repo, id]);
}

export function useExpenses(groupId: string): Expense[] | undefined {
  const { repo } = useStore();
  return useLive<Expense[]>((cb) => repo.watchExpenses(groupId, cb), [repo, groupId]);
}

export function useActivity(groupId: string): ActivityEvent[] | undefined {
  const { repo } = useStore();
  return useLive<ActivityEvent[]>((cb) => repo.watchActivity(groupId, cb), [repo, groupId]);
}

/** Actividad de varios grupos a la vez, mezclada y ordenada (feed general). */
export function useAllActivity(groupIds: string[]): ActivityEvent[] | undefined {
  const { repo } = useStore();
  const key = groupIds.join(',');
  const [byGroup, setByGroup] = useState<Record<string, ActivityEvent[]>>({});
  useEffect(() => {
    setByGroup({});
    const uns = groupIds.map((gid) => repo.watchActivity(gid, (evs) => setByGroup((prev) => ({ ...prev, [gid]: evs }))));
    return () => uns.forEach((u) => u());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [repo, key]);
  if (groupIds.length && Object.keys(byGroup).length < groupIds.length) return undefined;
  return Object.values(byGroup)
    .flat()
    .sort((a, b) => b.at - a.at);
}

/** Gastos de varios grupos a la vez (saldo por persona, copia de seguridad). undefined hasta tener todos. */
export function useAllExpenses(groupIds: string[]): Record<string, Expense[]> | undefined {
  const { repo } = useStore();
  const key = groupIds.join(',');
  const [byGroup, setByGroup] = useState<Record<string, Expense[]>>({});
  useEffect(() => {
    setByGroup({});
    const uns = groupIds.map((gid) => repo.watchExpenses(gid, (es) => setByGroup((prev) => ({ ...prev, [gid]: es }))));
    return () => uns.forEach((u) => u());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [repo, key]);
  if (groupIds.some((id) => !byGroup[id])) return undefined;
  return byGroup;
}

/** Lee una sola vez los gastos de un grupo (para exportar sin quedar suscripto). */
export function readExpensesOnce(repo: Repo, groupId: string): Promise<Expense[]> {
  return new Promise((resolve) => {
    let un: Unsub | null = null;
    let done = false;
    un = repo.watchExpenses(groupId, (es) => {
      if (done) return;
      done = true;
      resolve(es);
      queueMicrotask(() => un?.());
    });
    if (done) un();
  });
}
