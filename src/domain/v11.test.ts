import { describe, expect, it } from 'vitest';
import { canUndo, createExpense, createGroup, editGroup, setExpenseDeleted, undoEvent, updateExpense, type ExpenseDraft } from '../data/ops';
import { categoryName, firstGrapheme, lastGrapheme } from './categories';
import { convert, parseRate } from './currency';
import { parseSum } from './money';
import { splitByItems } from './receipt';
import { monthsAgo } from './text';

const gabo = { uid: 'uid-gabo', name: 'Gabo' };
const imman = { uid: 'uid-imman', name: 'Imman' };

function setup() {
  const { group } = createGroup({ name: 'Casa', emoji: '🏠', currency: 'EUR', memberNames: ['Gabo', 'Imman'], meIndex: 0 }, gabo, 1000);
  const [a, b] = group.members.map((m) => m.id);
  const d: ExpenseDraft = { kind: 'expense', title: 'Súper', category: '🛒', amount: 3000, date: '2026-12-01', payers: { [a]: 3000 }, splitMode: 'equal', split: { [a]: 1, [b]: 1 } };
  return { group: { ...group, memberUids: [gabo.uid, imman.uid] }, a, b, d };
}

describe('suma en el importe', () => {
  it('suma las partes de un ticket', () => {
    expect(parseSum('12,50 + 3,20 + 8')).toEqual({ total: 2370, parts: [1250, 320, 800] });
    expect(parseSum('20 - 2,5')?.total).toBe(1750);
    expect(parseSum('15')?.total).toBe(1500);
    expect(parseSum('12 + abc')).toBeNull();
    expect(parseSum('')).toBeNull();
  });
});

describe('otra moneda', () => {
  it('entiende el tipo de cambio y convierte al céntimo', () => {
    expect(parseRate('1,08')).toBe(1.08);
    expect(parseRate('1.234,5')).toBe(1234.5);
    expect(parseRate('0')).toBeNull();
    expect(convert(4200, 0.92)).toBe(3864);
    // 10 000 ARS a 0,00095 EUR
    expect(convert(1_000_000, 0.00095)).toBe(950);
  });
});

describe('reparto por productos', () => {
  it('cada producto entre quienes lo marcaron; sin marcar, entre todos', () => {
    const r = splitByItems(
      [
        { name: 'Pizza', amount: 1200, who: [] },
        { name: 'Cerveza', amount: 500, who: ['a'] },
        { name: 'Vino', amount: 901, who: ['b', 'c'] },
      ],
      ['a', 'b', 'c'],
    );
    expect(r.a + r.b + r.c).toBe(2601);
    expect(r.a).toBe(400 + 500);
  });
  it('con otro total (moneda convertida) reparte en proporción sin perder céntimos', () => {
    const r = splitByItems([{ name: 'x', amount: 1000, who: ['a'] }, { name: 'y', amount: 3000, who: ['b'] }], ['a', 'b'], 3701);
    expect(r.a + r.b).toBe(3701);
    expect(r.b).toBeGreaterThan(r.a * 2.9);
  });
});

describe('deshacer desde Actividad', () => {
  it('borrado → restaurar; agregado → borrar', () => {
    const { group, d } = setup();
    const c = createExpense(group, d, gabo, 2000);
    expect(undoEvent(group, c.event, c.expense, imman, 3000)?.expense?.deleted).toBe(true);
    const del = setExpenseDeleted(group, c.expense!, true, gabo, 3000);
    expect(undoEvent(group, del.event, del.expense, imman, 4000)?.expense?.deleted).toBe(false);
    // Ya restaurado: el borrado no se puede deshacer de nuevo.
    expect(undoEvent(group, del.event, { ...del.expense!, deleted: false }, imman)).toBeNull();
  });

  it('una edición vuelve a como estaba, solo si fue el último cambio', () => {
    const { group, d, b } = setup();
    const c = createExpense(group, { ...d, note: 'x' }, gabo, 2000);
    const u = updateExpense(group, c.expense!, { ...d, amount: 5000, payers: { [Object.keys(d.payers)[0]]: 5000 }, currency: 'USD', originalAmount: 5400, rate: 0.925 }, imman, 3000)!;
    expect(u.event.before?.amount).toBe(3000);
    const back = undoEvent(group, u.event, u.expense, gabo, 4000)!;
    expect(back.expense?.amount).toBe(3000);
    expect(back.expense?.note).toBe('x');
    expect(back.expense?.currency).toBeUndefined();
    const later = { ...u.expense!, updatedAt: 3500, split: { [b]: 1 } };
    expect(undoEvent(group, u.event, later, gabo)).toBeNull();
  });

  it('quien creó el grupo decide quién puede deshacer', () => {
    const { group } = setup();
    expect(canUndo(group, imman.uid)).toBe(true);
    expect(canUndo({ ...group, undo: 'owner' }, imman.uid)).toBe(false);
    expect(canUndo({ ...group, undo: 'owner' }, gabo.uid)).toBe(true);
    expect(canUndo({ ...group, undo: 'off' }, gabo.uid)).toBe(false);
  });
});

describe('categorías propias y emoji libre', () => {
  it('guarda categorías del grupo y las nombra', () => {
    const { group } = setup();
    const r = editGroup(group, { name: group.name, emoji: group.emoji, members: group.members, categories: [{ emoji: '🎸', name: 'Ensayo' }] }, gabo)!;
    expect(r.event.changes?.[0].field).toBe('categories');
    expect(categoryName('🎸', r.groupPatch.categories)).toBe('Ensayo');
    expect(categoryName('🎸')).toBe('Otros');
  });
  it('toma un emoji entero del teclado (tonos de piel, banderas)', () => {
    expect(firstGrapheme('👍🏽 hola')).toBe('👍🏽');
    expect(lastGrapheme('🏠🇦🇷')).toBe('🇦🇷');
  });
});

describe('meses', () => {
  it('monthsAgo cruza de año', () => {
    expect(monthsAgo('2026-02-15', 2)).toBe('2025-12');
    expect(monthsAgo('2026-12-07', 2)).toBe('2026-10');
  });
});
