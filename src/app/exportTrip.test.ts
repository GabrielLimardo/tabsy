import { describe, expect, it } from 'vitest';
import { createExpense, createGroup } from '../data/ops';
import { buildTripPdf } from './exportTrip';

describe('resumen en PDF', () => {
  it('arma un PDF con totales, saldos y gastos (sin emojis que la fuente no tiene)', async () => {
    const actor = { uid: 'u1', name: 'Gabo' };
    const { group } = createGroup({ name: 'Viaje a Roma 🇮🇹', emoji: '✈️', currency: 'EUR', memberNames: ['Gabo', 'María'], meIndex: 0 }, actor);
    const [a, b] = group.members.map((m) => m.id);
    const expenses = Array.from({ length: 60 }, (_, i) =>
      createExpense(group, { kind: 'expense', title: `Cena ${i} 🍝`, category: '🍽️', amount: 2550 + i, date: '2026-11-0' + ((i % 9) + 1), payers: { [i % 3 ? a : b]: 2550 + i }, splitMode: 'equal', split: { [a]: 1, [b]: 1 } }, actor).expense!,
    );
    const doc = await buildTripPdf(group, expenses, '2026-12-07');
    expect(doc.getNumberOfPages()).toBeGreaterThan(1); // 60 gastos: pasa de página
    const raw = doc.output();
    expect(raw.startsWith('%PDF-')).toBe(true);
    expect(raw).toContain('Viaje a Roma');
    expect(raw).toContain('Cena 59');
    // Saldo negativo con su signo (la fuente no tiene el "−" tipográfico).
    expect(raw).toMatch(/\/\s+-\d/);
  });
});
