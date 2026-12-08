import { describe, expect, it } from 'vitest';
import { parseInvite } from './router';

const G = 'QCD4hc0hZuJergm4MOSO';
const C = 'OUVuSmr9byX1qX1EYOUQBV0F';

describe('parseInvite', () => {
  it('entiende el link entero', () => expect(parseInvite(`https://tabsy-2b313.web.app/#/join/${G}/${C}`)).toEqual({ groupId: G, code: C }));
  it('entiende el link con espacios y texto alrededor', () =>
    expect(parseInvite(`Sumate a "Viaje" en Tabsy https://tabsy-2b313.web.app/#/join/${G}/${C} `)).toEqual({ groupId: G, code: C }));
  it('entiende el código', () => expect(parseInvite(`${G}-${C}`)).toEqual({ groupId: G, code: C }));
  it('entiende grupo y código separados por espacio o barra', () => {
    expect(parseInvite(`${G} ${C}`)).toEqual({ groupId: G, code: C });
    expect(parseInvite(`${G}/${C}`)).toEqual({ groupId: G, code: C });
  });
  it('rechaza lo que no es una invitación', () => {
    expect(parseInvite('')).toBeNull();
    expect(parseInvite('hola')).toBeNull();
    expect(parseInvite('https://tabsy-2b313.web.app/#/g/abc')).toBeNull();
  });
});
