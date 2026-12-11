import { useMemo, useState } from 'react';
import { categoryName } from '../domain/categories';
import { formatMoney } from '../domain/money';
import { periodRange, spendingStats, yearCompare, type Period } from '../domain/stats';
import { usePlus } from '../app/plus';
import { go } from '../app/router';
import { formatMonth, todayIso } from '../domain/text';
import type { Expense, Group } from '../domain/types';
import { t } from '../i18n/i18n';
import { BudgetBar } from '../ui/BudgetBar';
import { categoryBudgetStatus } from '../domain/categoryBudget';
import { monthReport } from '../domain/report';
import { formatMonthLong } from '../domain/text';
import { Empty, MemberAvatar, Money, Segmented } from '../ui/ui';

/** Dónde se va el dinero: por categoría, por mes, quién pagó y en qué se gasta más. */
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
      {(solo || mine) && <MonthReportCard expenses={expenses} me={mine ? me : undefined} categories={group.categories} currency={cur} />}
      {group.budget && scope === 'group' ? <BudgetBar budget={group.budget} spent={spendingStats(expenses, { to: todayIso() }).total} currency={group.currency} /> : null}
      <CategoryBudgets group={group} expenses={expenses} />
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
          {t('Prueba con otro período o carga gastos para ver en qué se va el dinero.')}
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
                      {t(categoryName(c.emoji, group.categories))} <span className="muted small">· {c.count}</span>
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
              <h4 className="day">{t('Quién puso el dinero')}</h4>
              <ul className="list">
                {s.byPayer.map((p) => (
                  <li key={p.id} className="card balance-row">
                    <MemberAvatar member={group.members.find((m) => m.id === p.id)} name={name(p.id)} />
                    <div className="grow">
                      <div className="stat-line">
                        <span>{p.id === me ? t('Tú') : name(p.id)}</span>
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

      <YearCompareCard expenses={expenses} me={mine ? me : undefined} categories={group.categories} currency={cur} />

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

/** Tabsy+: este año contra el anterior. Sin Tabsy+ se ve una muestra de qué trae. */
function YearCompareCard({ expenses, me, categories, currency }: { expenses: Expense[]; me?: string; categories: Group['categories']; currency: string }) {
  const { plus } = usePlus();
  const today = todayIso();
  const y = useMemo(() => yearCompare(expenses, today, me), [expenses, today, me]);
  if (!plus)
    return (
      <button className="card plus-teaser" onClick={() => go('/profile')}>
        📈 <span className="grow">{t('Compara este año con el anterior, mes a mes, con Tabsy+')}</span> <span className="badge">Tabsy+</span>
      </button>
    );
  if (!y.toDate && !y.prevToDate && y.months.every((m) => !m.prev)) return null;
  const max = Math.max(1, ...y.months.flatMap((m) => [m.now ?? 0, m.prev]));
  const diff = y.prevToDate ? Math.round(((y.toDate - y.prevToDate) / y.prevToDate) * 100) : null;
  const ym = (m: number) => `${y.year}-${String(m).padStart(2, '0')}`;
  return (
    <section className="card year-compare">
      <h4>
        📈 {t('{y} contra {p}', { y: y.year, p: y.year - 1 })} <span className="badge">Tabsy+</span>
      </h4>
      <p className="small">
        {t('Este año llevas {a}; el año pasado a esta altura, {b}.', { a: formatMoney(y.toDate, currency), b: formatMoney(y.prevToDate, currency) })}{' '}
        {diff !== null && diff !== 0 && <strong className={diff > 0 ? 'neg' : 'pos'}>{diff > 0 ? t('{p} % más', { p: diff }) : t('{p} % menos', { p: -diff })}</strong>}
      </p>
      <div className="yc-chart" role="img" aria-label={t('Gasto por mes, este año y el anterior')}>
        {y.months.map((m) => (
          <div key={m.month} className="yc-col" title={`${formatMonth(ym(m.month))}: ${formatMoney(m.now ?? 0, currency)} / ${formatMoney(m.prev, currency)}`}>
            <div className="yc-bars">
              <span className="prev" style={{ height: `${(m.prev / max) * 100}%` }} />
              <span className="now" style={{ height: `${((m.now ?? 0) / max) * 100}%` }} />
            </div>
            <span className="month-label">{formatMonth(ym(m.month)).slice(0, 1)}</span>
          </div>
        ))}
      </div>
      <div className="yc-legend small muted">
        <span><i className="now" /> {y.year}</span>
        <span><i className="prev" /> {y.year - 1}</span>
      </div>
      {y.movers.length > 0 && (
        <ul className="yc-movers small">
          {y.movers.map((c) => (
            <li key={c.emoji}>
              {c.emoji} {t(categoryName(c.emoji, categories))}: {formatMoney(c.prev, currency)} → <strong>{formatMoney(c.now, currency)}</strong>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

/** "Este mes gastaste 12 % más que el mes pasado a esta altura, sobre todo en…" (grupos "solo yo" o "mi parte"). */
function MonthReportCard({ expenses, me, categories, currency }: { expenses: Expense[]; me?: string; categories: Group['categories']; currency: string }) {
  const today = todayIso();
  const r = useMemo(() => monthReport(expenses, today, me), [expenses, today, me]);
  if (!r.now && !r.before) return null;
  const prevMonth = (() => {
    const [y, m] = r.month.split('-').map(Number);
    return m === 1 ? `${y - 1}-12` : `${y}-${String(m - 1).padStart(2, '0')}`;
  })();
  const pctText = (p: number) => (p > 0 ? t('{p} % más', { p }) : p < 0 ? t('{p} % menos', { p: -p }) : t('lo mismo'));
  return (
    <section className="card month-report">
      <div className="small muted">{t('{month} hasta hoy', { month: formatMonthLong(r.month) })}</div>
      <div className="report-total">
        <Money cents={r.now} currency={currency} />
        {r.pct !== null && (
          <span className={`report-pct ${r.pct > 0 ? 'neg' : r.pct < 0 ? 'pos' : 'muted'}`}>
            {r.pct > 0 ? '▲' : r.pct < 0 ? '▼' : '='} {pctText(r.pct)}
          </span>
        )}
      </div>
      <div className="small muted">{t('que en {month} a esta altura ({amount})', { month: formatMonthLong(prevMonth), amount: formatMoney(r.before, currency) })}</div>
      {r.changes.slice(0, 3).map((c) => (
        <div key={c.emoji} className="report-row small">
          <span className="grow">
            {c.emoji} {t(categoryName(c.emoji, categories))}
          </span>
          <span className={c.now > c.before ? 'neg' : 'pos'}>
            {c.pct === null ? t('nuevo este mes') : pctText(c.pct)} · {formatMoney(c.now, currency)}
          </span>
        </div>
      ))}
    </section>
  );
}

/** Presupuesto del mes por categoría: verde, amarillo desde el 80 % y rojo al pasarse. */
function CategoryBudgets({ group, expenses }: { group: Group; expenses: Expense[] }) {
  const today = todayIso();
  const rows = categoryBudgetStatus(expenses, group.categoryBudgets, today.slice(0, 7), today);
  if (!rows.length) return null;
  return (
    <section className="budget-cats">
      <h4 className="day">{t('Presupuesto de {month}', { month: formatMonthLong(today.slice(0, 7)) })}</h4>
      <ul className="list">
        {rows.map((r) => {
          const tone = r.pct > 100 ? 'neg' : r.pct >= 80 ? 'warn' : 'pos';
          return (
            <li key={r.emoji} className="card stat-row">
              <span className="cat">{r.emoji}</span>
              <div className="grow">
                <div className="stat-line">
                  <span>{t(categoryName(r.emoji, group.categories))}</span>
                  <span className={`small ${tone === 'neg' ? 'neg' : ''}`}>
                    {formatMoney(r.spent, group.currency)} / {formatMoney(r.budget, group.currency)} · {r.pct}%
                  </span>
                </div>
                <div className="bar">
                  <span className={tone} style={{ width: `${Math.min(100, r.pct)}%` }} />
                </div>
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
