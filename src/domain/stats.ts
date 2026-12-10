import { shareOf } from './balances';
import { OTHER, guessCategory, normalize } from './categories';
import type { Cents, Expense } from './types';

export type Period = 'month' | 'lastMonth' | 'year' | 'all';

/** Rango de fechas (YYYY-MM-DD, inclusivo) de un período; nunca pasa de hoy. */
export function periodRange(p: Period, today: string): { from?: string; to: string } {
  const [y, m] = today.split('-').map(Number);
  const pad = (n: number) => String(n).padStart(2, '0');
  if (p === 'month') return { from: `${y}-${pad(m)}-01`, to: today };
  if (p === 'year') return { from: `${y}-01-01`, to: today };
  if (p === 'lastMonth') {
    const py = m === 1 ? y - 1 : y;
    const pm = m === 1 ? 12 : m - 1;
    return { from: `${py}-${pad(pm)}-01`, to: `${py}-${pad(pm)}-31` };
  }
  return { to: today };
}

export interface SpendingStats {
  total: Cents;
  count: number;
  byCategory: { emoji: string; amount: Cents; count: number }[];
  /** Últimos 6 meses hasta el final del rango, incluidos los que no tienen gastos. */
  byMonth: { month: string; amount: Cents }[];
  /** Quién puso el dinero (solo con alcance "grupo"). */
  byPayer: { id: string; amount: Cents }[];
  /** En qué se va más: títulos agrupados. */
  top: { title: string; category: string; amount: Cents; count: number }[];
}

/**
 * Estadísticas de gasto. Solo cuentan gastos (no ingresos ni transferencias), sin borrados
 * y sin gastos programados a futuro. Con `me` se mira solo mi parte de cada gasto.
 */
export function spendingStats(expenses: Expense[], opts: { from?: string; to: string; me?: string }): SpendingStats {
  const { from, to, me } = opts;
  const value = (e: Expense): Cents => (me ? (shareOf(e)[me] ?? 0) : e.amount);
  const valid = expenses.filter((e) => !e.deleted && e.kind === 'expense' && e.date <= to && value(e) > 0);
  const inRange = valid.filter((e) => !from || e.date >= from);

  const cats = new Map<string, { amount: Cents; count: number }>();
  const payers = new Map<string, Cents>();
  const titles = new Map<string, { title: string; category: string; amount: Cents; count: number }>();
  let total = 0;
  for (const e of inRange) {
    const v = value(e);
    total += v;
    // Gastos cargados como "Otros" (p. ej. antes de la categoría automática): se adivina por el título.
    const category = e.category === OTHER ? (guessCategory(e.title) ?? OTHER) : e.category;
    const c = cats.get(category) ?? { amount: 0, count: 0 };
    c.amount += v;
    c.count++;
    cats.set(category, c);
    if (!me) for (const [id, paid] of Object.entries(e.payers)) payers.set(id, (payers.get(id) ?? 0) + paid);
    const key = normalize(e.title) || e.category;
    const tt = titles.get(key) ?? { title: e.title, category, amount: 0, count: 0 };
    tt.amount += v;
    tt.count++;
    titles.set(key, tt);
  }

  const [ty, tm] = to.split('-').map(Number);
  const months: string[] = [];
  for (let i = 5; i >= 0; i--) {
    const d = new Date(ty, tm - 1 - i, 1);
    months.push(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`);
  }
  const byMonthMap = new Map(months.map((mo) => [mo, 0]));
  for (const e of valid) {
    const mo = e.date.slice(0, 7);
    if (byMonthMap.has(mo)) byMonthMap.set(mo, byMonthMap.get(mo)! + value(e));
  }

  return {
    total,
    count: inRange.length,
    byCategory: [...cats.entries()].map(([emoji, v]) => ({ emoji, ...v })).sort((a, b) => b.amount - a.amount),
    byMonth: months.map((month) => ({ month, amount: byMonthMap.get(month)! })),
    byPayer: [...payers.entries()].map(([id, amount]) => ({ id, amount })).sort((a, b) => b.amount - a.amount),
    top: [...titles.values()].sort((a, b) => b.amount - a.amount).slice(0, 5),
  };
}
