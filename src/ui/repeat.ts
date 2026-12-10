import { formatShortDay } from '../domain/text';
import type { RecurringExpense } from '../domain/types';
import { t } from '../i18n/i18n';

/** Cuándo se repite un gasto fijo, en palabras: "el 5 de cada mes", "cada 2 semanas", "cada año el 5 mar". */
export function repeatLabel(r: Pick<RecurringExpense, 'every' | 'interval' | 'day' | 'lastDate'> & { lastMonth?: string }): string {
  const n = Math.max(1, r.interval ?? 1);
  if (r.every === 'week') return n === 1 ? t('se carga solo cada semana') : t('se carga solo cada {n} semanas', { n });
  if (r.every === 'year') {
    const when = r.lastDate ?? (r.lastMonth ? `${r.lastMonth}-${String(r.day).padStart(2, '0')}` : '');
    return when ? t('se carga solo cada año, el {date}', { date: formatShortDay(when) }) : t('se carga solo cada año');
  }
  return n === 1 ? t('se carga solo el día {d} de cada mes', { d: r.day }) : t('se carga solo el día {d}, cada {n} meses', { d: r.day, n });
}
