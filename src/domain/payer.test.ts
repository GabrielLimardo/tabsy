import { describe, expect, it } from 'vitest';
import { createGroup, linkEvent } from '../data/ops';
import { defaultPayer, needsSeat, suggestSeat } from './people';

const gabo = { uid: 'uid-gabo', name: 'Gabo' };
const alicia = { uid: 'uid-alicia', name: 'Alicia' };

describe('pagador por defecto', () => {
  const { group } = createGroup({ name: 'Casa', emoji: '🏠', currency: 'EUR', memberNames: ['Gabo', 'Alicia'], meIndex: 0 }, gabo, 1000);
  const [g, a] = group.members;

  it('es el nombre que ocupa la cuenta, no el primero de la lista', () => {
    const linked = { ...group, ...linkEvent(group, alicia, a.id).groupPatch };
    expect(defaultPayer(linked, gabo.uid)).toBe(g.id);
    expect(defaultPayer(linked, alicia.uid)).toBe(a.id);
  });

  it('si la cuenta aún no eligió quién es, no se adivina en un grupo de varios', () => {
    expect(defaultPayer(group, alicia.uid)).toBeUndefined();
  });

  it('si el nombre vinculado ya no existe, tampoco se adivina', () => {
    expect(defaultPayer({ ...group, links: { ...group.links, [alicia.uid]: 'borrado' } }, alicia.uid)).toBeUndefined();
  });

  it('en un grupo de una persona es esa persona', () => {
    const solo = { ...group, members: [g], links: {} };
    expect(defaultPayer(solo, alicia.uid)).toBe(g.id);
  });

  it('sin vincular, sugiere por nombre de perfil exacto (sin tildes ni mayúsculas) sin vincular', () => {
    expect(suggestSeat(group, alicia.uid, ' alícia ')).toBe(a.id);
    expect(defaultPayer(group, alicia.uid, 'Alicia')).toBe(a.id);
    expect(group.links[alicia.uid]).toBeUndefined();
  });

  it('no sugiere si no es exacto, está ocupado, es ambiguo o ya está vinculada', () => {
    expect(suggestSeat(group, alicia.uid, 'Ali')).toBeUndefined();
    expect(suggestSeat(group, alicia.uid, 'Gabo')).toBeUndefined();
    expect(suggestSeat(group, alicia.uid, undefined)).toBeUndefined();
    const dup = { ...group, members: [...group.members, { id: 'x', name: 'alicia' }] };
    expect(suggestSeat(dup, alicia.uid, 'Alicia')).toBeUndefined();
    const linked = { ...group, ...linkEvent(group, alicia, a.id).groupPatch };
    expect(suggestSeat(linked, alicia.uid, 'Alicia')).toBeUndefined();
  });

  it('exige elegir nombre solo en grupos de varios sin vínculo válido', () => {
    expect(needsSeat(group, alicia.uid)).toBe(true);
    expect(needsSeat(group, gabo.uid)).toBe(false);
    expect(needsSeat({ ...group, links: { [alicia.uid]: 'borrado' } }, alicia.uid)).toBe(true);
    expect(needsSeat({ ...group, members: [g], links: {} }, alicia.uid)).toBe(false);
  });

  it('tras elegir su nombre, el pagador por defecto es ella', () => {
    const linked = { ...group, ...linkEvent(group, alicia, a.id).groupPatch };
    expect(needsSeat(linked, alicia.uid)).toBe(false);
    expect(defaultPayer(linked, alicia.uid, 'otro nombre')).toBe(a.id);
  });
});

