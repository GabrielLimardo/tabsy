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

export interface YearCompare {
  year: number;
  /** Enero a diciembre: [este año, año pasado]. Los meses que todavía no llegaron valen null. */
  months: { month: number; now: Cents | null; prev: Cents }[];
  /** Lo gastado este año hasta hoy y el año pasado hasta el mismo día. */
  toDate: Cents;
  prevToDate: Cents;
  /** Categorías que más cambiaron (mismo tramo del año). */
  movers: { emoji: string; now: Cents; prev: Cents }[];
}

/** Tabsy+: este año contra el anterior, mes a mes y a la misma altura del año. */
export function yearCompare(expenses: Expense[], today: string, me?: string): YearCompare {
  const year = Number(today.slice(0, 4));
  const curMonth = Number(today.slice(5, 7));
  const sameDayPrev = `${year - 1}${today.slice(4)}`;
  const value = (e: Expense): Cents => (me ? (shareOf(e)[me] ?? 0) : e.amount);
  const valid = expenses.filter((e) => !e.deleted && e.kind === 'expense' && e.date <= today && value(e) > 0);
  const months = Array.from({ length: 12 }, (_, i) => ({ month: i + 1, now: i + 1 <= curMonth ? 0 : null, prev: 0 }) as { month: number; now: Cents | null; prev: Cents });
  let toDate = 0;
  let prevToDate = 0;
  const catNow = new Map<string, Cents>();
  const catPrev = new Map<string, Cents>();
  for (const e of valid) {
    const y = Number(e.date.slice(0, 4));
    const m = Number(e.date.slice(5, 7));
    const v = value(e);
    const category = e.category === OTHER ? (guessCategory(e.title) ?? OTHER) : e.category;
    if (y === year) {
      months[m - 1].now = (months[m - 1].now ?? 0) + v;
      toDate += v;
      catNow.set(category, (catNow.get(category) ?? 0) + v);
    } else if (y === year - 1) {
      months[m - 1].prev += v;
      if (e.date <= sameDayPrev) {
        prevToDate += v;
        catPrev.set(category, (catPrev.get(category) ?? 0) + v);
      }
    }
  }
  const movers = [...new Set([...catNow.keys(), ...catPrev.keys()])]
    .map((emoji) => ({ emoji, now: catNow.get(emoji) ?? 0, prev: catPrev.get(emoji) ?? 0 }))
    .filter((c) => c.now !== c.prev)
    .sort((a, b) => Math.abs(b.now - b.prev) - Math.abs(a.now - a.prev))
    .slice(0, 3);
  return { year, months, toDate, prevToDate, movers };
}
