import { parseAmount } from './money';
import type { Expense, Group } from './types';

const norm = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();

export interface SearchHit {
  group: Group;
  expense: Expense;
}

/**
 * Busca gastos en todos los grupos: por título, nota, productos del ticket y nombre de quien pagó,
 * sin importar tildes ni mayúsculas. Un número ("12,50") también encuentra los gastos de ese importe.
 * Los más recientes primero, con un tope para no dibujar miles de filas.
 */
export function searchExpenses(groups: Group[], byGroup: Record<string, Expense[]>, query: string, limit = 100): SearchHit[] {
  const q = norm(query);
  if (q.length < 2) return [];
  const cents = /^\d+([.,]\d{1,2})?$/.test(q) ? parseAmount(q) : null;
  const hits: SearchHit[] = [];
  for (const group of groups) {
    const nameOf = new Map(group.members.map((m) => [m.id, norm(m.name)]));
    for (const e of byGroup[group.id] ?? []) {
      if (e.deleted) continue;
      const text = [e.title, e.note ?? '', ...(e.items ?? []).map((i) => i.name), ...Object.keys(e.payers).map((p) => nameOf.get(p) ?? '')].map(norm).join(' · ');
      const byAmount = cents != null && cents > 0 && (e.amount === cents || e.originalAmount === cents);
      if (byAmount || text.includes(q)) hits.push({ group, expense: e });
    }
  }
  return hits.sort((a, b) => b.expense.date.localeCompare(a.expense.date) || b.expense.createdAt - a.expense.createdAt).slice(0, limit);
}
