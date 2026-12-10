import { computeBalances, settleUp } from './balances';
import type { Cents, Expense, Group } from './types';

/** Un pago pendiente entre vos y otra persona dentro de un grupo. */
export interface PairDebt {
  groupId: string;
  /** Ids de miembro dentro de ese grupo. */
  from: string;
  to: string;
  amount: Cents;
  currency: string;
  /** true = esa persona te debe a vos. */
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

const maxAbs = (p: PersonBalance) => Math.max(...Object.values(p.net).map(Math.abs));

/**
 * Quién aparece preseleccionado como pagador al cargar un gasto: el nombre que ocupa esta cuenta.
 * Si la cuenta todavía no eligió quién es (o su nombre ya no está), no se adivina: en un grupo de
 * varios queda sin elegir; en uno de una sola persona es esa persona.
 */
export function defaultPayer(group: Group, uid: string): string | undefined {
  const seat = group.links[uid];
  if (seat && group.members.some((m) => m.id === seat)) return seat;
  return group.members.length === 1 ? group.members[0].id : undefined;
}
