import { describe, expect, it } from 'vitest';
import { BACKUP_INVALID, makeBackup, parseBackup, restorePlan } from '../data/backup';
import { demoGroup } from '../data/demo';
import { createExpense, createGroup, editGroup, linkEvent } from '../data/ops';
import { computeBalances } from './balances';
import { balancesByPerson } from './people';
import type { Expense, Group } from './types';

const gabo = { uid: 'uid-gabo', name: 'Gabo' };
const maria = { uid: 'uid-maria', name: 'María' };

/** Grupo de dos con cuentas vinculadas; `paid` = lo que pagó Gabo de un gasto a medias. */
function pair(name: string, currency: string, paidByGabo: number, paidByMaria = 0): { g: Group; es: Expense[] } {
  const { group } = createGroup({ name, emoji: '✈️', currency, memberNames: ['Gabo', 'María', 'Tomás'], meIndex: 0 }, gabo);
  const [a, b] = group.members.map((m) => m.id);
  const g = { ...group, ...linkEvent(group, maria, b).groupPatch, memberUids: [gabo.uid, maria.uid] } as Group;
  const es: Expense[] = [];
  if (paidByGabo) es.push(createExpense(g, { kind: 'expense', title: 'x', category: '🛒', amount: paidByGabo, date: '2026-11-01', payers: { [a]: paidByGabo }, splitMode: 'equal', split: { [a]: 1, [b]: 1 } }, gabo).expense!);
  if (paidByMaria) es.push(createExpense(g, { kind: 'expense', title: 'y', category: '🛒', amount: paidByMaria, date: '2026-11-01', payers: { [b]: paidByMaria }, splitMode: 'equal', split: { [a]: 1, [b]: 1 } }, gabo).expense!);
  return { g, es };
}

describe('saldo con cada persona entre grupos', () => {
  it('suma lo que te deben y lo que debés con la misma persona, por moneda', () => {
    const casa = pair('Casa', 'EUR', 8000); // María me debe 40
    const salida = pair('Salida', 'EUR', 0, 3000); // le debo 15 a María
    const viaje = pair('Viaje', 'ARS', 100000); // María me debe 500 ARS
    const list = balancesByPerson([casa.g, salida.g, viaje.g], { [casa.g.id]: casa.es, [salida.g.id]: salida.es, [viaje.g.id]: viaje.es }, gabo.uid, '2026-12-07');
    expect(list).toHaveLength(1);
    expect(list[0].uid).toBe(maria.uid);
    expect(list[0].net).toEqual({ EUR: 2500, ARS: 50000 });
    expect(list[0].debts.map((d) => [d.groupId, d.owedToMe, d.amount])).toEqual([
      [casa.g.id, true, 4000],
      [salida.g.id, false, 1500],
      [viaje.g.id, true, 50000],
    ]);
  });

  it('deja afuera a quien no tiene cuenta y los grupos donde no soy nadie', () => {
    const { group } = createGroup({ name: 'Solo nombres', emoji: '🏠', currency: 'EUR', memberNames: ['Gabo', 'Tomás'], meIndex: 0 }, gabo);
    const [a, t] = group.members.map((m) => m.id);
    const e = createExpense(group, { kind: 'expense', title: 'x', category: '🛒', amount: 1000, date: '2026-11-01', payers: { [a]: 1000 }, splitMode: 'equal', split: { [a]: 1, [t]: 1 } }, gabo).expense!;
    expect(balancesByPerson([group], { [group.id]: [e] }, gabo.uid, '2026-12-07')).toEqual([]);
    expect(balancesByPerson([group], { [group.id]: [e] }, 'otra-cuenta', '2026-12-07')).toEqual([]);
  });
});

describe('copia de seguridad', () => {
  it('ida y vuelta: grupos nuevos con los mismos gastos y saldos, a nombre de la cuenta nueva', () => {
    const { g, es } = pair('Casa', 'EUR', 8000, 3000);
    const deleted = { ...createExpense(g, { kind: 'expense', title: 'borrado', category: '🛒', amount: 999, date: '2026-11-02', payers: { [g.members[0].id]: 999 }, splitMode: 'equal', split: { [g.members[0].id]: 1 } }, gabo).expense!, deleted: true };
    const withBudget = editGroup(g, { name: g.name, emoji: g.emoji, members: g.members, budget: 50000 }, gabo)!.groupPatch;
    const text = JSON.stringify(makeBackup([{ ...g, ...withBudget }], { [g.id]: [...es, deleted] }, gabo.uid, 1));
    const b = parseBackup(text);
    const nuevo = { uid: 'uid-nuevo', name: 'Gabo' };
    const [r] = restorePlan(b, nuevo, 10);
    expect(r.group.id).not.toBe(g.id);
    expect(r.group.memberUids).toEqual([nuevo.uid]);
    expect(r.group.links).toEqual({ [nuevo.uid]: g.links[gabo.uid] });
    expect(r.group.budget).toBe(50000);
    expect(r.writes).toHaveLength(2); // el borrado no viaja
    expect(r.writes.every((w) => w.expense!.groupId === r.group.id && w.expense!.createdBy.uid === nuevo.uid && w.event.actor.uid === nuevo.uid)).toBe(true);
    const ids = g.members.map((m) => m.id);
    expect(computeBalances(r.writes.map((w) => w.expense!), ids)).toEqual(computeBalances(es, ids));
  });

  it('rechaza archivos que no son de Tabsy', () => {
    expect(() => parseBackup('hola')).toThrow(BACKUP_INVALID);
    expect(() => parseBackup('{"app":"otra"}')).toThrow(BACKUP_INVALID);
    expect(() => parseBackup('{"app":"tabsy","version":1,"groups":[{"group":{}}]}')).toThrow(BACKUP_INVALID);
  });
});

describe('grupo de ejemplo', () => {
  it('arma un viaje de tres con gastos que dejan saldos para mirar', () => {
    const txt = { group: 'Ejemplo', friends: ['Lucía', 'Tomás'] as [string, string], expenses: ['Hotel', 'Súper', 'Cena', 'Nafta'] as [string, string, string, string] };
    const r = demoGroup(gabo, txt, 'EUR', '2026-12-07', 100);
    expect(r.group.members.map((m) => m.name)).toEqual(['Gabo', 'Lucía', 'Tomás']);
    expect(r.group.links[gabo.uid]).toBe(r.group.members[0].id);
    expect(r.writes.map((w) => w.expense!.date)).toEqual(['2026-12-01', '2026-12-02', '2026-12-03', '2026-12-04']);
    const bal = computeBalances(r.writes.map((w) => w.expense!), r.group.members.map((m) => m.id));
    expect(Object.values(bal).reduce((a, b) => a + b, 0)).toBe(0);
    expect(bal[r.group.members[0].id]).toBeGreaterThan(0);
  });
});
