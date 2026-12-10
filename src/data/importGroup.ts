import type { ImportResult } from '../domain/importCsv';
import type { Actor, ActivityEvent, Group } from '../domain/types';
import { createExpense, createGroup, type Write } from './ops';

/**
 * Arma un grupo nuevo con los gastos importados (de Splitwise): las personas del archivo pasan a ser
 * los participantes y quien importa elige cuál es. Se guarda igual que una copia restaurada.
 */
export function importedGroupPlan(
  result: ImportResult,
  opts: { name: string; emoji: string; me: string },
  actor: Actor,
  now = Date.now(),
): { group: Group; event: ActivityEvent; writes: Write[] } {
  const meIndex = Math.max(0, result.people.indexOf(opts.me));
  const { group, event } = createGroup({ name: opts.name, emoji: opts.emoji, currency: result.currency, memberNames: result.people, meIndex }, actor, now);
  const idOf = new Map(group.members.map((m) => [m.name, m.id]));
  const byName = (r: Record<string, number>) => Object.fromEntries(Object.entries(r).map(([n, v]) => [idOf.get(n.trim()) ?? '', v]).filter(([id]) => id));
  const writes = [...result.expenses]
    .sort((a, b) => a.date.localeCompare(b.date))
    .map((e, i) => createExpense(group, { kind: e.kind, title: e.title, category: e.category, amount: e.amount, date: e.date, payers: byName(e.payers), splitMode: 'amounts', split: byName(e.split) }, actor, now + i + 1));
  return { group, event, writes };
}
