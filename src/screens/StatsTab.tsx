import { useMemo, useState } from 'react';
import { categoryName } from '../domain/categories';
import { formatMoney } from '../domain/money';
import { periodRange, spendingStats, type Period } from '../domain/stats';
import { formatMonth, todayIso } from '../domain/text';
import type { Expense, Group } from '../domain/types';
import { t } from '../i18n/i18n';
import { Avatar, Empty, Money, Segmented } from '../ui/ui';

/** Dónde se va la plata: por categoría, por mes, quién pagó y en qué se gasta más. */
export function StatsTab({ group, expenses, me }: { group: Group; expenses: Expense[]; me?: string }) {
  const solo = group.members.length === 1;
  const [period, setPeriod] = useState<Period>('month');
  // En grupos compartidos se puede mirar solo "mi parte" de cada gasto.
  const [scope, setScope] = useState<'group' | 'mine'>('group');
  const mine = !solo && scope === 'mine' && !!me;
  const today = todayIso();
  const range = periodRange(period, today);
  const s = useMemo(() => spendingStats(expenses, { ...range, me: mine ? me : undefined }), [expenses, range.from, range.to, mine, me]);
  const name = (id: string) => group.members.find((m) => m.id === id)?.name ?? '?';
  const cur = group.currency;
  const maxCat = Math.max(1, ...s.byCategory.map((c) => c.amount));
  const maxMonth = Math.max(1, ...s.byMonth.map((m) => m.amount));
  const maxPayer = Math.max(1, ...s.byPayer.map((p) => p.amount));
  const monthsWithData = s.byMonth.filter((m) => m.amount > 0).length;
  const avg = monthsWithData ? Math.round(s.byMonth.reduce((a, m) => a + m.amount, 0) / monthsWithData) : 0;

  return (
    <>
      {!solo && me && (
        <Segmented<'group' | 'mine'>
          value={scope}
          onChange={setScope}
          options={[
            ['group', t('Todo el grupo')],
            ['mine', t('Solo mi parte')],
          ]}
        />
      )}
      <div className="chips period">
        {(
          [
            ['month', t('Este mes')],
            ['lastMonth', t('Mes pasado')],
            ['year', t('Este año')],
            ['all', t('Todo')],
          ] as [Period, string][]
        ).map(([p, label]) => (
          <button key={p} className={`chip ${p === period ? 'on' : ''}`} onClick={() => setPeriod(p)}>
            {label}
          </button>
        ))}
      </div>

      <section className="stats">
        <div>
          <div className="small muted">{mine ? t('Mi gasto') : t('Gastado')}</div>
          <Money cents={s.total} currency={cur} />
        </div>
        <div>
          <div className="small muted">{t('Gastos')}</div>
          <span className="money">{s.count}</span>
        </div>
        <div>
          <div className="small muted">{t('Promedio por mes')}</div>
          <Money cents={avg} currency={cur} />
        </div>
      </section>

      {!s.count ? (
        <Empty icon="📊" title={t('Sin gastos en este período')}>
          {t('Probá con otro período o cargá gastos para ver en qué se va la plata.')}
        </Empty>
      ) : (
        <>
          <h4 className="day">{t('Por categoría')}</h4>
          <ul className="list">
            {s.byCategory.map((c) => (
              <li key={c.emoji} className="card stat-row">
                <span className="cat">{c.emoji}</span>
                <div className="grow">
                  <div className="stat-line">
                    <span>
                      {t(categoryName(c.emoji))} <span className="muted small">· {c.count}</span>
                    </span>
                    <span>
                      <Money cents={c.amount} currency={cur} /> <span className="muted small">{Math.round((c.amount / s.total) * 100)}%</span>
                    </span>
                  </div>
                  <div className="bar">
                    <span className="accent" style={{ width: `${(c.amount / maxCat) * 100}%` }} />
                  </div>
                </div>
              </li>
            ))}
          </ul>

          <h4 className="day">{t('En qué se gasta más')}</h4>
          <ul className="list">
            {s.top.map((x) => (
              <li key={x.title} className="card stat-row">
                <span className="cat">{x.category}</span>
                <span className="grow">
                  {x.title} <span className="muted small">×{x.count}</span>
                </span>
                <Money cents={x.amount} currency={cur} />
              </li>
            ))}
          </ul>

          {!mine && !solo && s.byPayer.length > 0 && (
            <>
              <h4 className="day">{t('Quién puso la plata')}</h4>
              <ul className="list">
                {s.byPayer.map((p) => (
                  <li key={p.id} className="card balance-row">
                    <Avatar name={name(p.id)} />
                    <div className="grow">
                      <div className="stat-line">
                        <span>{p.id === me ? t('Vos') : name(p.id)}</span>
                        <Money cents={p.amount} currency={cur} />
                      </div>
                      <div className="bar">
                        <span className="pos" style={{ width: `${(p.amount / maxPayer) * 100}%` }} />
                      </div>
                    </div>
                  </li>
                ))}
              </ul>
            </>
          )}
        </>
      )}

      <h4 className="day">{t('Últimos 6 meses')}</h4>
      <div className="card months">
        {s.byMonth.map((m) => (
          <div key={m.month} className="month-col" title={formatMoney(m.amount, cur)}>
            <span className="month-val">{m.amount ? formatMoney(m.amount, cur).replace(/[,.]00(?=\D*$)/, '') : ''}</span>
            <div className="month-bar">
              <span style={{ height: `${(m.amount / maxMonth) * 100}%` }} />
            </div>
            <span className="month-label">{formatMonth(m.month)}</span>
          </div>
        ))}
      </div>
    </>
  );
}
