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

import { searchExpenses } from './search';

describe('buscar en todos los grupos', () => {
  it('encuentra por título sin tildes, por quién pagó y por importe', () => {
    const { group } = createGroup({ name: 'Viaje', emoji: '✈️', currency: 'EUR', memberNames: ['Gabo', 'Inés'], meIndex: 0 }, gabo);
    const [g, i] = group.members.map((m) => m.id);
    const mk = (title: string, amount: number, payer: string, date: string) =>
      createExpense(group, { kind: 'expense', title, category: '🍽️', amount, date, payers: { [payer]: amount }, splitMode: 'equal', split: { [g]: 1, [i]: 1 } }, gabo).expense!;
    const es = [mk('Cena en Córdoba', 4550, g, '2026-12-01'), mk('Taxi', 1250, i, '2026-12-03'), { ...mk('Café', 300, g, '2026-12-04'), deleted: true }];
    const by = { [group.id]: es };
    expect(searchExpenses([group], by, 'cordoba').map((h) => h.expense.title)).toEqual(['Cena en Córdoba']);
    expect(searchExpenses([group], by, 'ines').map((h) => h.expense.title)).toEqual(['Taxi']);
    expect(searchExpenses([group], by, '12,50').map((h) => h.expense.title)).toEqual(['Taxi']);
    expect(searchExpenses([group], by, 'cafe')).toEqual([]);
    expect(searchExpenses([group], by, 'c')).toEqual([]);
  });
});

import { payLink } from './payLinks';

describe('enlaces de pago', () => {
  it('PayPal.me con importe; Revolut y Mercado Pago tal cual; Bizum o IBAN no son enlaces', () => {
    expect(payLink('paypal.me/gabo', 1250, 'EUR')).toEqual({ service: 'PayPal', url: 'https://paypal.me/gabo/12.50EUR' });
    expect(payLink('https://www.paypal.me/gabo/', 500, 'USD')?.url).toBe('https://paypal.me/gabo/5.00USD');
    expect(payLink('revolut.me/gabo', 100, 'EUR')).toEqual({ service: 'Revolut', url: 'https://revolut.me/gabo' });
    expect(payLink('https://link.mercadopago.com.ar/gabo', 100, 'ARS')?.service).toBe('Mercado Pago');
    expect(payLink('Bizum 600123123', 100, 'EUR')).toBeNull();
    expect(payLink('ES91 2100 0418 4502 0005 1332', 100, 'EUR')).toBeNull();
    expect(payLink('http://paypal.me/gabo', 100, 'EUR')).toBeNull();
    expect(payLink('javascript:alert(1)', 100, 'EUR')).toBeNull();
  });
});

import { commentExpense } from '../data/ops';

describe('comentarios en un gasto', () => {
  it('va al historial del gasto sin texto vacío y con tope de largo', () => {
    const { group } = createGroup({ name: 'Casa', emoji: '🏠', currency: 'EUR', memberNames: ['Gabo', 'Ana'], meIndex: 0 }, gabo);
    const [g] = group.members.map((m) => m.id);
    const e = createExpense(group, { kind: 'expense', title: 'Cena', category: '🍽️', amount: 100, date: '2026-12-01', payers: { [g]: 100 }, splitMode: 'equal', split: { [g]: 1 } }, gabo).expense!;
    expect(commentExpense(group, e, '   ', gabo)).toBeNull();
    const w = commentExpense(group, e, ' ¿con propina? ', gabo, 7)!;
    expect(w.expense).toBeUndefined();
    expect(w.event).toMatchObject({ type: 'expense.commented', expenseId: e.id, title: 'Cena', comment: '¿con propina?', at: 7 });
    expect(commentExpense(group, e, 'x'.repeat(2000), gabo)!.event.comment).toHaveLength(1000);
  });
});

import { budgetCrossing, categoryBudgetStatus } from './categoryBudget';

describe('presupuesto por categoría', () => {
  const { group } = createGroup({ name: 'Casa', emoji: '🏠', currency: 'EUR', memberNames: ['Gabo'], meIndex: 0 }, gabo);
  const me = group.members[0].id;
  const mk = (category: string, amount: number, date: string) =>
    createExpense(group, { kind: 'expense', title: 'x', category, amount, date, payers: { [me]: amount }, splitMode: 'equal', split: { [me]: 1 } }, gabo).expense!;
  const budgets = { '🛒': 10000, '🍽️': 5000 };

  it('cuenta lo gastado este mes hasta hoy, por categoría', () => {
    const es = [mk('🛒', 6000, '2026-12-02'), mk('🛒', 3000, '2026-11-30'), mk('🍽️', 6000, '2026-12-05'), mk('🛒', 9999, '2026-12-20')];
    expect(categoryBudgetStatus(es, budgets, '2026-12', '2026-12-10')).toEqual([
      { emoji: '🍽️', budget: 5000, spent: 6000, pct: 120 },
      { emoji: '🛒', budget: 10000, spent: 6000, pct: 60 },
    ]);
  });

  it('avisa una sola vez al cruzar el 80 % y al pasarse', () => {
    const es = [mk('🛒', 6000, '2026-12-02')];
    expect(budgetCrossing(es, mk('🛒', 1000, '2026-12-08'), budgets, '2026-12-10')).toBeNull();
    expect(budgetCrossing(es, mk('🛒', 2500, '2026-12-08'), budgets, '2026-12-10')?.level).toBe('warn');
    expect(budgetCrossing(es, mk('🛒', 5000, '2026-12-08'), budgets, '2026-12-10')?.level).toBe('over');
    expect(budgetCrossing([mk('🛒', 11000, '2026-12-01')], mk('🛒', 100, '2026-12-08'), budgets, '2026-12-10')).toBeNull();
    expect(budgetCrossing(es, mk('🎵', 99999, '2026-12-08'), budgets, '2026-12-10')).toBeNull();
  });
});

import { importedGroupPlan } from '../data/importGroup';
import { computeBalances as balancesOf } from './balances';
import { parseCsv, parseSplitwise } from './importCsv';

describe('importar desde Splitwise', () => {
  const csv = [
    'Date,Description,Category,Cost,Currency,Gabo,Ana,Luis',
    '',
    '2026-11-02,Súper Mercadona,Groceries,90.00,EUR,60.00,-30.00,-30.00',
    '2026-11-05,"Cena, con vino",Dining out,60.00,EUR,-20.00,40.00,-20.00',
    '2026-11-06,Taxi aeropuerto,Taxi,30.00,EUR,10.00,10.00,-20.00',
    '2026-11-07,Ana paid Gabo,Payment,25.00,EUR,-25.00,25.00,0.00',
    '2026-11-08,Museo,Entertainment,10.00,USD,5.00,-5.00,0.00',
    '',
    '2026-12-10,Total balance, , ,EUR,30.00,40.00,-70.00',
  ].join('\n');

  it('lee comillas, comas y punto y coma', () => {
    expect(parseCsv('a;"b;c";"d ""e"""\r\n1;2;3')).toEqual([['a', 'b;c', 'd "e"'], ['1', '2', '3']]);
  });

  it('reconstruye gastos, pagos y deja los mismos saldos', () => {
    const r = parseSplitwise(csv);
    expect(r.people).toEqual(['Gabo', 'Ana', 'Luis']);
    expect(r.currency).toBe('EUR');
    expect(r.skipped).toBe(1); // la fila en USD
    expect(r.expenses.map((e) => e.kind)).toEqual(['expense', 'expense', 'expense', 'transfer']);
    expect(r.expenses[0]).toMatchObject({ title: 'Súper Mercadona', category: '🛒', amount: 9000, payers: { Gabo: 9000 }, split: { Gabo: 3000, Ana: 3000, Luis: 3000 } });
    expect(r.expenses[3]).toMatchObject({ title: 'Ana paid Gabo', amount: 2500, payers: { Ana: 2500 }, split: { Gabo: 2500 } });

    const plan = importedGroupPlan(r, { name: 'Viaje', emoji: '📥', me: 'Ana' }, { uid: 'uid-ana', name: 'Ana' });
    expect(plan.group.links['uid-ana']).toBe(plan.group.members[1].id);
    const ids = plan.group.members.map((m) => m.id);
    const bal = balancesOf(plan.writes.map((w) => w.expense!), ids);
    // La suma de cada columna sin la fila en USD: Gabo +25, Ana +45, Luis −70.
    expect(ids.map((id) => bal[id])).toEqual([2500, 4500, -7000]);
  });

  it('avisa si el archivo no es de Splitwise', () => {
    expect(() => parseSplitwise('Fecha;Título\n2026-01-01;x')).toThrow(/Splitwise/);
  });
});

import { planTransfer, TRANSFER_TTL_MS } from '../data/ops';

describe('pasar la cuenta a otro móvil', () => {
  const g = (id: string, links: Record<string, string>, uids: string[], members = [{ id: 'm1', name: 'Gabo' }, { id: 'm2', name: 'Ana' }]) =>
    ({ id, name: id, emoji: '🍕', currency: 'EUR', members, links, memberUids: uids, createdAt: 0, updatedAt: 0 }) as unknown as import('./types').Group;

  it('un link por grupo donde ocupo un nombre, y vence en 30 minutos', () => {
    const groups = [g('a', { u1: 'm2' }, ['u1', 'u2']), g('b', {}, ['u1']), g('c', {}, ['u1'], [{ id: 'solo', name: 'Gabo' }]), g('d', { u1: 'm1' }, ['u9'])];
    const { transfer, invites } = planTransfer(groups, 'u1', 'Gabo', 1000);
    expect(transfer.seats.map((s) => [s.groupId, s.memberId])).toEqual([['a', 'm2'], ['c', 'solo']]);
    expect(invites.map((i) => i.groupId)).toEqual(['a', 'c']);
    expect(transfer.seats[0].inviteId).toBe(invites[0].id);
    expect(transfer.expiresAt).toBe(1000 + TRANSFER_TTL_MS);
    expect(transfer.id).toHaveLength(24);
  });
});

import { CODE_ALPHABET, PLUS_MAX_DEVICES, formatCode, newPlusCode, normalizeCode, redeemCheck } from './plus';

describe('Tabsy+', () => {
  it('códigos: se generan con el alfabeto sin confusiones y se normalizan', () => {
    const c = newPlusCode();
    expect(c).toHaveLength(16);
    expect([...c].every((x) => CODE_ALPHABET.includes(x))).toBe(true);
    expect(normalizeCode(formatCode(c).toLowerCase())).toBe(c);
    expect(normalizeCode(` tabsy ${c.slice(0, 8)} ${c.slice(8)} `)).toBe(c);
    expect(normalizeCode('TABSY-0000-1111-OOOO-IIII')).toBeNull();
    expect(normalizeCode('ABC')).toBeNull();
  });

  it('canjear: hasta 3 instalaciones, y la misma no gasta otro lugar', () => {
    expect(redeemCheck(null, 'u')).toBe('invalid');
    expect(redeemCheck({ uids: [], createdAt: 0 }, 'u')).toBe('ok');
    expect(redeemCheck({ uids: ['u'], createdAt: 0 }, 'u')).toBe('already');
    expect(redeemCheck({ uids: Array.from({ length: PLUS_MAX_DEVICES }, (_, i) => `x${i}`), createdAt: 0 }, 'u')).toBe('full');
  });

  it('el traspaso lleva el código de Tabsy+ solo si hay', () => {
    expect('plusCode' in planTransfer([], 'u', 'G', 0).transfer).toBe(false);
    expect(planTransfer([], 'u', 'G', 0, 'ABCD').transfer.plusCode).toBe('ABCD');
  });
});

import { widgetContent } from '../app/tabsyNative';

describe('widget de saldo', () => {
  const grp = (id: string, currency: string) => ({ id, name: id, emoji: '🏠', currency, members: [{ id: 'a', name: 'A' }, { id: 'b', name: 'B' }], links: {}, memberUids: [], createdAt: 0, updatedAt: 0 }) as unknown as import('./types').Group;
  it('sin Tabsy+ invita a activarlo; con Tabsy+ suma por moneda y ordena', () => {
    expect(widgetContent([grp('x', 'EUR')], { x: 500 }, false).lines[0]).toMatch(/Tabsy\+/);
    const w = widgetContent([grp('casa', 'EUR'), grp('viaje', 'EUR'), grp('usa', 'USD')], { casa: 1000, viaje: -3000, usa: 0 }, true);
    expect(w.subtitle).toMatch(/^Debes 20/);
    expect(w.lines.map((l) => l.split(' ')[1])).toEqual(['viaje', 'casa']);
    expect(widgetContent([grp('casa', 'EUR')], { casa: 0 }, true).subtitle).toBe('Estás a mano ✓');
  });
});

import { cachedRate, fetchRate } from './currency';

describe('cotización sin conexión', () => {
  it('guarda la última y la usa si falla la red', async () => {
    const mem = new Map<string, string>();
    const st = { getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => void mem.set(k, v) };
    const realFetch = globalThis.fetch;
    try {
      globalThis.fetch = (async () => new Response(JSON.stringify({ rates: { EUR: 0.9 } }))) as typeof fetch;
      expect(await fetchRate('USD', 'EUR', st, 5)).toBe(0.9);
      expect(cachedRate('USD', 'EUR', st)).toEqual({ rate: 0.9, at: 5 });
      globalThis.fetch = (async () => {
        throw new Error('offline');
      }) as typeof fetch;
      expect(await fetchRate('USD', 'EUR', st)).toBe(0.9);
      expect(await fetchRate('USD', 'GBP', st)).toBeNull();
    } finally {
      globalThis.fetch = realFetch;
    }
  });
});

import { yearCompare } from './stats';

describe('estadísticas avanzadas: comparar años', () => {
  const e = (date: string, amount: number, category = '🛒') => ({ id: date + amount, kind: 'expense', title: 'x', category, amount, date, payers: { a: amount }, splitMode: 'equal', split: { a: 1 } }) as unknown as import('./types').Expense;
  it('mes a mes y a la misma altura del año', () => {
    const y = yearCompare([e('2026-01-10', 1000), e('2026-03-01', 500, '🍽️'), e('2025-01-05', 800), e('2025-03-20', 900), e('2025-11-01', 4000), e('2024-01-01', 99)], '2026-03-15');
    expect(y.year).toBe(2026);
    expect(y.months[0]).toEqual({ month: 1, now: 1000, prev: 800 });
    expect(y.months[3].now).toBeNull();
    expect(y.months[10].prev).toBe(4000);
    expect(y.toDate).toBe(1500);
    expect(y.prevToDate).toBe(800); // el 20 de marzo de 2025 todavía no había llegado
    expect(y.movers[0]).toEqual({ emoji: '🍽️', now: 500, prev: 0 });
  });
});

import { compressionSteps } from '../app/files';

describe('comprobantes en más calidad', () => {
  it('Tabsy+ empieza con más resolución y calidad, y cae a los pasos normales si no entra', () => {
    expect(compressionSteps(false)[0]).toEqual([1400, 0.72]);
    const hq = compressionSteps(true);
    expect(hq[0][0]).toBeGreaterThan(2000);
    expect(hq.slice(-3)).toEqual(compressionSteps(false));
  });
});

import { AUTO_BACKUP_EVERY_MS, AUTO_BACKUP_MAX_DATA, autoBackupDue, groupsKey, planAutoBackup } from './autoBackup';

describe('copia automática', () => {
  const g = (id: string, links: Record<string, string>) => ({ id, name: id, emoji: '🏠', currency: 'EUR', members: [{ id: 'm1', name: 'A' }, { id: 'm2', name: 'B' }], links, memberUids: ['u'], createdAt: 0, updatedAt: 0 }) as unknown as import('./types').Group;
  const backup = (extra = '') => ({ app: 'tabsy', version: 1, exportedAt: 0, exportedBy: 'u', groups: [], extra }) as unknown as import('../data/backup').Backup;

  it('una vez por día, o antes si cambian los grupos', () => {
    const gs = [g('a', { u: 'm1' })];
    expect(autoBackupDue(null, gs, 0)).toBe(true);
    expect(autoBackupDue({ at: 0, groups: groupsKey(gs) }, gs, AUTO_BACKUP_EVERY_MS - 1)).toBe(false);
    expect(autoBackupDue({ at: 0, groups: groupsKey(gs) }, gs, AUTO_BACKUP_EVERY_MS)).toBe(true);
    expect(autoBackupDue({ at: 0, groups: 'otro' }, gs, 1)).toBe(true);
  });

  it('reusa los links ya creados y omite la copia si es demasiado grande', () => {
    let n = 0;
    const mk = (gr: import('./types').Group) => ({ id: `inv${++n}`, groupId: gr.id, createdBy: 'u', createdAt: 0, usedBy: [] });
    const r = planAutoBackup([g('a', { u: 'm1' }), g('b', { u: 'm2' }), g('c', {})], backup(), 'u', 'Gabo', { a: 'viejo' }, mk, 7);
    expect(r.doc.seats.map((s) => [s.groupId, s.inviteId, s.memberId])).toEqual([['a', 'viejo', 'm1'], ['b', 'inv1', 'm2']]);
    expect(r.newInvites).toHaveLength(1);
    expect(typeof r.doc.data).toBe('string');
    const big = planAutoBackup([], backup('x'.repeat(AUTO_BACKUP_MAX_DATA)), 'u', 'G', {}, mk, 7);
    expect('data' in big.doc).toBe(false);
  });
});

import { plusForAll } from './plus';

describe('interruptor remoto de Tabsy+', () => {
  it('sin config, Tabsy+ es para todos; solo plusForAll:false lo apaga', () => {
    expect(plusForAll(null)).toBe(true);
    expect(plusForAll({})).toBe(true);
    expect(plusForAll({ plusForAll: true })).toBe(true);
    expect(plusForAll({ plusForAll: false, plusUrl: 'https://x' })).toBe(false);
  });
});

import { PLUS_GRACE_MS, graceEnds } from './plus';

describe('gracia de 30 días al empezar a cobrar', () => {
  const since = Date.UTC(2027, 0, 1);
  it('gratis para todos hasta 30 días después de paidSince, con o sin plusForAll:false', () => {
    expect(graceEnds({ paidSince: since })).toBe(since + PLUS_GRACE_MS);
    expect(plusForAll({ paidSince: since }, since + PLUS_GRACE_MS - 1)).toBe(true);
    expect(plusForAll({ paidSince: since, plusForAll: false }, since + PLUS_GRACE_MS - 1)).toBe(true);
    expect(plusForAll({ paidSince: since }, since + PLUS_GRACE_MS)).toBe(false);
    expect(plusForAll({ paidSince: { toMillis: () => since } }, since)).toBe(true);
    expect(plusForAll({ paidSince: '2027-01-01T00:00:00Z' }, since + PLUS_GRACE_MS)).toBe(false);
    expect(plusForAll({ paidSince: since, plusForAll: true }, since + 10 * PLUS_GRACE_MS)).toBe(true);
  });
});
