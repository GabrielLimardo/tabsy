import { allocate } from './money';
import { DEFAULT_REQUIRED, type Cents, type Expense, type RequiredFields, type Transfer } from './types';

/** Cuánto le corresponde a cada participante de un gasto. */
export function shareOf(expense: Pick<Expense, 'amount' | 'splitMode' | 'split'>): Record<string, Cents> {
  const { amount, splitMode, split } = expense;
  switch (splitMode) {
    case 'equal': {
      const w: Record<string, number> = {};
      for (const [k, v] of Object.entries(split)) if (v > 0) w[k] = 1;
      return allocate(amount, w);
    }
    case 'shares':
    case 'days':
    case 'percent':
      return allocate(amount, split);
    case 'amounts': {
      const out: Record<string, Cents> = {};
      for (const [k, v] of Object.entries(split)) if (v) out[k] = v;
      return out;
    }
  }
}

/**
 * Saldo neto por miembro: positivo = le deben, negativo = debe.
 * - expense: los que pagan ponen dinero, los participantes consumen su parte.
 * - income: quien recibe se queda dinero del grupo, los participantes tienen derecho a su parte.
 * - transfer: quien paga salda deuda con el destinatario (que figura en split).
 */
export function computeBalances(expenses: Expense[], memberIds: string[], upTo?: string): Record<string, Cents> {
  const bal: Record<string, Cents> = Object.fromEntries(memberIds.map((id) => [id, 0]));
  for (const e of expenses) {
    if (e.deleted) continue;
    if (upTo && e.date > upTo) continue; // gasto programado a futuro: todavía no cuenta
    const sign = e.kind === 'income' ? -1 : 1;
    for (const [m, paid] of Object.entries(e.payers)) bal[m] = (bal[m] ?? 0) + sign * paid;
    for (const [m, owed] of Object.entries(shareOf(e))) bal[m] = (bal[m] ?? 0) - sign * owed;
  }
  return bal;
}

export interface GroupStats {
  total: Cents; // gasto total del grupo (sin transferencias ni ingresos)
  paidByMe: Cents; // lo que yo puse de mi bolsillo
  myShare: Cents; // lo que me tocaba pagar
}

export function computeStats(expenses: Expense[], me: string | undefined, upTo?: string): GroupStats {
  const s: GroupStats = { total: 0, paidByMe: 0, myShare: 0 };
  for (const e of expenses) {
    if (e.deleted || e.kind !== 'expense') continue;
    if (upTo && e.date > upTo) continue;
    s.total += e.amount;
    if (!me) continue;
    s.paidByMe += e.payers[me] ?? 0;
    s.myShare += shareOf(e)[me] ?? 0;
  }
  return s;
}

export interface FuturePoint {
  date: string;
  expenses: Expense[];
  /** Saldo de cada uno cuando lleguen los gastos de ese día (acumulado). */
  balances: Record<string, Cents>;
}

/** Gastos con fecha posterior a hoy y cómo van a quedar los saldos en cada una de esas fechas. */
export function futureProjection(expenses: Expense[], memberIds: string[], today: string): FuturePoint[] {
  const future = expenses.filter((e) => !e.deleted && e.date > today);
  const dates = [...new Set(future.map((e) => e.date))].sort();
  return dates.map((date) => ({
    date,
    expenses: future.filter((e) => e.date === date),
    balances: computeBalances(expenses, memberIds, date),
  }));
}

/**
 * Lista mínima de pagos para dejar todo a cero (algoritmo voraz: el que más debe
 * le paga al que más le deben). Con n personas genera como mucho n−1 pagos.
 */
export function settleUp(balances: Record<string, Cents>): Transfer[] {
  const debtors = Object.entries(balances).filter(([, v]) => v < 0).map(([id, v]) => ({ id, v: -v }));
  const creditors = Object.entries(balances).filter(([, v]) => v > 0).map(([id, v]) => ({ id, v }));
  const byAmount = (a: { id: string; v: number }, b: { id: string; v: number }) => b.v - a.v || a.id.localeCompare(b.id);
  const out: Transfer[] = [];
  while (debtors.length && creditors.length) {
    debtors.sort(byAmount);
    creditors.sort(byAmount);
    const d = debtors[0];
    const c = creditors[0];
    const amount = Math.min(d.v, c.v);
    out.push({ from: d.id, to: c.id, amount });
    d.v -= amount;
    c.v -= amount;
    if (!d.v) debtors.shift();
    if (!c.v) creditors.shift();
  }
  return out;
}

/** Errores de un gasto antes de guardarlo; lista vacía = válido. */
export function validateExpense(
  e: Pick<Expense, 'kind' | 'title' | 'amount' | 'payers' | 'splitMode' | 'split' | 'category' | 'note'>,
  required: RequiredFields = DEFAULT_REQUIRED,
): string[] {
  const errors: string[] = [];
  if (required.title && !e.title.trim()) errors.push('Poné un título.');
  if (required.category && !e.category) errors.push('Elegí una categoría.');
  if (required.note && !e.note?.trim()) errors.push('Agregá una nota.');
  if (!(e.amount > 0)) errors.push('El importe tiene que ser mayor que cero.');
  const paid = Object.values(e.payers).reduce((a, b) => a + b, 0);
  if (!Object.keys(e.payers).length) errors.push('Elegí quién pagó.');
  else if (paid !== e.amount) errors.push('Lo pagado por cada uno no suma el importe total.');
  const participants = Object.entries(e.split).filter(([, v]) => v > 0);
  if (!participants.length) errors.push('Elegí al menos un participante.');
  if (e.splitMode === 'amounts') {
    const sum = participants.reduce((a, [, v]) => a + v, 0);
    if (sum !== e.amount) errors.push('Los importes de cada participante no suman el total.');
  }
  if (e.splitMode === 'percent') {
    const sum = participants.reduce((a, [, v]) => a + v, 0);
    if (sum !== 10000) errors.push('Los porcentajes tienen que sumar 100 %.');
  }
  if (e.kind === 'transfer' && Object.keys(e.payers).some((p) => e.split[p] > 0)) {
    errors.push('Una transferencia no puede ir de una persona a sí misma.');
  }
  return errors;
}
