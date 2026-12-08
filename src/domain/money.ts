import { locale } from '../i18n/i18n';
import type { Cents } from './types';

/** "12,5" / "12.50" / "1.234,56" → 1250 / 1250 / 123456. Devuelve null si no es un importe válido. */
export function parseAmount(input: string): Cents | null {
  let s = input.trim().replace(/\s|€|\$/g, '');
  if (!s) return null;
  const lastComma = s.lastIndexOf(',');
  const lastDot = s.lastIndexOf('.');
  if (lastComma > -1 && lastDot > -1) {
    // El separador que aparece último es el decimal.
    const dec = lastComma > lastDot ? ',' : '.';
    const thou = dec === ',' ? '.' : ',';
    s = s.split(thou).join('').replace(dec, '.');
  } else if (lastComma > -1) {
    s = s.replace(',', '.');
  }
  if (!/^-?\d+(\.\d{0,2})?$/.test(s)) return null;
  const [int, frac = ''] = s.replace('-', '').split('.');
  const cents = Number(int) * 100 + Number((frac + '00').slice(0, 2));
  return s.startsWith('-') ? -cents : cents;
}

const formatters = new Map<string, Intl.NumberFormat>();

export function formatMoney(cents: Cents, currency = 'EUR', signed = false): string {
  const key = `${locale()}|${currency}`;
  let f = formatters.get(key);
  if (!f) {
    f = new Intl.NumberFormat(locale(), { style: 'currency', currency, minimumFractionDigits: 2 });
    formatters.set(key, f);
  }
  const text = f.format(Math.abs(cents) / 100);
  if (cents < 0) return `−${text}`;
  return signed && cents > 0 ? `+${text}` : text;
}

/**
 * Reparte `total` en partes proporcionales a `weights` sin perder céntimos:
 * se redondea hacia abajo y los céntimos sobrantes van a los restos más grandes
 * (desempate estable por orden de clave).
 */
export function allocate(total: Cents, weights: Record<string, number>): Record<string, Cents> {
  const keys = Object.keys(weights).filter((k) => weights[k] > 0).sort();
  const sum = keys.reduce((a, k) => a + weights[k], 0);
  const out: Record<string, Cents> = {};
  if (!keys.length || sum <= 0) return out;
  const sign = total < 0 ? -1 : 1;
  const abs = Math.abs(total);
  let assigned = 0;
  const rema: { k: string; r: number }[] = [];
  for (const k of keys) {
    const exact = (abs * weights[k]) / sum;
    const base = Math.floor(exact);
    out[k] = base;
    assigned += base;
    rema.push({ k, r: exact - base });
  }
  rema.sort((a, b) => b.r - a.r || a.k.localeCompare(b.k));
  for (let i = 0; i < abs - assigned; i++) out[rema[i % rema.length].k] += 1;
  if (sign < 0) for (const k of keys) out[k] = -out[k];
  return out;
}

/**
 * Autocompletar "por importes": lo que falta para llegar al total se reparte en partes iguales
 * entre los que todavía no tienen un importe escrito a mano (con 2 personas, el segundo recibe el resto).
 */
export function fillRemainder(total: Cents, fixed: Record<string, Cents>, auto: string[]): Record<string, Cents> {
  const used = Object.values(fixed).reduce((a, b) => a + b, 0);
  const rest = Math.max(0, total - used);
  const out: Record<string, Cents> = Object.fromEntries(auto.map((id) => [id, 0]));
  return { ...out, ...allocate(rest, Object.fromEntries(auto.map((id) => [id, 1]))) };
}

/**
 * Suma escrita en el campo de importe, como al sumar las partes de un ticket:
 * "12,50 + 3,20 + 8" → 2370. Acepta también restas ("20 - 2,5").
 * Devuelve null si alguna parte no es un importe válido.
 */
export function parseSum(input: string): { total: Cents; parts: Cents[] } | null {
  const s = input.replace(/−/g, '-').trim();
  if (!s) return null;
  const tokens = s.match(/[+-]?[^+-]+/g);
  if (!tokens) return null;
  const parts: Cents[] = [];
  for (const tok of tokens) {
    const sign = tok.trim().startsWith('-') ? -1 : 1;
    const v = parseAmount(tok.replace(/^\s*[+-]/, ''));
    if (v == null) return null;
    parts.push(sign * v);
  }
  return { total: parts.reduce((a, b) => a + b, 0), parts };
}
