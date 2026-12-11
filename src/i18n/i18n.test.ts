import { afterEach, describe, expect, it } from 'vitest';
import { PERKS, REDEEM_ERRORS } from '../domain/plus';
import { CATEGORIES } from '../domain/categories';
import { DICT } from './dict';
import { setLangForTests, t } from './i18n';

// Código fuente de la app, para encontrar cada t('…') sin depender de Node.
const sources = import.meta.glob(['../**/*.ts', '../**/*.tsx', '!../**/*.test.ts', '!./dict.ts'], { query: '?raw', import: 'default', eager: true }) as Record<string, string>;

/** Textos en español que no pasan por t('literal') pero se traducen igual (guardados en datos o en tablas). */
const EXTRA = [
  ...CATEGORIES.map((c) => c.name),
  ...PERKS,
  'Una vez', 'Cada semana', 'Cada mes',
  'Azul', 'Verde', 'Violeta', 'Coral', 'Ámbar', 'Rosa',
  ...Object.values(REDEEM_ERRORS),
  'Pagos entre ustedes',
  'agregó', 'editó', 'borró', 'restauró', 'comentó', 'comentaste', 'creó el grupo', 'cambió el grupo',
  'Ese archivo no es una copia de seguridad de Tabsy.', 'Ese archivo no parece una exportación de Splitwise.', 'Color', 'Gastos fijos', 'Avatares y alias', 'Presupuesto',
  'agregaste', 'editaste', 'borraste', 'restauraste', 'creaste el grupo', 'cambiaste el grupo',
  'a partes iguales', 'por partes', 'por importes', 'por porcentaje', 'por días',
  'Tipo', 'Título', 'Categoría', 'Importe', 'Fecha', 'Pagó', 'Reparto', 'Le toca a', 'Nota',
  'Nombre', 'Emoji', 'Participantes', 'Archivado', 'Obligatorios', 'sí', 'no', 'Gasto', 'Ingreso', 'Transferencia',
  'Pon un título.', 'Elige una categoría.', 'Agrega una nota.', 'El importe tiene que ser mayor que cero.', 'Elige quién pagó.',
  'Lo pagado por cada uno no suma el importe total.', 'Elige al menos un participante.', 'Los importes de cada participante no suman el total.',
  'Los porcentajes tienen que sumar 100 %.', 'Una transferencia no puede ir de una persona a sí misma.',
  'El grupo no existe', 'Ese grupo no existe en este dispositivo (modo local).',
  'Moneda', 'Comprobante', 'Categorías', 'Presupuesto por categoría', 'Deshacer', 'Solo quien creó el grupo', 'Nadie',
  'La foto es demasiado grande.', 'El archivo es demasiado grande (máximo 500 KB).', 'No se pudo leer la imagen.',
  'No hay espacio en este navegador para guardar el comprobante.',
];

describe('traducciones', () => {
  afterEach(() => setLangForTests('es'));

  it('cada texto de la app tiene traducción en los 5 idiomas', () => {
    const keys = new Set(EXTRA);
    for (const src of Object.values(sources)) for (const m of src.matchAll(/\bt\('([^']*)'/g)) keys.add(m[1]);
    expect(keys.size).toBeGreaterThan(200);
    const missing = [...keys].filter((k) => !DICT[k] || DICT[k].some((v) => !v));
    expect(missing).toEqual([]);
  });

  it('las variables {x} se conservan en cada idioma', () => {
    const vars = (s: string) => (s.match(/\{\w+\}/g) ?? []).sort().join();
    const broken = Object.entries(DICT).filter(([k, row]) => row.some((v) => vars(v) !== vars(k)));
    expect(broken.map(([k]) => k)).toEqual([]);
  });

  it('traduce y reemplaza variables', () => {
    expect(t('Hola, {name}', { name: 'Gabo' })).toBe('Hola, Gabo');
    setLangForTests('it');
    expect(t('Hola, {name}', { name: 'Gabo' })).toBe('Ciao, Gabo');
    setLangForTests('de');
    expect(t('Gastos')).toBe('Ausgaben');
    expect(t('texto sin traducir')).toBe('texto sin traducir');
  });
});
