import type { RecurringExpense, RepeatEvery } from './types';

/** "2026-12" → "2027-01". */
export function nextMonth(month: string): string {
  const [y, m] = month.split('-').map(Number);
  return m === 12 ? `${y + 1}-01` : `${y}-${String(m + 1).padStart(2, '0')}`;
}

/** Fecha (YYYY-MM-DD) en que toca un gasto fijo ese mes. */
export const recurringDate = (month: string, day: number) => `${month}-${String(Math.min(Math.max(1, day), 28)).padStart(2, '0')}`;

/**
 * Meses que faltan cargar de un gasto fijo hasta hoy (incluido el actual si ya llegó el día).
 * Tope de 24 por si alguien vuelve a abrir la app después de mucho tiempo.
 */
export function dueMonths(r: Pick<RecurringExpense, 'day' | 'lastMonth'>, today: string): string[] {
  const out: string[] = [];
  for (let m = nextMonth(r.lastMonth); recurringDate(m, r.day) <= today && out.length < 24; m = nextMonth(m)) out.push(m);
  return out;
}

/** Id fijo del gasto de un mes (o de un día, en los semanales): si dos teléfonos lo cargan a la vez, es el mismo documento y no se duplica. */
export const recurringExpenseId = (recurringId: string, key: string) => `rec_${recurringId}_${key.replace(/-/g, '')}`;

/** "2026-11" + 3 → "2027-02". */
export function addMonths(month: string, n: number): string {
  const [y, m] = month.split('-').map(Number);
  const total = y * 12 + (m - 1) + n;
  return `${Math.floor(total / 12)}-${String((total % 12) + 1).padStart(2, '0')}`;
}

/** "2026-12-28" + 7 → "2027-01-04" (en UTC, sin horario de verano). */
export function addDays(date: string, n: number): string {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

/** Cada cuántos meses toca uno mensual o anual. */
const monthStep = (r: Pick<RecurringExpense, 'every' | 'interval'>) => Math.max(1, r.interval ?? 1) * (r.every === 'year' ? 12 : 1);

export interface DueRun {
  /** Lo que identifica esa vez: el mes (YYYY-MM) o, en los semanales, el día (YYYY-MM-DD). */
  key: string;
  date: string;
}

/**
 * Las veces que faltan cargar de un gasto fijo hasta hoy, sea semanal, mensual (cada N meses) o anual.
 * Tope de 24 (o 60 semanas) por si alguien vuelve a abrir la app después de mucho tiempo.
 */
export function dueRuns(r: Pick<RecurringExpense, 'day' | 'lastMonth' | 'every' | 'interval' | 'lastDate'>, today: string): DueRun[] {
  const out: DueRun[] = [];
  if (r.every === 'week') {
    const step = 7 * Math.max(1, r.interval ?? 1);
    const start = r.lastDate ?? recurringDate(r.lastMonth, r.day);
    for (let d = addDays(start, step); d <= today && out.length < 60; d = addDays(d, step)) out.push({ key: d, date: d });
    return out;
  }
  const step = monthStep(r);
  for (let m = addMonths(r.lastMonth, step); recurringDate(m, r.day) <= today && out.length < 24; m = addMonths(m, step)) out.push({ key: m, date: recurringDate(m, r.day) });
  return out;
}

/** Cómo se escribe la frecuencia en el formulario: "week:1", "month:3", "year:1". */
export function repeatCode(r?: Pick<RecurringExpense, 'day' | 'every' | 'interval'>): string {
  return `${r?.every ?? 'month'}:${Math.max(1, r?.interval ?? 1)}`;
}

export function parseRepeatCode(code: string): { every: RepeatEvery; interval: number } {
  const [e, n] = code.split(':');
  const every: RepeatEvery = e === 'week' || e === 'year' ? e : 'month';
  return { every, interval: Math.max(1, Math.min(52, Number(n) || 1)) };
}
