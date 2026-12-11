import { useEffect, useState } from 'react';
import { graceEnds, plusForAll, type Entitlement, type RemoteConfig } from '../domain/plus';
import { PLUS_URL } from './links';
import { useStore } from './store';
import { applyAccent } from './theme';

const KEY = 'tabsy:plus:v1';
const CFG_KEY = 'tabsy:config:v1';

function cachedConfig(): RemoteConfig | null {
  try {
    return JSON.parse(localStorage.getItem(CFG_KEY) || 'null') as RemoteConfig | null;
  } catch {
    return null;
  }
}

/** Último estado conocido (para que sin conexión no "desaparezcan" las ventajas al abrir). */
export function cachedPlus(): boolean {
  return localStorage.getItem(KEY) === '1' || plusForAll(cachedConfig());
}

/**
 * ¿Esta cuenta tiene Tabsy+? Sí si canjeó un código, o si el interruptor remoto (config/app)
 * lo tiene activo para todos. Se actualiza en vivo en ambos casos.
 */
export function usePlus(): { plus: boolean; entitlement: Entitlement | null | undefined; forAll: boolean; buyUrl: string; graceUntil: number | null } {
  const { repo, session } = useStore();
  const [ent, setEnt] = useState<Entitlement | null | undefined>(undefined);
  const [cfg, setCfg] = useState<RemoteConfig | null>(cachedConfig);
  useEffect(
    () =>
      repo.watchConfig((c) => {
        setCfg(c);
        localStorage.setItem(CFG_KEY, JSON.stringify(c));
      }),
    [repo],
  );
  useEffect(() => {
    if (!session) return;
    return repo.watchEntitlement(session.uid, (e) => {
      setEnt(e);
      if (e?.plus) localStorage.setItem(KEY, '1');
      else localStorage.removeItem(KEY);
    });
  }, [repo, session]);
  const forAll = plusForAll(cfg);
  const plus = forAll || (ent === undefined ? localStorage.getItem(KEY) === '1' : !!ent?.plus);
  useEffect(() => applyAccent(plus), [plus]);
  // Gracia en curso: gratis para todos, pero con fecha de fin (se avisa en Perfil).
  const end = graceEnds(cfg);
  const graceUntil = forAll && end != null && cfg?.plusForAll !== true ? end : null;
  return { plus, entitlement: ent, forAll, buyUrl: cfg?.plusUrl || PLUS_URL, graceUntil };
}
