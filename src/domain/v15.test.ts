import { describe, expect, it } from 'vitest';
import { createExpense, createGroup } from '../data/ops';
import { balancesByPerson, unlinkedPeopleWithDebts } from './people';

const gabo = { uid: 'uid-gabo', name: 'Gabo' };

describe('con cada persona: quien no tiene cuenta', () => {
  it('cuenta a las personas sin cuenta con pagos pendientes, que la lista deja fuera', () => {
    const { group } = createGroup({ name: 'Casa', emoji: '🏠', currency: 'EUR', memberNames: ['Gabo', 'Ana', 'Luis'], meIndex: 0 }, gabo);
    const [g, a, l] = group.members.map((m) => m.id);
    const withAna = { ...group, links: { ...group.links, 'uid-ana': a } };
    const e = createExpense(withAna, { kind: 'expense', title: 'Súper', category: '🛒', amount: 3000, date: '2026-12-01', payers: { [g]: 3000 }, splitMode: 'equal', split: { [g]: 1, [a]: 1, [l]: 1 } }, gabo).expense!;
    const byGroup = { [group.id]: [e] };
    expect(balancesByPerson([withAna], byGroup, 'uid-gabo', '2026-12-10').map((p) => p.uid)).toEqual(['uid-ana']);
    expect(unlinkedPeopleWithDebts([withAna], byGroup, 'uid-gabo', '2026-12-10')).toBe(1);
  });
});

import { materializeRecurring, newRecurring } from '../data/ops';
import { addDays, addMonths, dueRuns, parseRepeatCode, repeatCode } from './recurring';

describe('gastos fijos semanales, cada N meses y anuales', () => {
  const { group } = createGroup({ name: 'Piso', emoji: '🏠', currency: 'EUR', memberNames: ['Gabo', 'Ana'], meIndex: 0 }, gabo);
  const [g, a] = group.members.map((m) => m.id);
  const tpl = { kind: 'expense' as const, title: 'Limpieza', category: '🧹', amount: 2000, payers: { [g]: 2000 }, splitMode: 'equal' as const, split: { [g]: 1, [a]: 1 } };

  it('suma meses y días cruzando el año', () => {
    expect(addMonths('2026-11', 3)).toBe('2027-02');
    expect(addMonths('2026-12', 12)).toBe('2027-12');
    expect(addDays('2026-12-28', 7)).toBe('2027-01-04');
  });

  it('semanal: una vez por semana desde la última cargada', () => {
    const r = newRecurring(tpl, '2026-12-01', gabo, 'week', 1);
    expect(r).toMatchObject({ every: 'week', lastDate: '2026-12-01' });
    expect('interval' in r).toBe(false);
    expect(dueRuns(r, '2026-12-16').map((x) => x.date)).toEqual(['2026-12-08', '2026-12-15']);
    const writes = materializeRecurring({ ...group, recurring: [r] }, new Set(), gabo, '2026-12-16', 1000);
    expect(writes.map((w) => w.expense!.id)).toEqual([`rec_${r.id}_20261208`, `rec_${r.id}_20261215`]);
    expect(writes[1].groupPatch.recurring?.[0]).toMatchObject({ lastDate: '2026-12-15', lastMonth: '2026-12' });
  });

  it('cada 3 meses y cada año', () => {
    const q = newRecurring(tpl, '2026-01-10', gabo, 'month', 3);
    expect(dueRuns(q, '2026-10-10').map((x) => x.date)).toEqual(['2026-04-10', '2026-07-10', '2026-10-10']);
    const y = newRecurring(tpl, '2025-03-05', gabo, 'year', 1);
    expect(dueRuns(y, '2026-12-10').map((x) => x.date)).toEqual(['2026-03-05']);
  });

  it('los gastos fijos de antes (sin frecuencia) siguen siendo mensuales', () => {
    const old = { id: 'x', day: 5, lastMonth: '2026-10', template: tpl, createdBy: gabo };
    expect(dueRuns(old, '2026-12-10').map((x) => x.key)).toEqual(['2026-11', '2026-12']);
    expect(repeatCode(old)).toBe('month:1');
    expect(parseRepeatCode('week:2')).toEqual({ every: 'week', interval: 2 });
  });
});
