import { useState } from 'react';
import { formatMoney, parseAmount } from '../domain/money';
import { itemsTotal, splitByItems } from '../domain/receipt';
import type { Member, ReceiptItem } from '../domain/types';
import { t } from '../i18n/i18n';

const centsToText = (c: number) => (c / 100).toFixed(2).replace('.', ',');

interface Row {
  name: string;
  amount: string;
  who: string[];
}

/**
 * Hoja para repartir un ticket por productos: a cada producto se le marcan las personas que lo
 * consumieron (ninguna marcada = entre todos). Viene precargada si se escaneó la foto del ticket.
 */
export function ItemsSheet({
  items,
  members,
  currency,
  onApply,
  onClose,
}: {
  items: ReceiptItem[];
  members: Member[];
  currency: string;
  onApply: (items: ReceiptItem[]) => void;
  onClose: () => void;
}) {
  const [rows, setRows] = useState<Row[]>(() =>
    items.length ? items.map((i) => ({ name: i.name, amount: centsToText(i.amount), who: i.who })) : [{ name: '', amount: '', who: [] }],
  );
  const shared = members.length > 1;
  const parsed: ReceiptItem[] = rows
    .map((r) => ({ name: r.name.trim(), amount: parseAmount(r.amount) ?? 0, who: r.who }))
    .filter((r) => r.amount !== 0);
  const total = itemsTotal(parsed);
  const per = shared ? splitByItems(parsed, members.map((m) => m.id)) : {};

  const set = (i: number, patch: Partial<Row>) => setRows(rows.map((r, j) => (j === i ? { ...r, ...patch } : r)));
  const toggle = (i: number, id: string) => {
    const who = rows[i].who.includes(id) ? rows[i].who.filter((x) => x !== id) : [...rows[i].who, id];
    set(i, { who: who.length === members.length ? [] : who });
  };

  return (
    <>
      <div className="sheet-backdrop" onClick={onClose} />
      <div className="sheet items-sheet" role="dialog" aria-label={t('Productos del ticket')}>
        <div className="sheet-grip" />
        <h3>{t('Productos del ticket')}</h3>
        {shared && <p className="muted small">{t('Marca quién se llevó cada cosa. Sin marcar, se reparte entre todos.')}</p>}
        <div className="items-list">
          {rows.map((r, i) => (
            <div key={i} className="item-row">
              <div className="item-main">
                <input className="grow" value={r.name} placeholder={t('Producto')} onChange={(e) => set(i, { name: e.target.value })} />
                <input
                  className="item-amount"
                  inputMode="decimal"
                  placeholder="0,00"
                  value={r.amount}
                  onChange={(e) => set(i, { amount: e.target.value })}
                />
                <button type="button" className="icon-btn small-x" aria-label={t('Quitar')} onClick={() => setRows(rows.filter((_, j) => j !== i))}>
                  ✕
                </button>
              </div>
              {shared && (
                <div className="chips tight">
                  <button type="button" className={`chip ${r.who.length === 0 ? 'on' : ''}`} onClick={() => set(i, { who: [] })}>
                    {t('Todos')}
                  </button>
                  {members.map((m) => (
                    <button type="button" key={m.id} className={`chip ${r.who.includes(m.id) ? 'on' : ''}`} onClick={() => toggle(i, m.id)}>
                      {m.name}
                    </button>
                  ))}
                </div>
              )}
            </div>
          ))}
        </div>
        <button type="button" className="link-btn" onClick={() => setRows([...rows, { name: '', amount: '', who: [] }])}>
          + {t('Agregar producto')}
        </button>
        <div className="items-total">
          <span className="grow">{t('Total')}</span>
          <b className="money">{formatMoney(total, currency)}</b>
        </div>
        {shared && total > 0 && (
          <div className="fchips">
            {members.map((m) => (
              <span key={m.id} className="fchip">
                {m.name} <b className="money">{formatMoney(per[m.id] ?? 0, currency)}</b>
              </span>
            ))}
          </div>
        )}
        <div className="row">
          <button type="button" className="btn ghost grow" onClick={onClose}>
            {t('Cancelar')}
          </button>
          <button type="button" className="btn primary grow" disabled={!parsed.length} onClick={() => onApply(parsed)}>
            {t('Usar estos productos')}
          </button>
        </div>
      </div>
    </>
  );
}
