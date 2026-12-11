import { useEffect, useState } from 'react';
import type { Entitlement } from '../domain/plus';
import { useStore } from './store';
import { applyAccent } from './theme';

const KEY = 'tabsy:plus:v1';

/** Último estado conocido (para que sin conexión no "desaparezcan" las ventajas al abrir). */
export function cachedPlus(): boolean {
  return localStorage.getItem(KEY) === '1';
}

/** ¿Esta cuenta tiene Tabsy+? Se actualiza en vivo al canjear un código. */
export function usePlus(): { plus: boolean; entitlement: Entitlement | null | undefined } {
  const { repo, session } = useStore();
  const [ent, setEnt] = useState<Entitlement | null | undefined>(undefined);
  useEffect(() => {
    if (!session) return;
    return repo.watchEntitlement(session.uid, (e) => {
      setEnt(e);
      if (e?.plus) localStorage.setItem(KEY, '1');
      else localStorage.removeItem(KEY);
      applyAccent(!!e?.plus);
      window.dispatchEvent(new Event('tabsy-plus'));
    });
  }, [repo, session]);
  return { plus: ent === undefined ? cachedPlus() : !!ent?.plus, entitlement: ent };
}
