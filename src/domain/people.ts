import { computeBalances, settleUp } from './balances';
import type { Cents, Expense, Group } from './types';

/** Un pago pendiente entre tú y otra persona dentro de un grupo. */
export interface PairDebt {
  groupId: string;
  /** Ids de miembro dentro de ese grupo. */
  from: string;
  to: string;
  amount: Cents;
  currency: string;
  /** true = esa persona te debe a ti. */
  owedToMe: boolean;
}

export interface PersonBalance {
  uid: string;
  name: string;
  /** Neto por moneda: positivo = te debe, negativo = le debés. */
  net: Record<string, Cents>;
  debts: PairDebt[];
}

/**
 * Cuánto te debe (o le debés a) cada persona sumando todos los grupos donde están los dos.
 * Las personas se reconocen por su cuenta (quien entró con el link y eligió quién era); los
 * participantes sin cuenta no se pueden cruzar entre grupos y quedan fuera.
 * Se usan los pagos mínimos de cada grupo (los mismos de "Para quedar a mano").
 */
export function balancesByPerson(groups: Group[], expensesByGroup: Record<string, Expense[]>, myUid: string, today: string): PersonBalance[] {
  const people = new Map<string, PersonBalance>();
  for (const g of groups) {
    const me = g.links[myUid];
    const expenses = expensesByGroup[g.id];
    if (!me || !expenses || g.members.length < 2) continue;
    const uidOf = new Map(Object.entries(g.links).map(([uid, m]) => [m, uid]));
    const transfers = settleUp(computeBalances(expenses, g.members.map((m) => m.id), today));
    for (const x of transfers) {
      if (x.from !== me && x.to !== me) continue;
      const other = x.from === me ? x.to : x.from;
      const uid = uidOf.get(other);
      if (!uid || uid === myUid) continue;
      const p = people.get(uid) ?? { uid, name: g.members.find((m) => m.id === other)?.name ?? '?', net: {}, debts: [] };
      const owedToMe = x.to === me;
      p.net[g.currency] = (p.net[g.currency] ?? 0) + (owedToMe ? x.amount : -x.amount);
      p.debts.push({ groupId: g.id, from: x.from, to: x.to, amount: x.amount, currency: g.currency, owedToMe });
      people.set(uid, p);
    }
  }
  return [...people.values()].sort((a, b) => maxAbs(b) - maxAbs(a));
}

/**
 * Cuántas personas sin cuenta (nunca entraron con el link) tienen un pago pendiente contigo.
 * No se pueden cruzar entre grupos, así que "Con cada persona" las deja fuera: esto sirve para avisarlo.
 */
export function unlinkedPeopleWithDebts(groups: Group[], expensesByGroup: Record<string, Expense[]>, myUid: string, today: string): number {
  let n = 0;
  for (const g of groups) {
    const me = g.links[myUid];
    const expenses = expensesByGroup[g.id];
    if (!me || !expenses || g.members.length < 2) continue;
    const linked = new Set(Object.values(g.links));
    const others = new Set<string>();
    for (const x of settleUp(computeBalances(expenses, g.members.map((m) => m.id), today))) {
      if (x.from !== me && x.to !== me) continue;
      const other = x.from === me ? x.to : x.from;
      if (!linked.has(other)) others.add(other);
    }
    n += others.size;
  }
  return n;
}

const maxAbs = (p: PersonBalance) => Math.max(...Object.values(p.net).map(Math.abs));

const norm = (s: string) => s.trim().normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

/**
 * Sugerencia (nunca vínculo): el único nombre sin cuenta que coincide EXACTAMENTE (ignorando
 * mayúsculas y tildes) con el nombre de perfil de esta cuenta. Si la cuenta ya está vinculada,
 * hay 0 o 2+ coincidencias, o el nombre ya lo ocupa otra cuenta, no se sugiere nada.
 */
export function suggestSeat(group: Group, uid: string, profileName: string | undefined): string | undefined {
  if (group.links[uid] || !profileName || !norm(profileName)) return undefined;
  const taken = new Set(Object.values(group.links));
  const hits = group.members.filter((m) => !taken.has(m.id) && norm(m.name) === norm(profileName));
  return hits.length === 1 ? hits[0].id : undefined;
}

/** La cuenta es de un grupo de varios pero no tiene un nombre válido: antes de cargar un gasto hay que elegir quién es. */
export function needsSeat(group: Group, uid: string): boolean {
  if (group.members.length < 2) return false;
  const seat = group.links[uid];
  return !(seat && group.members.some((m) => m.id === seat));
}

/**
 * Quién aparece preseleccionado como pagador al cargar un gasto: el nombre que ocupa esta cuenta.
 * Si la cuenta todavía no eligió quién es no se vincula nada: se usa la sugerencia por nombre de
 * perfil exacto (editable en el formulario); sin ella, en un grupo de varios queda sin elegir y en
 * uno de una sola persona es esa persona.
 */
export function defaultPayer(group: Group, uid: string, profileName?: string): string | undefined {
  const seat = group.links[uid];
  if (seat && group.members.some((m) => m.id === seat)) return seat;
  if (group.members.length === 1) return group.members[0].id;
  return suggestSeat(group, uid, profileName);
}
