import { describe, expect, it } from 'vitest';
import { createExpense, createGroup, type ExpenseDraft } from '../data/ops';
import { computeBalances, shareOf, validateExpense } from './balances';
import { diffExpense } from './diff';
import { monthReport } from './report';

const gabo = { uid: 'uid-gabo', name: 'Gabo' };

describe('reparto por días', () => {
  it('cada uno paga según los días que estuvo', () => {
    const e = { amount: 70000, splitMode: 'days' as const, split: { a: 7, b: 7, c: 3, d: 0 } };
    // 700 € en 17 días-persona: 7/17, 7/17 y 3/17 (el céntimo que sobra va a uno solo).
    expect(shareOf(e)).toEqual({ a: 28824, b: 28823, c: 12353 });
    expect(Object.values(shareOf(e)).reduce((x, y) => x + y, 0)).toBe(70000);
  });

  it('se valida, cuenta en los saldos y aparece en el historial', () => {
    const { group } = createGroup({ name: 'Casa rural', emoji: '🏡', currency: 'EUR', memberNames: ['Gabo', 'Ana'], meIndex: 0 }, gabo);
    const [a, b] = group.members.map((m) => m.id);
    const d: ExpenseDraft = { kind: 'expense', title: 'Alquiler', category: '🏨', amount: 1000, date: '2026-08-01', payers: { [a]: 1000 }, splitMode: 'days', split: { [a]: 4, [b]: 1 } };
    expect(validateExpense(d)).toEqual([]);
    const e = createExpense(group, d, gabo).expense!;
    expect(computeBalances([e], [a, b])).toEqual({ [a]: 200, [b]: -200 });
    const changes = diffExpense({ ...e, splitMode: 'equal', split: { [a]: 1, [b]: 1 } }, e, group.members, 'EUR');
    expect(changes.find((c) => c.field === 'splitMode')).toMatchObject({ before: 'a partes iguales', after: 'por días' });
  });
});

describe('reporte mensual', () => {
  const { group } = createGroup({ name: 'Mis gastos', emoji: '💰', currency: 'EUR', memberNames: ['Gabo'], meIndex: 0 }, gabo);
  const me = group.members[0].id;
  const mk = (category: string, amount: number, date: string, title = 'x') =>
    createExpense(group, { kind: 'expense', title, category, amount, date, payers: { [me]: amount }, splitMode: 'equal', split: { [me]: 1 } }, gabo).expense!;

  it('compara con el mes pasado hasta el mismo día y marca dónde cambió más', () => {
    const es = [
      mk('🍽️', 5000, '2026-11-03'),
      mk('🍽️', 6000, '2026-11-25'), // después del día 7 del mes pasado: no cuenta
      mk('🛒', 10000, '2026-11-05'),
      mk('🍽️', 9000, '2026-12-02'),
      mk('🛒', 9000, '2026-12-06'),
      mk('🎵', 1000, '2026-12-07'),
      mk('🛒', 99999, '2026-12-20'), // a futuro: no cuenta
    ];
    const r = monthReport(es, '2026-12-07');
    expect(r).toMatchObject({ month: '2026-12', now: 19000, before: 15000, pct: 27 });
    expect(r.changes.map((c) => [c.emoji, c.pct])).toEqual([
      ['🍽️', 80],
      ['🛒', -10],
      ['🎵', null],
    ]);
  });

  it('en marzo compara con febrero aunque sea más corto', () => {
    const r = monthReport([mk('🛒', 1000, '2026-02-28'), mk('🛒', 2000, '2026-03-31')], '2026-03-31');
    expect([r.before, r.now, r.pct]).toEqual([1000, 2000, 100]);
  });

  it('enero compara con diciembre del año anterior; sin datos no hay porcentaje', () => {
    expect(monthReport([mk('🛒', 1000, '2025-12-10')], '2026-01-15').before).toBe(1000);
    expect(monthReport([], '2026-01-15').pct).toBeNull();
  });
});
