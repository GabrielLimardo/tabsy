import type { Cents, Expense } from './types';

export interface CategoryBudgetStatus {
  emoji: string;
  budget: Cents;
  spent: Cents;
  /** Porcentaje gastado (puede pasar de 100). */
  pct: number;
}

/** Lo gastado en cada categoría con presupuesto, en un mes (YYYY-MM), hasta `today`. Solo gastos (no transferencias ni ingresos). */
export function categoryBudgetStatus(expenses: Expense[], budgets: Record<string, Cents> | undefined, month: string, today: string): CategoryBudgetStatus[] {
  const entries = Object.entries(budgets ?? {}).filter(([, b]) => b > 0);
  if (!entries.length) return [];
  const spent = new Map<string, Cents>();
  for (const e of expenses) {
    if (e.deleted || e.kind !== 'expense' || e.date.slice(0, 7) !== month || e.date > today) continue;
    spent.set(e.category, (spent.get(e.category) ?? 0) + e.amount);
  }
  return entries
    .map(([emoji, budget]) => {
      const s = spent.get(emoji) ?? 0;
      return { emoji, budget, spent: s, pct: Math.round((s / budget) * 100) };
    })
    .sort((a, b) => b.pct - a.pct);
}

/**
 * Aviso al cargar un gasto: si con él esa categoría pasa del 80 % o del 100 % de su presupuesto del mes.
 * null si no cruza ningún umbral (o la categoría no tiene presupuesto).
 */
export function budgetCrossing(before: Expense[], added: Pick<Expense, 'kind' | 'category' | 'amount' | 'date'>, budgets: Record<string, Cents> | undefined, today: string): { level: 'warn' | 'over'; status: CategoryBudgetStatus } | null {
  const budget = budgets?.[added.category];
  if (!budget || added.kind !== 'expense' || added.date > today) return null;
  const month = added.date.slice(0, 7);
  const prev = categoryBudgetStatus(before, { [added.category]: budget }, month, today)[0];
  const spent = prev.spent + added.amount;
  const status = { emoji: added.category, budget, spent, pct: Math.round((spent / budget) * 100) };
  if (prev.spent <= budget && spent > budget) return { level: 'over', status };
  if (prev.spent < budget * 0.8 && spent >= budget * 0.8 && spent <= budget) return { level: 'warn', status };
  return null;
}
