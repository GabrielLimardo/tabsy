import { useSyncExternalStore } from 'react';

/**
 * Borrar un grupo no pregunta nada: la fila desaparece al instante y sale un aviso con "Deshacer".
 * El borrado de verdad espera unos segundos; si tocás Deshacer, nunca llega a pasar.
 *
 * Vive fuera de los componentes porque el borrado puede arrancar desde el menú del grupo y el que
 * tiene que esconder la fila es la pantalla de inicio.
 *
 * Si cerrás la app dentro de esos segundos el borrado no ocurre y el grupo sigue estando: preferimos
 * eso a borrar de más.
 */
const GRACE_MS = 6500;

const timers = new Map<string, number>();
let ids: string[] = [];
const subs = new Set<() => void>();

function changed() {
  ids = [...timers.keys()];
  for (const f of subs) f();
}

/** Los grupos que están por borrarse y no hay que mostrar. */
export function usePendingDeletes(): string[] {
  return useSyncExternalStore(
    (f) => {
      subs.add(f);
      return () => subs.delete(f);
    },
    () => ids,
    () => ids,
  );
}

/** Esconde el grupo y programa el borrado. `run` es lo que borra de verdad. */
export function scheduleGroupDelete(groupId: string, run: () => Promise<void>, onError: () => void) {
  cancelGroupDelete(groupId);
  const timer = window.setTimeout(() => {
    timers.delete(groupId);
    changed();
    void run().catch((e) => {
      console.warn(e);
      onError();
    });
  }, GRACE_MS);
  timers.set(groupId, timer);
  changed();
}

/** Deshacer: el grupo vuelve y no se borra nada. Devuelve false si ya era tarde. */
export function cancelGroupDelete(groupId: string): boolean {
  const timer = timers.get(groupId);
  if (timer === undefined) return false;
  clearTimeout(timer);
  timers.delete(groupId);
  changed();
  return true;
}
