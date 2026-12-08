import { allocate } from './money';
import type { Cents, ReceiptItem } from './types';

/**
 * Cuánto le toca a cada uno según los productos del ticket: cada producto se reparte en partes
 * iguales entre quienes lo marcaron (vacío = entre todos). Si el gasto se cambió a otra moneda,
 * `total` es el importe ya convertido y se reparte en proporción, sin perder céntimos.
 */
export function splitByItems(items: ReceiptItem[], memberIds: string[], total?: Cents): Record<string, Cents> {
  const out: Record<string, Cents> = {};
  for (const it of items) {
    const who = it.who.filter((id) => memberIds.includes(id));
    const share = allocate(it.amount, Object.fromEntries((who.length ? who : memberIds).map((id) => [id, 1])));
    for (const [id, v] of Object.entries(share)) out[id] = (out[id] ?? 0) + v;
  }
  if (total == null) return out;
  const sum = Object.values(out).reduce((a, b) => a + b, 0);
  if (sum === total || sum <= 0) return out;
  return allocate(total, out);
}

export const itemsTotal = (items: ReceiptItem[]): Cents => items.reduce((a, it) => a + it.amount, 0);
