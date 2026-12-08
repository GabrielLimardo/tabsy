import type { Cents } from './types';

/** Lo que se pudo sacar del texto de un ticket. Importes en céntimos. */
export interface ParsedReceipt {
  merchant?: string;
  date?: string; // YYYY-MM-DD
  total?: Cents;
  items: { name: string; amount: Cents }[];
}

// Un precio: 1,25 · 1.25 · 1.234,56 · 1,234.56 · -0,50 · $ 12,00 (siempre con 2 decimales).
const PRICE = /-?\s?(?:\$|€)?\s?\d{1,3}(?:[.,]\d{3})*[.,]\d{2}(?!\d)|-?\s?(?:\$|€)?\s?\d+[.,]\d{2}(?!\d)/g;

/** Líneas que no son productos: totales, impuestos y pagos. */
const NOT_ITEM =
  /\b(sub-?total|total|iva|i\.v\.a|base|imponible|cuota|impuesto|tax|efectivo|cambio|vuelto|entregado|a pagar|tarjeta|visa|master|d[eé]bito|cr[eé]dito|redondeo|saldo|pago|cobrado|recibido|n[uú]m|nif|cif|cuit|tel|fecha|hora|ticket|factura|operaci[oó]n|art[ií]culos)\b/i;
const TOTAL = /\b(total(?! (art|uds|unid))|a pagar|importe total)\b/i;
const SUBTOTAL = /\bsub-?total\b/i;
const DISCOUNT = /\b(dto|desc|descuento|promo|ahorro|bonif)/i;

/** "1.234,56" → 123456 céntimos; toma como decimal el último separador seguido de 2 cifras. */
export function priceToCents(raw: string): Cents | null {
  const s = raw.replace(/[$€\s]/g, '');
  const m = s.match(/^(-?)([\d.,]*?)[.,](\d{2})$/);
  if (!m) return null;
  const whole = m[2].replace(/[.,]/g, '') || '0';
  const v = Number(whole) * 100 + Number(m[3]);
  return Number.isFinite(v) ? (m[1] ? -v : v) : null;
}

function findDate(text: string): string | undefined {
  const m = text.match(/\b(\d{1,2})[/.-](\d{1,2})[/.-](\d{4}|\d{2})\b/);
  if (!m) return undefined;
  const d = Number(m[1]);
  const mo = Number(m[2]);
  let y = Number(m[3]);
  if (y < 100) y += 2000;
  if (d < 1 || d > 31 || mo < 1 || mo > 12) return undefined;
  return `${y}-${String(mo).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}

/** Nombre limpio: sin precios, cantidades al principio ni letras sueltas de IVA al final. */
function cleanName(line: string): string {
  return line
    .replace(PRICE, ' ')
    .replace(/^\s*\d+([.,]\d+)?\s*(x|uds?|un|kg)?\s+/i, '')
    .replace(/\s+\d+([.,]\d+)?\s*(x|uds?|un|kg)\s*$/i, '')
    .replace(/\s+[A-E]\s*$/, '')
    .replace(/[*#_|=]+/g, ' ')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

/**
 * Saca productos, total, fecha y comercio del texto de un ticket (OCR). Es una heurística:
 * el resultado siempre se muestra para revisar antes de guardar.
 */
export function parseReceiptText(text: string): ParsedReceipt {
  const lines = text
    .split(/\r?\n/)
    .map((l) => l.replace(/\s+/g, ' ').trim())
    .filter(Boolean);
  const out: ParsedReceipt = { items: [], date: findDate(text) };

  out.merchant = lines.slice(0, 5).find((l) => (l.match(/[a-záéíóúñ]/gi)?.length ?? 0) >= 3 && !/\d{3,}/.test(l) && !NOT_ITEM.test(l));

  let afterTotal = false;
  for (const line of lines) {
    const prices = line.match(PRICE);
    if (!prices) continue;
    const last = priceToCents(prices[prices.length - 1]);
    if (last == null) continue;
    if (TOTAL.test(line) && !SUBTOTAL.test(line)) {
      if (out.total == null && last > 0) out.total = last;
      afterTotal = true;
      continue;
    }
    if (afterTotal || NOT_ITEM.test(line)) continue;
    const name = cleanName(line);
    if ((name.match(/[a-záéíóúñ]/gi)?.length ?? 0) < 2) continue;
    const amount = DISCOUNT.test(name) && last > 0 ? -last : last;
    if (amount === 0) continue;
    out.items.push({ name: name.slice(0, 60), amount });
  }
  return out;
}
