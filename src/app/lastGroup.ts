import type { Group } from '../domain/types';

/** Último grupo donde se cargó un gasto: el acceso rápido "Nuevo gasto" va directo ahí. */
const KEY = 'tabsy:lastGroup';

export function rememberGroup(groupId: string) {
  localStorage.setItem(KEY, groupId);
}

/** Grupo sugerido para un gasto nuevo: el último usado si sigue activo; si hay uno solo activo, ese. */
export function suggestedGroup(groups: Group[]): Group | undefined {
  const active = groups.filter((g) => !g.archived);
  const last = active.find((g) => g.id === localStorage.getItem(KEY));
  return last ?? (active.length === 1 ? active[0] : undefined);
}
