import { describe, expect, it } from 'vitest';
import { asLang, asStrings, buildFcmMessage, buildNotification, decodeFields, isFresh, parseNotifyRequest, recipientsOf, shouldNotify } from './logic';

describe('worker de avisos: lógica', () => {
  it('lee documentos de Firestore REST', () => {
    expect(
      decodeFields({
        name: { stringValue: 'Casa' },
        at: { integerValue: '1700000000000' },
        memberUids: { arrayValue: { values: [{ stringValue: 'a' }, { stringValue: 'b' }] } },
        actor: { mapValue: { fields: { uid: { stringValue: 'a' }, name: { stringValue: 'Gabo' } } } },
        empty: { arrayValue: {} },
        ok: { booleanValue: true },
      }),
    ).toEqual({ name: 'Casa', at: 1700000000000, memberUids: ['a', 'b'], actor: { uid: 'a', name: 'Gabo' }, empty: [], ok: true });
  });

  it('valida el pedido', () => {
    expect(parseNotifyRequest({ groupId: 'abc_1', eventId: 'X-9', count: 3 })).toEqual({ groupId: 'abc_1', eventId: 'X-9', count: 3 });
    expect(parseNotifyRequest({ groupId: 'abc', eventId: 'x' })?.count).toBe(1);
    expect(parseNotifyRequest({ groupId: 'abc', eventId: 'x', count: 5000 })?.count).toBe(99);
    expect(parseNotifyRequest({ groupId: '../otro', eventId: 'x' })).toBeNull();
    expect(parseNotifyRequest({ groupId: 'a' })).toBeNull();
    expect(parseNotifyRequest(null)).toBeNull();
  });

  it('avisa a los demás, no a quien hizo el cambio, y solo eventos recientes', () => {
    expect(recipientsOf(['a', 'b', 'c', 'b'], 'a')).toEqual(['b', 'c']);
    expect(isFresh(1000, 1000 + 5 * 60_000)).toBe(true);
    expect(isFresh(1000, 1000 + 20 * 60_000)).toBe(false);
    expect(isFresh(1000 + 10 * 60_000, 1000)).toBe(false);
  });

  it('arma el texto en el idioma de quien recibe', () => {
    const g = { name: 'Argentina', emoji: '🇦🇷', currency: 'EUR' };
    const ev = { type: 'expense.created', actorName: 'Gabo', title: 'Supermercado', amount: 3000 };
    const es = buildNotification(ev, g, 1, 'es')!;
    expect(es.title).toBe('🇦🇷 Argentina');
    // Intl pone un espacio que no se corta antes del €: se compara normalizado.
    expect(es.body.replace(/\s/g, ' ')).toBe('Gabo agregó «Supermercado» · 30,00 €');
    expect(buildNotification(ev, g, 1, 'en')?.body).toBe('Gabo added “Supermercado” · €30.00');
    expect(buildNotification({ ...ev, type: 'expense.updated' }, g, 1, 'es')?.body).toBe('Gabo editó «Supermercado»');
    expect(buildNotification({ ...ev, type: 'expense.commented' }, g, 1, 'es')?.body).toBe('Gabo comentó «Supermercado»');
    expect(buildNotification(ev, g, 4, 'de')?.body).toBe('Gabo hat 4 Änderungen gemacht');
    expect(buildNotification({ ...ev, type: 'member.joined', actorName: 'María' }, g, 1, 'pt')?.body).toBe('María entrou no grupo');
    expect(buildNotification({ ...ev, type: 'group.updated' }, g, 1, 'es')).toBeNull(); // sin cambios relevantes
    expect(buildNotification({ ...ev, type: 'group.updated', changedFields: ['name'] }, g, 1, 'es')?.body).toBe('Gabo editó el grupo');
    expect(buildNotification({ ...ev, type: 'group.updated', changedFields: ['name'] }, g, 1, 'en')?.body).toBe('Gabo edited the group');
    expect(asLang('xx')).toBe('es');
  });

  it('group.updated: avisa por nombre/participantes, no por archivar ni por votos de borrado', () => {
    expect(shouldNotify({ type: 'expense.created' })).toBe(true);
    expect(shouldNotify({ type: 'group.updated', changedFields: ['name'] })).toBe(true);
    expect(shouldNotify({ type: 'group.updated', changedFields: ['archived', 'members'] })).toBe(true);
    expect(shouldNotify({ type: 'group.updated', changedFields: ['archived'] })).toBe(false);
    expect(shouldNotify({ type: 'group.updated', changedFields: ['emoji', 'color', 'avatars'] })).toBe(false);
    expect(shouldNotify({ type: 'group.updated' })).toBe(false);
  });
});

describe('worker de avisos: mensaje FCM', () => {
  const n = { title: 'Casa', body: 'Gabo agregó Súper', groupId: 'g1' };

  it('en el APK va con notification y tag por grupo', () => {
    const { message } = buildFcmMessage('tok', n, 'native', 'https://x.web.app') as { message: Record<string, unknown> };
    expect(message.notification).toEqual({ title: 'Casa', body: 'Gabo agregó Súper' });
    expect(message.android).toEqual({ priority: 'high', notification: { tag: 'g1' } });
    expect(message.webpush).toBeUndefined();
  });

  it('en la web va solo con data (todo texto) y el link al grupo', () => {
    const { message } = buildFcmMessage('tok', n, 'web', 'https://x.web.app') as { message: Record<string, unknown> };
    expect(message.notification).toBeUndefined();
    expect(message.data).toEqual({ title: 'Casa', body: 'Gabo agregó Súper', groupId: 'g1', url: 'https://x.web.app/#/g/g1?tab=activity' });
    expect(Object.values(message.data as object).every((v) => typeof v === 'string')).toBe(true);
  });

  it('asStrings ignora lo que no es texto', () => {
    expect(asStrings(['a', 1, null, 'b'])).toEqual(['a', 'b']);
    expect(asStrings(undefined)).toEqual([]);
  });
});

import { buildReminder, nextReminderAt, parseReminder } from './logic';

describe('recordatorios programados', () => {
  it('lee solo recordatorios bien formados', () => {
    expect(parseReminder({ uid: 'u', groupId: 'g', at: 5, every: 'week', target: 'group' })).toMatchObject({ every: 'week', target: 'group' });
    expect(parseReminder({ uid: 'u', groupId: 'g', at: 5, every: 'daily', target: 'group' })).toBeNull();
    expect(parseReminder(null)).toBeNull();
  });

  it('se reprograma siempre al futuro, o se termina si era de una vez', () => {
    const at = Date.UTC(2026, 0, 31, 9);
    expect(nextReminderAt(at, 'once', at)).toBeNull();
    expect(nextReminderAt(at, 'week', at)).toBe(Date.UTC(2026, 1, 7, 9));
    expect(nextReminderAt(at, 'week', at + 20 * 86400000)).toBe(Date.UTC(2026, 1, 21, 9));
    expect(new Date(nextReminderAt(at, 'month', at)!).getUTCMonth()).toBe(2); // 31 ene + 1 mes → 3 de marzo
  });

  it('texto en el idioma de quien recibe', () => {
    expect(buildReminder({ target: 'group' }, 'Gabo', { name: 'Casa', emoji: '🏠' }, 'es')).toEqual({ title: '🏠 Casa', body: '⏰ Gabo te recuerda saldar las cuentas' });
    expect(buildReminder({ target: 'me', note: 'cobrar a Ana' }, 'Gabo', { name: 'Casa', emoji: '🏠' }, 'en').body).toBe('⏰ Reminder: cobrar a Ana');
  });
});

import { plusFreeForAll } from './logic';

describe('gracia de Tabsy+ en el Worker', () => {
  it('30 días desde paidSince, como en la app', () => {
    const since = Date.UTC(2027, 0, 1);
    const day = 86400000;
    expect(plusFreeForAll(null, since)).toBe(true);
    expect(plusFreeForAll({ paidSince: '2027-01-01T00:00:00Z', plusForAll: false }, since + 29 * day)).toBe(true);
    expect(plusFreeForAll({ paidSince: '2027-01-01T00:00:00Z', plusForAll: false }, since + 30 * day)).toBe(false);
    expect(plusFreeForAll({ plusForAll: false }, since)).toBe(false);
    expect(plusFreeForAll({ plusForAll: true, paidSince: '2020-01-01T00:00:00Z' }, since)).toBe(true);
  });
});
