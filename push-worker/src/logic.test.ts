import { describe, expect, it } from 'vitest';
import { asLang, buildNotification, decodeFields, isFresh, parseNotifyRequest, recipientsOf, shouldNotify } from './logic';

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
