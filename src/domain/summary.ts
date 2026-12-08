import { computeBalances, settleUp, shareOf } from './balances';
import { spendingStats } from './stats';
import type { Cents, Expense, Group, Transfer } from './types';

export interface PersonSummary {
  id: string;
  name: string;
  /** Lo que puso de su bolsillo en gastos. */
  paid: Cents;
  /** Lo que le tocaba de esos gastos. */
  share: Cents;
  /** Saldo a hoy, con pagos entre ustedes e ingresos incluidos (+ le deben, − debe). */
  balance: Cents;
}

export interface TripSummary {
  total: Cents;
  count: number;
  from?: string;
  to?: string;
  people: PersonSummary[];
  byCategory: { emoji: string; amount: Cents }[];
  transfers: Transfer[];
  /** Gastos del resumen (sin borrados ni a futuro), por fecha. */
  expenses: Expense[];
}

/** Todo lo que va en el resumen del viaje/grupo (PDF y planilla). */
export function tripSummary(group: Group, expenses: Expense[], today: string): TripSummary {
  const live = expenses.filter((e) => !e.deleted && e.date <= today).sort((a, b) => a.date.localeCompare(b.date) || a.createdAt - b.createdAt);
  const ids = group.members.map((m) => m.id);
  const bal = computeBalances(live, ids, today);
  const stats = spendingStats(live, { to: today });
  const people = group.members.map((m) => {
    let paid = 0;
    let share = 0;
    for (const e of live) {
      if (e.kind !== 'expense') continue;
      paid += e.payers[m.id] ?? 0;
      share += shareOf(e)[m.id] ?? 0;
    }
    return { id: m.id, name: m.name, paid, share, balance: bal[m.id] ?? 0 };
  });
  return {
    total: stats.total,
    count: stats.count,
    from: live[0]?.date,
    to: live[live.length - 1]?.date,
    people,
    byCategory: stats.byCategory.map(({ emoji, amount }) => ({ emoji, amount })),
    transfers: settleUp(bal),
    expenses: live,
  };
}

/** ¿Quedaron todos a mano? */
export const allSettled = (balances: Record<string, Cents>) => Object.values(balances).every((v) => v === 0);
