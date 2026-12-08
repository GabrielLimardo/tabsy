import { shareOf } from './balances';
import { formatMoney } from './money';
import type { Expense, FieldChange, Member } from './types';

const KIND_LABEL = { expense: 'Gasto', income: 'Ingreso', transfer: 'Transferencia' } as const;
const MODE_LABEL = { equal: 'a partes iguales', shares: 'por partes', days: 'por días', amounts: 'por importes', percent: 'por porcentaje' } as const;

function nameOf(members: Member[], id: string): string {
  return members.find((m) => m.id === id)?.name ?? 'alguien que ya no está';
}

function describeMoneyMap(map: Record<string, number>, members: Member[], currency: string): string {
  const entries = Object.entries(map).filter(([, v]) => v);
  if (!entries.length) return '—';
  return entries
    .sort(([a], [b]) => nameOf(members, a).localeCompare(nameOf(members, b)))
    .map(([id, v]) => `${nameOf(members, id)} ${formatMoney(v, currency)}`)
    .join(', ');
}

/** Cambios legibles entre dos versiones de un gasto, para el historial y el feed de actividad. */
export function diffExpense(before: Expense, after: Expense, members: Member[], currency: string): FieldChange[] {
  const changes: FieldChange[] = [];
  const push = (field: string, label: string, b: string, a: string) => {
    if (b !== a) changes.push({ field, label, before: b, after: a });
  };
  push('kind', 'Tipo', KIND_LABEL[before.kind], KIND_LABEL[after.kind]);
  push('title', 'Título', before.title, after.title);
  push('category', 'Categoría', before.category, after.category);
  push('amount', 'Importe', formatMoney(before.amount, currency), formatMoney(after.amount, currency));
  push('date', 'Fecha', before.date, after.date);
  push('payers', 'Pagó', describeMoneyMap(before.payers, members, currency), describeMoneyMap(after.payers, members, currency));
  push('splitMode', 'Reparto', MODE_LABEL[before.splitMode], MODE_LABEL[after.splitMode]);
  push('split', 'Le toca a', describeMoneyMap(shareOf(before), members, currency), describeMoneyMap(shareOf(after), members, currency));
  push('note', 'Nota', before.note ?? '', after.note ?? '');
  const orig = (e: Expense) => (e.currency && e.originalAmount != null ? formatMoney(e.originalAmount, e.currency) : '');
  push('currency', 'Moneda', orig(before), orig(after));
  push('receipt', 'Comprobante', before.receipt?.name ?? '', after.receipt?.name ?? '');
  return changes;
}
