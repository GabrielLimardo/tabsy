import { OTHER, guessCategory } from './categories';
import type { Cents, ExpenseKind } from './types';

/** CSV con comillas, comas o punto y coma (se detecta por la primera línea). */
export function parseCsv(text: string): string[][] {
  const src = text.replace(/^\uFEFF/, '');
  const first = src.split(/\r?\n/, 1)[0] ?? '';
  const sep = (first.match(/;/g)?.length ?? 0) > (first.match(/,/g)?.length ?? 0) ? ';' : ',';
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let quoted = false;
  for (let i = 0; i < src.length; i++) {
    const c = src[i];
    if (quoted) {
      if (c === '"' && src[i + 1] === '"') {
        cell += '"';
        i++;
      } else if (c === '"') quoted = false;
      else cell += c;
    } else if (c === '"') quoted = true;
    else if (c === sep) {
      row.push(cell);
      cell = '';
    } else if (c === '\n' || c === '\r') {
      if (c === '\r' && src[i + 1] === '\n') i++;
      row.push(cell);
      rows.push(row);
      row = [];
      cell = '';
    } else cell += c;
  }
  if (cell || row.length) {
    row.push(cell);
    rows.push(row);
  }
  return rows.filter((r) => r.some((x) => x.trim()));
}

export interface ImportedExpense {
  kind: ExpenseKind;
  date: string;
  title: string;
  category: string;
  amount: Cents;
  /** Por nombre de persona. */
  payers: Record<string, Cents>;
  split: Record<string, Cents>;
}

export interface ImportResult {
  source: 'splitwise';
  currency: string;
  people: string[];
  expenses: ImportedExpense[];
  /** Filas que no se pudieron leer o están en otra moneda. */
  skipped: number;
}

/** "12.50" / "-12.50" → céntimos (Splitwise usa punto decimal). */
const cents = (s: string): number | null => {
  const v = s.trim().replace(/\s/g, '');
  if (!/^-?\d+(\.\d+)?$/.test(v)) return null;
  return Math.round(Number(v) * 100);
};

/** "2026-12-01" o "12/01/2026" (mes/día/año, como exporta Splitwise en inglés) → YYYY-MM-DD. */
function isoDate(s: string): string | null {
  const v = s.trim();
  if (/^\d{4}-\d{2}-\d{2}/.test(v)) return v.slice(0, 10);
  const m = v.match(/^(\d{1,2})\/(\d{1,2})\/(\d{2,4})$/);
  if (!m) return null;
  const y = m[3].length === 2 ? `20${m[3]}` : m[3];
  return `${y}-${m[1].padStart(2, '0')}-${m[2].padStart(2, '0')}`;
}

/**
 * Lee el "Exportar como hoja de cálculo" de un grupo de Splitwise: Date, Description, Category, Cost,
 * Currency y una columna por persona con (lo que pagó − lo que le tocaba). Con eso se arma cada gasto
 * de forma que los saldos queden exactamente iguales: si pagó una sola persona, pagó el total y el resto
 * es el reparto; si pagaron varias, se anota lo que puso de más cada una. "Payment" son pagos entre ustedes.
 */
export function parseSplitwise(text: string): ImportResult {
  const rows = parseCsv(text);
  const head = rows[0]?.map((h) => h.trim()) ?? [];
  const idx = (name: string) => head.findIndex((h) => h.toLowerCase() === name);
  const [iDate, iDesc, iCat, iCost, iCur] = ['date', 'description', 'category', 'cost', 'currency'].map(idx);
  if ([iDate, iDesc, iCost, iCur].some((i) => i < 0)) throw new Error('Ese archivo no parece una exportación de Splitwise.');
  const firstPerson = Math.max(iDate, iDesc, iCat, iCost, iCur) + 1;
  const people = head.slice(firstPerson).filter(Boolean);
  if (!people.length) throw new Error('Ese archivo no parece una exportación de Splitwise.');

  const body = rows.slice(1).filter((r) => !/total balance/i.test(r[iDesc] ?? '') && (r[iDate] ?? '').trim());
  const byCur = new Map<string, number>();
  for (const r of body) byCur.set(r[iCur]?.trim().toUpperCase(), (byCur.get(r[iCur]?.trim().toUpperCase()) ?? 0) + 1);
  const currency = [...byCur.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? 'EUR';

  const expenses: ImportedExpense[] = [];
  let skipped = 0;
  for (const r of body) {
    const date = isoDate(r[iDate] ?? '');
    const cost = cents(r[iCost] ?? '');
    const cur = r[iCur]?.trim().toUpperCase();
    const nets = people.map((p, k) => [p, cents(r[firstPerson + k] ?? '0') ?? 0] as const).filter(([, v]) => v !== 0);
    if (!date || cost == null || cost <= 0 || cur !== currency || !nets.length || nets.reduce((a, [, v]) => a + v, 0) !== 0) {
      skipped++;
      continue;
    }
    const title = (r[iDesc] ?? '').trim() || 'Gasto';
    const catName = iCat >= 0 ? (r[iCat] ?? '').trim() : '';
    const pos = nets.filter(([, v]) => v > 0);
    const neg = nets.filter(([, v]) => v < 0);
    if (/^payment$/i.test(catName) && pos.length === 1 && neg.length === 1) {
      // Pago entre dos: quien aparece en positivo es quien pagó.
      const amount = pos[0][1];
      expenses.push({ kind: 'transfer', date, title, category: '⇄', amount, payers: { [pos[0][0]]: amount }, split: { [neg[0][0]]: amount } });
      continue;
    }
    const category = guessCategory(`${catName} ${title}`) ?? OTHER;
    if (pos.length === 1) {
      const [payer, net] = pos[0];
      const split: Record<string, Cents> = Object.fromEntries(neg.map(([p, v]) => [p, -v]));
      if (cost - net > 0) split[payer] = cost - net;
      expenses.push({ kind: 'expense', date, title, category, amount: cost, payers: { [payer]: cost }, split });
    } else {
      // Varios pagadores: se conserva el saldo de cada uno (lo que puso de más / de menos).
      const amount = pos.reduce((a, [, v]) => a + v, 0);
      expenses.push({ kind: 'expense', date, title, category, amount, payers: Object.fromEntries(pos), split: Object.fromEntries(neg.map(([p, v]) => [p, -v])) });
    }
  }
  return { source: 'splitwise', currency: /^[A-Z]{3}$/.test(currency) ? currency : 'EUR', people, expenses, skipped };
}
