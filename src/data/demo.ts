import type { Actor } from '../domain/types';
import { createExpense, createGroup, type ExpenseDraft } from './ops';
import type { RestoredGroup } from './backup';

/** Textos del ejemplo, ya traducidos por quien llama (así este módulo no depende del idioma). */
export interface DemoTexts {
  group: string;
  friends: [string, string];
  expenses: [string, string, string, string];
}

/** Fecha de hace `n` días (YYYY-MM-DD). */
function daysAgo(today: string, n: number): string {
  const d = new Date(`${today}T12:00:00`);
  d.setDate(d.getDate() - n);
  return d.toISOString().slice(0, 10);
}

/**
 * Grupo de ejemplo para quien recién instala: un viaje con dos amigos y cuatro gastos,
 * para ver saldos, estadísticas y "quién le paga a quién" sin cargar nada. Se borra o archiva como cualquiera.
 */
export function demoGroup(actor: Actor, txt: DemoTexts, currency: string, today: string, now = Date.now()): RestoredGroup {
  const { group, event } = createGroup({ name: txt.group, emoji: '🏖️', currency, memberNames: [actor.name, ...txt.friends], meIndex: 0 }, actor, now);
  const g = { ...group, color: '#4cc9f0' };
  const [me, a, b] = g.members.map((m) => m.id);
  const all = { [me]: 1, [a]: 1, [b]: 1 };
  const drafts: ExpenseDraft[] = [
    { kind: 'expense', title: txt.expenses[0], category: '🏨', amount: 36000, date: daysAgo(today, 6), payers: { [me]: 36000 }, splitMode: 'equal', split: all },
    { kind: 'expense', title: txt.expenses[1], category: '🛒', amount: 5420, date: daysAgo(today, 5), payers: { [a]: 5420 }, splitMode: 'equal', split: all },
    { kind: 'expense', title: txt.expenses[2], category: '🍽️', amount: 9300, date: daysAgo(today, 4), payers: { [b]: 9300 }, splitMode: 'equal', split: all },
    { kind: 'expense', title: txt.expenses[3], category: '⛽', amount: 6000, date: daysAgo(today, 3), payers: { [a]: 6000 }, splitMode: 'equal', split: { [me]: 1, [a]: 1 } },
  ];
  const writes = drafts.map((d, i) => createExpense(g, d, actor, now + i + 1));
  return { group: g, event, writes };
}
