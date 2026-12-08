import type { RecurringExpense } from './types';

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

/** Id fijo del gasto de un mes: si dos teléfonos lo cargan a la vez, es el mismo documento y no se duplica. */
export const recurringExpenseId = (recurringId: string, month: string) => `rec_${recurringId}_${month.replace('-', '')}`;
