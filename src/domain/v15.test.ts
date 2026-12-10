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
