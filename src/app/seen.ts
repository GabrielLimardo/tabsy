import { useCallback, useSyncExternalStore } from 'react';
import type { ActivitySummary } from '../domain/types';

/**
 * Hasta cuándo vio este dispositivo cada grupo, para marcar lo nuevo
 * ("3 cambios desde tu última visita"). Se guarda por dispositivo a propósito:
 * si lo viste en el móvil, en el navegador del PC sigue apareciendo como nuevo.
 */
const KEY = 'tabsy:seen:v1';
const listeners = new Set<() => void>();

function read(): Record<string, number> {
  try {
    return JSON.parse(localStorage.getItem(KEY) || '{}');
  } catch {
    return {};
  }
}

let cache = read();

export function markSeen(groupId: string, at = Date.now()) {
  cache = { ...cache, [groupId]: Math.max(at, cache[groupId] ?? 0) };
  localStorage.setItem(KEY, JSON.stringify(cache));
  listeners.forEach((l) => l());
}

export function useSeen(): Record<string, number> {
  const sub = useCallback((l: () => void) => {
    listeners.add(l);
    return () => listeners.delete(l);
  }, []);
  return useSyncExternalStore(sub, () => cache);
}

/** Cambio hecho por otra persona después de la última visita. */
export function isUnseen(last: ActivitySummary | undefined, seenAt: number | undefined, myUid: string): boolean {
  return !!last && last.actor.uid !== myUid && last.at > (seenAt ?? 0);
}
