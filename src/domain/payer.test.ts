import { describe, expect, it } from 'vitest';
import { createGroup, linkEvent } from '../data/ops';
import { defaultPayer } from './people';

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
});
