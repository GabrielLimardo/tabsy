import { OTHER, guessCategory } from './categories';
import { shareOf } from './balances';
import type { Cents, Expense } from './types';

export interface CategoryChange {
  emoji: string;
  now: Cents;
  before: Cents;
  /** Variación en % (null si el mes pasado no hubo gasto en esa categoría). */
  pct: number | null;
}

export interface MonthReport {
  month: string; // YYYY-MM
  /** Gastado este mes hasta hoy. */
  now: Cents;
  /** Gastado el mes pasado hasta el mismo día (comparación justa a mitad de mes). */
  before: Cents;
  pct: number | null;
  /** Categorías con más cambio (en dinero), de mayor a menor. */
  changes: CategoryChange[];
}

const pctOf = (now: number, before: number) => (before > 0 ? Math.round(((now - before) / before) * 100) : null);

/** Mismo día del mes anterior (o el último día, si ese mes es más corto). */
function sameDayLastMonth(today: string): { from: string; to: string } {
  const [y, m, d] = today.split('-').map(Number);
  const py = m === 1 ? y - 1 : y;
  const pm = m === 1 ? 12 : m - 1;
  const last = new Date(py, pm, 0).getDate();
  const ym = `${py}-${String(pm).padStart(2, '0')}`;
  return { from: `${ym}-01`, to: `${ym}-${String(Math.min(d, last)).padStart(2, '0')}` };
}

/**
 * "Este mes gastaste 12 % más que el mes pasado a esta altura, sobre todo en restaurantes".
 * Pensado para los grupos "solo yo"; con `me` cuenta solo mi parte de cada gasto.
 */
export function monthReport(expenses: Expense[], today: string, me?: string): MonthReport {
  const month = today.slice(0, 7);
  const prev = sameDayLastMonth(today);
  const value = (e: Expense) => (me ? (shareOf(e)[me] ?? 0) : e.amount);
  const now = new Map<string, Cents>();
  const before = new Map<string, Cents>();
  for (const e of expenses) {
    if (e.deleted || e.kind !== 'expense') continue;
    const cat = e.category === OTHER ? (guessCategory(e.title) ?? OTHER) : e.category;
    const target = e.date >= `${month}-01` && e.date <= today ? now : e.date >= prev.from && e.date <= prev.to ? before : null;
    if (target) target.set(cat, (target.get(cat) ?? 0) + value(e));
  }
  const sum = (m: Map<string, Cents>) => [...m.values()].reduce((a, b) => a + b, 0);
  const cats = new Set([...now.keys(), ...before.keys()]);
  const changes = [...cats]
    .map((emoji) => {
      const n = now.get(emoji) ?? 0;
      const b = before.get(emoji) ?? 0;
      return { emoji, now: n, before: b, pct: pctOf(n, b) };
    })
    .filter((c) => c.now !== c.before)
    .sort((a, b) => Math.abs(b.now - b.before) - Math.abs(a.now - a.before));
  const total = sum(now);
  const prevTotal = sum(before);
  return { month, now: total, before: prevTotal, pct: pctOf(total, prevTotal), changes };
}
