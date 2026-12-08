import { describe, expect, it } from 'vitest';
import { createExpense, createGroup, editGroup, materializeRecurring, newRecurring, type ExpenseDraft } from '../data/ops';
import { computeBalances } from './balances';
import { dueMonths, nextMonth, recurringDate, recurringExpenseId } from './recurring';
import { allSettled, tripSummary } from './summary';

const gabo = { uid: 'uid-gabo', name: 'Gabo' };

function setup() {
  const { group } = createGroup({ name: 'Casa', emoji: '🏠', currency: 'EUR', memberNames: ['Gabo', 'Imman', 'Maria'], meIndex: 0 }, gabo, 1000);
  const [a, b, c] = group.members.map((m) => m.id);
  const rent: ExpenseDraft = { kind: 'expense', title: 'Alquiler', category: '🏠', amount: 90000, date: '2026-10-05', payers: { [a]: 90000 }, splitMode: 'equal', split: { [a]: 1, [b]: 1, [c]: 1 } };
  return { group, a, b, c, rent };
}

describe('gastos fijos', () => {
  it('calcula los meses que faltan cargar', () => {
    expect(nextMonth('2026-12')).toBe('2027-01');
    expect(recurringDate('2026-02', 31)).toBe('2026-02-28');
    expect(dueMonths({ day: 5, lastMonth: '2026-10' }, '2026-12-04')).toEqual(['2026-11']);
    expect(dueMonths({ day: 5, lastMonth: '2026-10' }, '2026-12-05')).toEqual(['2026-11', '2026-12']);
    expect(dueMonths({ day: 5, lastMonth: '2026-12' }, '2026-12-31')).toEqual([]);
    expect(dueMonths({ day: 1, lastMonth: '2020-01' }, '2026-12-31')).toHaveLength(24);
  });

  it('carga cada mes una sola vez y anota hasta dónde llegó', () => {
    const { group, rent } = setup();
    const r = newRecurring(rent, rent.date, gabo);
    expect(r).toMatchObject({ day: 5, lastMonth: '2026-10' });
    const g = { ...group, recurring: [r] };

    const writes = materializeRecurring(g, new Set(), gabo, '2026-12-07', 5000);
    expect(writes.map((w) => w.expense!.date)).toEqual(['2026-11-05', '2026-12-05']);
    expect(writes[0].expense!.id).toBe(recurringExpenseId(r.id, '2026-11'));
    expect(writes[0].event.expenseId).toBe(writes[0].expense!.id);
    expect(writes[1].groupPatch.recurring?.[0].lastMonth).toBe('2026-12');

    // Otro teléfono ya cargó noviembre: no se duplica.
    const again = materializeRecurring(g, new Set([recurringExpenseId(r.id, '2026-11')]), gabo, '2026-12-07', 5000);
    expect(again.map((w) => w.expense!.date)).toEqual(['2026-12-05']);
    // Al día: nada que hacer.
    expect(materializeRecurring({ ...g, recurring: [{ ...r, lastMonth: '2026-12' }] }, new Set(), gabo, '2026-12-07')).toEqual([]);
  });

  it('quitar un gasto fijo queda en la actividad', () => {
    const { group, rent } = setup();
    const g = { ...group, recurring: [newRecurring(rent, rent.date, gabo)] };
    const res = editGroup(g, { name: g.name, emoji: g.emoji, members: g.members, recurring: [] }, gabo);
    expect(res?.event.changes?.[0]).toMatchObject({ label: 'Gastos fijos', before: 'Alquiler', after: '' });
  });

  it('color y avatares se registran como cambio del grupo', () => {
    const { group } = setup();
    expect(editGroup(group, { name: group.name, emoji: group.emoji, members: group.members, color: '#35d39a' }, gabo)?.event.changes?.[0].label).toBe('Color');
    const members = group.members.map((m, i) => (i === 0 ? { ...m, emoji: '🦊' } : m));
    expect(editGroup(group, { name: group.name, emoji: group.emoji, members }, gabo)?.event.changes?.[0].label).toBe('Avatares y alias');
    expect(editGroup(group, { name: group.name, emoji: group.emoji, members: group.members, color: '' }, gabo)).toBeNull();
  });
});

describe('resumen del viaje', () => {
  it('suma lo que puso y lo que le tocaba a cada uno, y cómo quedar a mano', () => {
    const { group, a, b, c, rent } = setup();
    const e1 = createExpense(group, rent, gabo, 2000).expense!;
    const e2 = createExpense(group, { ...rent, title: 'Cena', category: '🍽️', amount: 3000, date: '2026-10-06', payers: { [b]: 3000 } }, gabo, 3000).expense!;
    const future = createExpense(group, { ...rent, title: 'Luz', date: '2027-01-01' }, gabo, 4000).expense!;
    const s = tripSummary(group, [e2, e1, future], '2026-12-07');
    expect(s.total).toBe(93000);
    expect(s.count).toBe(2);
    expect([s.from, s.to]).toEqual(['2026-10-05', '2026-10-06']);
    expect(s.people.find((p) => p.id === a)).toMatchObject({ paid: 90000, share: 31000, balance: 59000 });
    expect(s.people.find((p) => p.id === c)).toMatchObject({ paid: 0, share: 31000, balance: -31000 });
    expect(s.byCategory[0]).toEqual({ emoji: '🏠', amount: 90000 });
    expect(s.transfers.reduce((t, x) => t + x.amount, 0)).toBe(59000);
    expect(s.expenses.map((e) => e.title)).toEqual(['Alquiler', 'Cena']);
  });

  it('detecta cuando quedaron todos a mano', () => {
    const { group, a, b, rent } = setup();
    const e = createExpense(group, { ...rent, amount: 1000, payers: { [a]: 1000 }, split: { [a]: 1, [b]: 1 } }, gabo).expense!;
    const pay = createExpense(group, { kind: 'transfer', title: 'Pago', category: '⇄', amount: 500, date: rent.date, payers: { [b]: 500 }, splitMode: 'amounts', split: { [a]: 500 } }, gabo).expense!;
    const ids = group.members.map((m) => m.id);
    expect(allSettled(computeBalances([e], ids))).toBe(false);
    expect(allSettled(computeBalances([e, pay], ids))).toBe(true);
  });
});
