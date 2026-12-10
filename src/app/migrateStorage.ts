/**
 * Migración única del prefijo del almacenamiento local: `cc:` (nombre antiguo) -> `tabsy:`.
 * Mueve sesión, datos del modo local, idioma, tema, avisos, etc. sin perder nada: copia cada clave a la nueva
 * y recién entonces borra la vieja (una a una, para no duplicar el espacio). Si ya existe la nueva, manda la nueva.
 * Es idempotente: sin claves `cc:` no hace nada.
 */
export const LEGACY_PREFIX = 'cc:';
export const PREFIX = 'tabsy:';

type KV = Pick<Storage, 'length' | 'key' | 'getItem' | 'setItem' | 'removeItem'>;

export function migrateLegacyStorage(storage: KV): number {
  const legacy: string[] = [];
  for (let i = 0; i < storage.length; i++) {
    const k = storage.key(i);
    if (k?.startsWith(LEGACY_PREFIX)) legacy.push(k);
  }
  let moved = 0;
  for (const oldKey of legacy) {
    const value = storage.getItem(oldKey);
    if (value === null) continue;
    const newKey = PREFIX + oldKey.slice(LEGACY_PREFIX.length);
    try {
      if (storage.getItem(newKey) === null) storage.setItem(newKey, value);
    } catch {
      continue; // sin espacio: se deja la vieja intacta, no se pierde nada
    }
    storage.removeItem(oldKey);
    moved++;
  }
  return moved;
}

/** Se ejecuta al cargar la app, antes de que nada lea el almacenamiento. */
export function runStorageMigration(): void {
  try {
    migrateLegacyStorage(window.localStorage);
  } catch {
    // Almacenamiento no disponible (modo privado estricto): la app ya trabaja sin él.
  }
}
