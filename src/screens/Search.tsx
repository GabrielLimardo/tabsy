import { useMemo, useState } from 'react';
import { useAllExpenses, useGroups } from '../app/store';
import { searchExpenses } from '../domain/search';
import { formatDay } from '../domain/text';
import { t } from '../i18n/i18n';
import { Empty, Loading, Money, TopBar } from '../ui/ui';

/** Buscar gastos en todos los grupos a la vez (también los archivados). */
export function Search() {
  const groups = useGroups();
  const ids = useMemo(() => (groups ?? []).map((g) => g.id), [groups]);
  const byGroup = useAllExpenses(ids);
  const [q, setQ] = useState('');
  const hits = useMemo(() => (groups && byGroup ? searchExpenses(groups, byGroup, q) : []), [groups, byGroup, q]);

  return (
    <>
      <TopBar onBack="/" title={t('Buscar gastos')} />
      <main className="page">
        <input
          className="search"
          type="search"
          autoFocus
          placeholder={t('Título, nota, producto, quién pagó o importe…')}
          value={q}
          onChange={(e) => setQ(e.target.value)}
          aria-label={t('Buscar gastos')}
        />
        {!groups || !byGroup ? (
          <Loading />
        ) : q.trim().length < 2 ? (
          <p className="muted small">{t('Busca en todos tus grupos, también en los archivados.')}</p>
        ) : !hits.length ? (
          <Empty icon="🔎" title={t('Sin resultados')}>
            {t('Prueba con otra palabra o con el importe, p. ej. 12,50.')}
          </Empty>
        ) : (
          <>
            <p className="muted small">{hits.length === 1 ? t('1 resultado') : t('{n} resultados', { n: hits.length })}</p>
            <ul className="list">
              {hits.map(({ group, expense: e }) => (
                <li key={`${group.id}/${e.id}`}>
                  <a className="expense-row card" href={`#/g/${group.id}/e/${e.id}`}>
                    <span className="cat">{e.category}</span>
                    <div className="grow">
                      <div className="title">{e.title}</div>
                      <div className="sub">
                        {group.emoji} {group.name} · {formatDay(e.date)}
                      </div>
                    </div>
                    <Money cents={e.kind === 'income' ? -e.amount : e.amount} currency={group.currency} />
                  </a>
                </li>
              ))}
            </ul>
          </>
        )}
      </main>
    </>
  );
}
