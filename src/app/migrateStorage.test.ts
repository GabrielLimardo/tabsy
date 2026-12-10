import { describe, expect, it } from 'vitest';
import { migrateLegacyStorage } from './migrateStorage';

function fakeStorage(initial: Record<string, string>, failOn?: string) {
  const m = new Map(Object.entries(initial));
  return {
    map: m,
    get length() {
      return m.size;
    },
    key: (i: number) => [...m.keys()][i] ?? null,
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => {
      if (k === failOn) throw new Error('QuotaExceededError');
      m.set(k, v);
    },
    removeItem: (k: string) => void m.delete(k),
  };
}

describe('migración del prefijo cc: -> tabsy:', () => {
  it('mueve sesión, datos, idioma, tema y avisos sin perder valores', () => {
    const s = fakeStorage({
      'cc:session:v1': '{"uid":"u1","name":"Gabo"}',
      'cc:db:v1': '{"groups":{}}',
      'cc:lang': 'en',
      'cc:theme': 'dark',
      'cc:push': '1',
      'cc:pushToken': 'tok',
      'cc:file:abc': '{"id":"abc"}',
      'cc:fold:g1': '1',
    });
    expect(migrateLegacyStorage(s)).toBe(8);
    expect([...s.map.keys()].some((k) => k.startsWith('cc:'))).toBe(false);
    expect(s.map.get('tabsy:session:v1')).toBe('{"uid":"u1","name":"Gabo"}');
    expect(s.map.get('tabsy:db:v1')).toBe('{"groups":{}}');
    expect(s.map.get('tabsy:lang')).toBe('en');
    expect(s.map.get('tabsy:theme')).toBe('dark');
    expect(s.map.get('tabsy:push')).toBe('1');
    expect(s.map.get('tabsy:pushToken')).toBe('tok');
    expect(s.map.get('tabsy:file:abc')).toBe('{"id":"abc"}');
    expect(s.map.get('tabsy:fold:g1')).toBe('1');
  });

  it('es idempotente y no toca claves ajenas', () => {
    const s = fakeStorage({ 'cc:lang': 'es', 'otra': 'x', 'firebase:authUser': 'y' });
    migrateLegacyStorage(s);
    expect(migrateLegacyStorage(s)).toBe(0);
    expect(s.map.get('otra')).toBe('x');
    expect(s.map.get('firebase:authUser')).toBe('y');
    expect(s.map.size).toBe(3);
  });

  it('si ya existe la clave nueva, gana la nueva y se descarta la vieja', () => {
    const s = fakeStorage({ 'cc:theme': 'light', 'tabsy:theme': 'dark' });
    migrateLegacyStorage(s);
    expect(s.map.get('tabsy:theme')).toBe('dark');
    expect(s.map.has('cc:theme')).toBe(false);
  });

  it('si no se puede escribir la nueva (sin espacio), deja la vieja intacta', () => {
    const s = fakeStorage({ 'cc:db:v1': 'datos', 'cc:lang': 'fr' }, 'tabsy:db:v1');
    expect(migrateLegacyStorage(s)).toBe(1);
    expect(s.map.get('cc:db:v1')).toBe('datos');
    expect(s.map.get('tabsy:lang')).toBe('fr');
  });
});
