import { categoryName } from '../domain/categories';
import { track } from './analytics';
import { formatMoney } from '../domain/money';
import { tripSummary } from '../domain/summary';
import { csvEscape, formatDay, todayIso } from '../domain/text';
import type { Expense, Group } from '../domain/types';
import { locale, t } from '../i18n/i18n';
import { isNative, nativeShareBase64, nativeShareFile } from './native';

/** Nombre de archivo a partir del grupo ("Viaje a Roma.pdf"). */
const fileBase = (group: Group) => group.name.replace(/[^\p{L}\p{N}\- ]+/gu, '').trim() || 'tabsy';

function download(fileName: string, blob: Blob) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = fileName;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

const kindName = (e: Expense) => t(e.kind === 'expense' ? 'Gasto' : e.kind === 'income' ? 'Ingreso' : 'Transferencia');

/** Planilla para Excel (CSV con ; y BOM, como la abre Excel en español). */
export async function exportCsv(group: Group, expenses: Expense[]) {
  const name = (id: string) => group.members.find((m) => m.id === id)?.name ?? '?';
  const rows = [[t('Fecha'), t('Tipo'), t('Título'), t('Categoría'), t('Importe'), t('Pagó'), t('Creado por'), t('Editado por'), t('Última edición')]];
  for (const e of [...expenses].filter((e) => !e.deleted).sort((a, b) => a.date.localeCompare(b.date))) {
    rows.push([
      e.date,
      kindName(e),
      e.title,
      t(categoryName(e.category, group.categories)),
      (e.amount / 100).toFixed(2).replace('.', ','),
      Object.keys(e.payers).map(name).join(' + '),
      e.createdBy.name,
      e.updatedBy.name,
      new Date(e.updatedAt).toLocaleString(locale()),
    ]);
  }
  track('export_excel');
  const csv = '﻿' + rows.map((r) => r.map(csvEscape).join(';')).join('\r\n');
  const fileName = `${fileBase(group)}.csv`;
  // En el APK la descarga por blob no anda: guardamos el archivo y abrimos "Compartir".
  if (isNative()) await nativeShareFile(fileName, csv, group.name);
  else download(fileName, new Blob([csv], { type: 'text/csv;charset=utf-8' }));
}

/** Las fuentes estándar del PDF no traen emojis: se sacan para que no salgan caracteres raros. */
const plain = (s: string) => s.replace(/[^\u0000-ÿ€–—•…""'']/gu, '').replace(/\s{2,}/g, ' ').trim();

/** Resumen del viaje en PDF: totales, quién puso cuánto, cómo quedar a mano y la lista de gastos. */
export async function buildTripPdf(group: Group, expenses: Expense[], today = todayIso()) {
  const { jsPDF } = await import('jspdf');
  const s = tripSummary(group, expenses, today);
  // El signo "−" tipográfico no está en la fuente del PDF: va el guion común.
  const money = (c: number, signed = false) => formatMoney(c, group.currency, signed).replace(/\u00a0|\u202f/g, ' ').replace(/\u2212/g, '-');
  const name = (id: string) => group.members.find((m) => m.id === id)?.name ?? '?';
  const doc = new jsPDF({ unit: 'pt', format: 'a4' });
  const W = doc.internal.pageSize.getWidth();
  const H = doc.internal.pageSize.getHeight();
  const M = 48;
  let y = M;
  const need = (h: number) => {
    if (y + h > H - M) {
      doc.addPage();
      y = M;
    }
  };
  const line = (left: string, right?: string, opts: { bold?: boolean; size?: number; muted?: boolean } = {}) => {
    const size = opts.size ?? 11;
    need(size + 8);
    doc.setFont('helvetica', opts.bold ? 'bold' : 'normal').setFontSize(size).setTextColor(opts.muted ? 120 : 20);
    doc.text(plain(left), M, y, { maxWidth: right ? W - 2 * M - 110 : W - 2 * M });
    if (right) doc.text(plain(right), W - M, y, { align: 'right' });
    y += size + 8;
  };
  const section = (title: string) => {
    y += 8;
    need(40);
    doc.setDrawColor(220).line(M, y - 4, W - M, y - 4);
    y += 12;
    line(title, undefined, { bold: true, size: 13 });
  };

  line(group.name, undefined, { bold: true, size: 22 });
  if (s.from) line(s.from === s.to ? formatDay(s.from) : `${formatDay(s.from)} – ${formatDay(s.to!)}`, undefined, { muted: true });
  line(t('Gasto total'), money(s.total), { bold: true, size: 14 });
  line(t('{n} gastos', { n: s.count }), undefined, { muted: true });

  if (group.members.length > 1) {
    section(t('Por persona'));
    line(t('Persona'), `${t('Puso')}  /  ${t('Le tocaba')}  /  ${t('Saldo')}`, { muted: true, size: 9 });
    for (const p of s.people) line(p.name, `${money(p.paid)}  /  ${money(p.share)}  /  ${money(p.balance, true)}`);

    section(t('Para quedar en paz'));
    if (!s.transfers.length) line(t('Nadie le debe nada a nadie.'));
    for (const x of s.transfers) line(`${name(x.from)} ${t('le paga a')} ${name(x.to)}`, money(x.amount));
  }

  if (s.byCategory.length) {
    section(t('Por categoría'));
    for (const c of s.byCategory) line(t(categoryName(c.emoji, group.categories)), money(c.amount));
  }

  section(t('Gastos'));
  for (const e of s.expenses) {
    const who = Object.keys(e.payers).map(name).join(' + ');
    line(`${e.date.slice(8, 10)}/${e.date.slice(5, 7)}  ${e.title}${e.kind !== 'expense' ? ` (${kindName(e)})` : ''} · ${who}`, money(e.amount), { size: 10 });
  }

  y += 10;
  line(t('Hecho con Tabsy · {date}', { date: formatDay(today) }), undefined, { muted: true, size: 9 });
  return doc;
}

export async function exportPdf(group: Group, expenses: Expense[]) {
  const doc = await buildTripPdf(group, expenses);
  track('export_pdf');
  const fileName = `${fileBase(group)}.pdf`;
  if (isNative()) await nativeShareBase64(fileName, doc.output('datauristring').split(',')[1], group.name);
  else download(fileName, doc.output('blob'));
}
