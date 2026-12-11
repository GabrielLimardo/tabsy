import type { Cents } from './types';

/** Monedas que se ofrecen (ISO 4217). Las primeras son las más usadas por la gente de la app. */
export const CURRENCIES = [
  'EUR', 'USD', 'ARS', 'GBP', 'MXN', 'CLP', 'COP', 'BRL', 'UYU', 'PEN', 'PYG', 'BOB', 'VES', 'CHF', 'CAD', 'AUD', 'JPY', 'CNY',
  'SEK', 'NOK', 'DKK', 'PLN', 'CZK', 'HUF', 'RON', 'TRY', 'MAD', 'INR', 'THB', 'KRW', 'NZD', 'ILS', 'AED', 'ZAR', 'DOP', 'CRC', 'GTQ',
];

/** "1,08" / "1.08" / "1.234,5" → número; null si no se entiende o no es positivo. */
export function parseRate(input: string): number | null {
  let s = input.trim().replace(/\s/g, '');
  if (!s) return null;
  if (s.includes(',') && s.includes('.')) s = s.lastIndexOf(',') > s.lastIndexOf('.') ? s.replace(/\./g, '').replace(',', '.') : s.replace(/,/g, '');
  else s = s.replace(',', '.');
  const n = Number(s);
  return Number.isFinite(n) && n > 0 ? n : null;
}

/** Importe en otra moneda → moneda del grupo, redondeado al céntimo. */
export function convert(original: Cents, rate: number): Cents {
  return Math.round(original * rate);
}

type RateStore = Pick<Storage, 'getItem' | 'setItem'>;
const RATES_KEY = 'tabsy:rates:v1';
const store = (): RateStore | null => (typeof localStorage !== 'undefined' ? localStorage : null);

/** Última cotización guardada (sirve sin conexión). */
export function cachedRate(from: string, to: string, st: RateStore | null = store()): { rate: number; at: number } | null {
  try {
    const all = JSON.parse(st?.getItem(RATES_KEY) || '{}') as Record<string, { rate: number; at: number }>;
    return all[`${from}>${to}`] ?? null;
  } catch {
    return null;
  }
}

function saveRate(from: string, to: string, rate: number, st: RateStore | null, now: number) {
  if (!st) return;
  try {
    const all = JSON.parse(st.getItem(RATES_KEY) || '{}') as Record<string, { rate: number; at: number }>;
    all[`${from}>${to}`] = { rate, at: now };
    st.setItem(RATES_KEY, JSON.stringify(all));
  } catch {
    /* sin espacio: no pasa nada, se vuelve a pedir */
  }
}

/**
 * Cotización sugerida (Banco Central Europeo, vía frankfurter.dev). No manda ningún dato del usuario.
 * Algunas monedas (ARS, CLP, COP…) no están: devuelve null y la persona escribe el cambio a mano.
 * Sin conexión usa la última guardada en el dispositivo.
 */
export async function fetchRate(from: string, to: string, st: RateStore | null = store(), now = Date.now()): Promise<number | null> {
  if (from === to) return 1;
  try {
    const r = await fetch(`https://api.frankfurter.dev/v1/latest?base=${from}&symbols=${to}`);
    if (!r.ok) return cachedRate(from, to, st)?.rate ?? null;
    const j = (await r.json()) as { rates?: Record<string, number> };
    const rate = j.rates?.[to];
    if (!rate) return cachedRate(from, to, st)?.rate ?? null;
    saveRate(from, to, rate, st, now);
    return rate;
  } catch {
    return cachedRate(from, to, st)?.rate ?? null;
  }
}
