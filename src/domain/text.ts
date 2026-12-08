import { locale, t } from '../i18n/i18n';
import type { Expense } from './types';

/** "hace 5 min", "ayer 18:40", "12 nov" — para el feed de actividad. */
export function timeAgo(at: number, now = Date.now()): string {
  const diff = Math.max(0, now - at);
  const min = Math.floor(diff / 60_000);
  if (min < 1) return t('ahora');
  if (min < 60) return t('hace {n} min', { n: min });
  const h = Math.floor(min / 60);
  if (h < 24 && new Date(at).getDate() === new Date(now).getDate()) return t('hace {n} h', { n: h });
  const d = new Date(at);
  const hm = d.toLocaleTimeString(locale(), { hour: '2-digit', minute: '2-digit' });
  const yesterday = new Date(now);
  yesterday.setDate(yesterday.getDate() - 1);
  if (d.toDateString() === yesterday.toDateString()) return t('ayer {hm}', { hm });
  const sameYear = d.getFullYear() === new Date(now).getFullYear();
  return d.toLocaleDateString(locale(), { day: 'numeric', month: 'short', ...(sameYear ? {} : { year: 'numeric' }) });
}

export function formatDay(isoDate: string): string {
  const [y, m, d] = isoDate.split('-').map(Number);
  return new Date(y, m - 1, d).toLocaleDateString(locale(), { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
}

/** "15 dic" (o "15 dic 2027" si es de otro año). */
export function formatShortDay(isoDate: string, now = new Date()): string {
  const [y, m, d] = isoDate.split('-').map(Number);
  return new Date(y, m - 1, d).toLocaleDateString(locale(), { day: 'numeric', month: 'short', ...(y === now.getFullYear() ? {} : { year: 'numeric' }) });
}

/** "dic 2026" para un mes "2026-12". */
export function formatMonth(ym: string): string {
  const [y, m] = ym.split('-').map(Number);
  return new Date(y, m - 1, 1).toLocaleDateString(locale(), { month: 'short', year: '2-digit' });
}

export function todayIso(now = new Date()): string {
  const p = (n: number) => String(n).padStart(2, '0');
  return `${now.getFullYear()}-${p(now.getMonth() + 1)}-${p(now.getDate())}`;
}

const normalize = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();

/**
 * Títulos ya usados en el grupo que empiezan o contienen lo escrito, los más usados primero.
 * Evita errores tipo "Trasnfer" y deja reusar categoría e importe habitual.
 */
export function suggestTitles(expenses: Expense[], typed: string, limit = 5): { title: string; category: string; count: number }[] {
  const q = normalize(typed);
  if (!q) return [];
  const byTitle = new Map<string, { title: string; category: string; count: number; last: number }>();
  for (const e of expenses) {
    if (e.deleted) continue;
    const key = normalize(e.title);
    const cur = byTitle.get(key);
    if (cur) {
      cur.count++;
      if (e.createdAt > cur.last) Object.assign(cur, { title: e.title, category: e.category, last: e.createdAt });
    } else byTitle.set(key, { title: e.title, category: e.category, count: 1, last: e.createdAt });
  }
  return [...byTitle.entries()]
    .filter(([k]) => k !== q && (k.startsWith(q) || k.includes(q)))
    .sort(([ka, a], [kb, b]) => Number(kb.startsWith(q)) - Number(ka.startsWith(q)) || b.count - a.count || b.last - a.last)
    .slice(0, limit)
    .map(([, v]) => ({ title: v.title, category: v.category, count: v.count }));
}

export function csvEscape(v: string | number): string {
  const s = String(v);
  return /[",\n;]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

/** "diciembre de 2026" para "2026-12". */
export function formatMonthLong(ym: string): string {
  const [y, m] = ym.split('-').map(Number);
  return new Date(y, m - 1, 1).toLocaleDateString(locale(), { month: 'long', year: 'numeric' });
}

/** "YYYY-MM" de hace `n` meses respecto de la fecha ISO dada. */
export function monthsAgo(isoDate: string, n: number): string {
  const [y, m] = isoDate.split('-').map(Number);
  const d = new Date(y, m - 1 - n, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}
