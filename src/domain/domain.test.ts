import { describe, expect, it } from 'vitest';
import { computeBalances, computeStats, futureProjection, settleUp, shareOf, validateExpense } from './balances';
import { categoryName, guessCategory } from './categories';
import { periodRange, spendingStats } from './stats';
import { diffExpense } from './diff';
import { allocate, fillRemainder, formatMoney, parseAmount } from './money';
import { suggestTitles } from './text';
import type { Expense, Member } from './types';

const actor = { uid: 'u1', name: 'Gabo' };
let seq = 0;
function exp(p: Partial<Expense>): Expense {
  return {
    id: `e${++seq}`,
    groupId: 'g',
    kind: 'expense',
    title: 'x',
    category: '🧾',
    amount: 0,
    date: '2026-12-01',
    payers: {},
    splitMode: 'equal',
    split: {},
    createdBy: actor,
    createdAt: seq,
    updatedBy: actor,
    updatedAt: seq,
    ...p,
  };
}

describe('parseAmount', () => {
  it.each([
    ['12', 1200],
    ['12,5', 1250],
    ['12.50', 1250],
    ['1.234,56', 123456],
    ['1,234.56', 123456],
    [' 7 € ', 700],
    ['0,05', 5],
  ])('%s → %i', (input, cents) => expect(parseAmount(input)).toBe(cents));

  it.each(['', 'abc', '1,234', '12.345.6', '1.2.3'])('rechaza %j', (input) => {
    // "1,234" es ambiguo y lo tomamos como 1,23 → no, tres decimales: inválido.
    expect(parseAmount(input)).toBeNull();
  });
});

describe('allocate', () => {
  it('no pierde céntimos al dividir 10 € entre 3', () => {
    const r = allocate(1000, { a: 1, b: 1, c: 1 });
    expect(Object.values(r).reduce((x, y) => x + y)).toBe(1000);
    expect(Object.values(r).sort()).toEqual([333, 333, 334]);
  });
  it('respeta partes desiguales', () => {
    expect(allocate(900, { a: 2, b: 1 })).toEqual({ a: 600, b: 300 });
  });
  it('ignora pesos 0', () => {
    expect(allocate(500, { a: 1, b: 0 })).toEqual({ a: 500 });
  });
});

describe('shareOf', () => {
  it('porcentaje en basis points', () => {
    expect(shareOf({ amount: 10000, splitMode: 'percent', split: { a: 7000, b: 3000 } })).toEqual({ a: 7000, b: 3000 });
  });
  it('importes exactos', () => {
    expect(shareOf({ amount: 1000, splitMode: 'amounts', split: { a: 250, b: 750 } })).toEqual({ a: 250, b: 750 });
  });
});

describe('computeBalances', () => {
  const members = ['g', 'i'];

  it('caso IMMAN HOUSE: pago yo todo y se reparte con Imman', () => {
    // House 30 + Spotify 3 (x2 meses) + regalo 15, todos pagados por g y cargados enteros a i,
    // más una transferencia de 3 € de i a g.
    const es = [
      exp({ amount: 3000, payers: { g: 3000 }, splitMode: 'amounts', split: { i: 3000 } }),
      exp({ amount: 300, payers: { g: 300 }, splitMode: 'amounts', split: { i: 300 } }),
      exp({ amount: 3000, payers: { g: 3000 }, splitMode: 'amounts', split: { i: 3000 } }),
      exp({ amount: 300, payers: { g: 300 }, splitMode: 'amounts', split: { i: 300 } }),
      exp({ amount: 1500, payers: { g: 1500 }, splitMode: 'amounts', split: { i: 1500 } }),
      exp({ kind: 'transfer', amount: 300, payers: { i: 300 }, splitMode: 'amounts', split: { g: 300 } }),
    ];
    expect(computeBalances(es, members)).toEqual({ g: 7800, i: -7800 });
  });

  it('los saldos siempre suman cero', () => {
    const es = [
      exp({ amount: 1001, payers: { a: 1001 }, split: { a: 1, b: 1, c: 1 } }),
      exp({ amount: 2500, payers: { b: 2000, c: 500 }, splitMode: 'shares', split: { a: 1, b: 2, c: 3 } }),
      exp({ kind: 'income', amount: 600, payers: { c: 600 }, split: { a: 1, b: 1, c: 1 } }),
    ];
    const bal = computeBalances(es, ['a', 'b', 'c']);
    expect(Object.values(bal).reduce((x, y) => x + y)).toBe(0);
  });

  it('un ingreso que cobra uno lo deja debiendo a los demás', () => {
    const bal = computeBalances([exp({ kind: 'income', amount: 900, payers: { a: 900 }, split: { a: 1, b: 1, c: 1 } })], ['a', 'b', 'c']);
    expect(bal).toEqual({ a: -600, b: 300, c: 300 });
  });

  it('ignora gastos borrados', () => {
    const bal = computeBalances([exp({ amount: 900, payers: { a: 900 }, split: { b: 1 }, deleted: true })], ['a', 'b']);
    expect(bal).toEqual({ a: 0, b: 0 });
  });
});

describe('computeStats', () => {
  it('distingue lo que pagué de lo que me tocaba (el "My expenses €0" de Tricount)', () => {
    const es = [exp({ amount: 3000, payers: { g: 3000 }, splitMode: 'amounts', split: { i: 3000 } })];
    expect(computeStats(es, 'g')).toEqual({ total: 3000, paidByMe: 3000, myShare: 0 });
  });
  it('no cuenta transferencias en el total', () => {
    const es = [exp({ kind: 'transfer', amount: 500, payers: { a: 500 }, splitMode: 'amounts', split: { b: 500 } })];
    expect(computeStats(es, 'a').total).toBe(0);
  });
});

describe('settleUp', () => {
  it('deja todo en cero con como mucho n−1 pagos', () => {
    const bal = { a: 5000, b: -2000, c: -2000, d: -1000 };
    const t = settleUp(bal);
    expect(t.length).toBeLessThanOrEqual(3);
    const after = { ...bal };
    for (const x of t) {
      after[x.from as keyof typeof after] += x.amount;
      after[x.to as keyof typeof after] -= x.amount;
    }
    expect(Object.values(after).every((v) => v === 0)).toBe(true);
  });
  it('cadena A→B→C se simplifica a A→C', () => {
    expect(settleUp({ a: -1000, b: 0, c: 1000 })).toEqual([{ from: 'a', to: 'c', amount: 1000 }]);
  });
  it('sin deudas, sin pagos', () => {
    expect(settleUp({ a: 0, b: 0 })).toEqual([]);
  });
});

describe('validateExpense', () => {
  const base = { kind: 'expense' as const, title: 'Cena', amount: 1000, payers: { a: 1000 }, splitMode: 'equal' as const, split: { a: 1, b: 1 }, category: '🧾' };
  it('acepta un gasto válido', () => expect(validateExpense(base)).toEqual([]));
  it('detecta pagos que no suman', () => expect(validateExpense({ ...base, payers: { a: 900 } })).toHaveLength(1));
  it('detecta porcentajes que no suman 100', () =>
    expect(validateExpense({ ...base, splitMode: 'percent', split: { a: 5000, b: 4000 } })).toHaveLength(1));
  it('detecta transferencia a uno mismo', () =>
    expect(validateExpense({ ...base, kind: 'transfer', splitMode: 'amounts', split: { a: 1000 } })).toHaveLength(1));
});

describe('diffExpense', () => {
  const members: Member[] = [
    { id: 'g', name: 'Gabo' },
    { id: 'i', name: 'Imman' },
  ];
  it('describe solo los campos que cambiaron', () => {
    const a = exp({ title: 'Trasnfer', amount: 3000, payers: { g: 3000 }, split: { g: 1, i: 1 } });
    const b = { ...a, title: 'Transfer', amount: 3500, payers: { g: 3500 } };
    const ch = diffExpense(a, b, members, 'EUR');
    expect(ch.map((c) => c.field)).toEqual(['title', 'amount', 'payers', 'split']);
    expect(ch[1].before).toBe(formatMoney(3000));
    expect(ch[1].after).toBe(formatMoney(3500));
  });
});

describe('suggestTitles', () => {
  it('propone títulos anteriores, los más usados primero', () => {
    const es = [exp({ title: 'Spotify', category: '🎵' }), exp({ title: 'Spotify' }), exp({ title: 'Super' }), exp({ title: 'Casa' })];
    expect(suggestTitles(es, 'sp').map((s) => s.title)).toEqual(['Spotify']);
    expect(suggestTitles(es, 's').map((s) => s.title)).toEqual(['Spotify', 'Super', 'Casa']);
  });
});

describe('guessCategory', () => {
  it.each([
    ['Súper', '🛒'],
    ['Mercadona', '🛒'],
    ['Cena en lo de Pepe', '🍽️'],
    ['Uber Eats', '🍽️'],
    ['Uber al aeropuerto', '🚕'],
    ['Cervezas', '🍻'],
    ['Alquiler diciembre', '🏠'],
    ['Factura de la luz', '💡'],
    ['Nafta', '⛽'],
    ['Netflix', '🎵'],
    ['Spesa Esselunga', '🛒'],
  ])('%s → %s', (title, emoji) => expect(guessCategory(title)).toBe(emoji));

  it('sin pista devuelve null', () => expect(guessCategory('Xyz cosa rara')).toBeNull());

  it('aprende de lo que el grupo ya usó para ese título', () => {
    const prev = [exp({ title: 'Lo de Juan', category: '🎁' })];
    expect(guessCategory('lo de juan', prev)).toBe('🎁');
  });

  it('nombres de categoría (las desconocidas son "Otros")', () => {
    expect(categoryName('🛒')).toBe('Súper');
    expect(categoryName('🦄')).toBe('Otros');
  });
});

describe('fillRemainder (autocompletar por importes)', () => {
  it('con 2 personas, el segundo recibe el resto', () => {
    expect(fillRemainder(1000, { a: 300 }, ['b'])).toEqual({ b: 700 });
  });
  it('con 3, el resto se reparte igual entre los otros 2', () => {
    expect(fillRemainder(1000, { a: 400 }, ['b', 'c'])).toEqual({ b: 300, c: 300 });
  });
  it('no pierde céntimos', () => {
    const r = fillRemainder(1000, { a: 1 }, ['b', 'c']);
    expect(r.b + r.c).toBe(999);
  });
  it('si ya se pasó del total, los demás quedan en 0', () => {
    expect(fillRemainder(1000, { a: 1200 }, ['b'])).toEqual({ b: 0 });
  });
});

describe('gastos a futuro', () => {
  const ids = ['g', 'i'];
  const today = '2026-12-07';
  const list = [
    exp({ amount: 2000, date: '2026-12-01', payers: { g: 2000 }, split: { g: 1, i: 1 } }),
    exp({ amount: 6000, date: '2026-12-15', payers: { g: 6000 }, split: { g: 1, i: 1 } }),
    exp({ amount: 1000, date: '2027-01-01', payers: { i: 1000 }, split: { g: 1, i: 1 } }),
  ];
  it('el saldo de hoy no cuenta los gastos con fecha futura', () => {
    expect(computeBalances(list, ids, today)).toEqual({ g: 1000, i: -1000 });
    expect(computeBalances(list, ids)).toEqual({ g: 3500, i: -3500 });
  });
  it('las estadísticas del grupo tampoco', () => {
    expect(computeStats(list, 'g', today).total).toBe(2000);
  });
  it('proyecta el saldo en cada fecha futura', () => {
    const f = futureProjection(list, ids, today);
    expect(f.map((p) => p.date)).toEqual(['2026-12-15', '2027-01-01']);
    expect(f[0].balances).toEqual({ g: 4000, i: -4000 });
    expect(f[1].balances).toEqual({ g: 3500, i: -3500 });
  });
});

describe('campos obligatorios', () => {
  const base = { kind: 'expense' as const, title: '', amount: 1000, payers: { a: 1000 }, splitMode: 'equal' as const, split: { a: 1 }, category: '' };
  it('por defecto el título es obligatorio y la categoría no', () => {
    expect(validateExpense(base)).toEqual(['Poné un título.']);
  });
  it('se puede pedir categoría y nota, y no pedir título', () => {
    expect(validateExpense(base, { title: false, category: true, note: true })).toEqual(['Elegí una categoría.', 'Agregá una nota.']);
    expect(validateExpense({ ...base, category: '🛒', note: 'x' }, { title: false, category: true, note: true })).toEqual([]);
  });
});

describe('estadísticas', () => {
  const list = [
    exp({ title: 'Súper', category: '🛒', amount: 3000, date: '2026-12-02', payers: { g: 3000 }, split: { g: 1, i: 1 } }),
    exp({ title: 'super', category: '🛒', amount: 1000, date: '2026-12-05', payers: { i: 1000 }, split: { g: 1, i: 1 } }),
    exp({ title: 'Cena', category: '🍽️', amount: 2000, date: '2026-11-20', payers: { g: 2000 }, split: { g: 1 } }),
    exp({ title: 'Futuro', category: '🏠', amount: 9000, date: '2026-12-20', payers: { g: 9000 }, split: { g: 1, i: 1 } }),
    exp({ kind: 'transfer', title: 'Pago', amount: 500, date: '2026-12-03', payers: { i: 500 }, splitMode: 'amounts', split: { g: 500 } }),
  ];
  const today = '2026-12-07';
  it('rango de períodos', () => {
    expect(periodRange('month', today)).toEqual({ from: '2026-12-01', to: today });
    expect(periodRange('lastMonth', '2026-01-10')).toEqual({ from: '2025-12-01', to: '2025-12-31' });
  });
  it('este mes, todo el grupo: por categoría, títulos agrupados, quién pagó', () => {
    const s = spendingStats(list, periodRange('month', today));
    expect(s.total).toBe(4000);
    expect(s.byCategory).toEqual([{ emoji: '🛒', amount: 4000, count: 2 }]);
    expect(s.top[0]).toMatchObject({ amount: 4000, count: 2 });
    expect(s.byPayer).toEqual([
      { id: 'g', amount: 3000 },
      { id: 'i', amount: 1000 },
    ]);
  });
  it('los gastos viejos en "Otros" se clasifican por el título', () => {
    const s = spendingStats([exp({ title: 'Super', category: '🧾', amount: 2500, date: '2026-12-07', payers: { g: 2500 }, split: { g: 1 } })], { to: today });
    expect(s.byCategory).toEqual([{ emoji: '🛒', amount: 2500, count: 1 }]);
    expect(s.top[0].category).toBe('🛒');
  });
  it('solo mi parte y por mes', () => {
    const s = spendingStats(list, { to: today, me: 'i' });
    expect(s.total).toBe(2000);
    const s2 = spendingStats(list, { to: today });
    expect(s2.byMonth.slice(-2)).toEqual([
      { month: '2026-11', amount: 2000 },
      { month: '2026-12', amount: 4000 },
    ]);
  });
});
