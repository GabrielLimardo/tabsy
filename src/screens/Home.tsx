import { useCallback, useEffect, useMemo, useState } from 'react';
import { go } from '../app/router';
import { isUnseen, useSeen } from '../app/seen';
import { useExpenses, useGroups, useSession } from '../app/store';
import { computeBalances } from '../domain/balances';
import { timeAgo, todayIso } from '../domain/text';
import { t } from '../i18n/i18n';
import { useInstall } from '../app/install';
import type { Cents, Group } from '../domain/types';
import { BottomNav, Empty, Loading, Money, TopBar } from '../ui/ui';

/** Saldo de "mí" en un grupo; cada fila se suscribe a sus gastos y reporta hacia arriba para el total. */
function useMyBalance(group: Group, uid: string): Cents | undefined {
  const expenses = useExpenses(group.id);
  return useMemo(() => {
    if (!expenses) return undefined;
    const me = group.links[uid];
    if (!me) return 0;
    return computeBalances(expenses, group.members.map((m) => m.id), todayIso())[me] ?? 0;
  }, [expenses, group, uid]);
}

function GroupRow({ group, uid, seenAt, onBalance }: { group: Group; uid: string; seenAt?: number; onBalance: (id: string, v: Cents) => void }) {
  const bal = useMyBalance(group, uid);
  useEffect(() => {
    if (bal !== undefined) onBalance(group.id, bal);
  }, [bal, group.id, onBalance]);
  const unseen = isUnseen(group.lastActivity, seenAt, uid);
  const solo = group.members.length === 1;
  const last = group.lastActivity;
  return (
    <li>
      <a className={`group-row card ${unseen ? 'unseen' : ''}`} href={`#/g/${group.id}`}>
        <span className="group-emoji">{group.emoji}</span>
        <div className="grow">
          <div className="group-name">
            {group.name}
            {unseen && <span className="dot" aria-label={t('Cambios nuevos')} />}
          </div>
          {last && (
            <div className="sub">
              {last.actor.uid === uid ? t('Vos') : last.actor.name} · {last.title} · {timeAgo(last.at)}
            </div>
          )}
        </div>
        <div className="right">
          {solo ? (
            <span className="muted small">{t('personal')}</span>
          ) : bal === undefined ? (
            <span className="muted">…</span>
          ) : bal === 0 ? (
            <span className="muted small">{t('al día')}</span>
          ) : (
            <>
              <span className="small muted">{bal > 0 ? t('te deben') : t('debés')}</span>
              <Money cents={bal} currency={group.currency} tone />
            </>
          )}
        </div>
      </a>
    </li>
  );
}

export function Home() {
  const session = useSession();
  const groups = useGroups();
  const seen = useSeen();
  const [balances, setBalances] = useState<Record<string, Cents>>({});
  const [showArchived, setShowArchived] = useState(false);
  const [q, setQ] = useState('');

  const inst = useInstall();
  const [hideInstall, setHideInstall] = useState(() => localStorage.getItem('cc:hideInstall') === '1');
  const onBalance = useCallback((id: string, v: Cents) => setBalances((b) => (b[id] === v ? b : { ...b, [id]: v })), []);

  if (!groups) return <Loading />;

  const active = groups.filter((g) => !g.archived && g.name.toLowerCase().includes(q.toLowerCase()));
  const archived = groups.filter((g) => g.archived);
  // Totales por moneda (no se mezclan euros con dólares).
  const totals = new Map<string, { owed: Cents; owe: Cents }>();
  for (const g of groups) {
    const b = balances[g.id];
    if (!b || g.archived || g.members.length === 1) continue;
    const tot = totals.get(g.currency) ?? { owed: 0, owe: 0 };
    if (b > 0) tot.owed += b;
    else tot.owe += b;
    totals.set(g.currency, tot);
  }

  return (
    <>
      <TopBar actions={<span className="hello">{t('Hola, {name}', { name: session.name.split(' ')[0] })}</span>} />
      <main className="page">
        {inst.available && !hideInstall && (
          <section className="card install-card">
            <span className="install-icon">📲</span>
            <div className="grow">
              <b>{t('Instalá la app')}</b>
              <div className="muted small">{t('Queda en tu pantalla de inicio y se abre como una app más.')}</div>
            </div>
            <button className="btn primary" onClick={() => inst.install()}>
              {t('Instalar')}
            </button>
            <button
              className="icon-btn"
              aria-label={t('Cerrar')}
              onClick={() => {
                localStorage.setItem('cc:hideInstall', '1');
                setHideInstall(true);
              }}
            >
              ✕
            </button>
          </section>
        )}
        {totals.size > 0 && (
          <section className="summary card">
            {[...totals.entries()].map(([cur, tot]) => (
              <div key={cur} className="summary-row">
                <div>
                  <div className="small muted">{t('Te deben')}</div>
                  <Money cents={tot.owed} currency={cur} tone />
                </div>
                <div>
                  <div className="small muted">{t('Debés')}</div>
                  <Money cents={tot.owe} currency={cur} tone />
                </div>
                <div>
                  <div className="small muted">{t('Neto')}</div>
                  <Money cents={tot.owed + tot.owe} currency={cur} tone signed />
                </div>
              </div>
            ))}
          </section>
        )}

        {groups.length > 4 && <input className="search" placeholder={t('Buscar grupo…')} value={q} onChange={(e) => setQ(e.target.value)} />}

        {groups.length === 0 ? (
          <Empty icon="◎" title={t('Todavía no tenés grupos')}>
            {t('Creá uno para un viaje, la casa o una salida (o solo para tus gastos), o abrí el link de invitación que te pasaron.')}
          </Empty>
        ) : (
          <ul className="list">
            {active.map((g) => (
              <GroupRow key={g.id} group={g} uid={session.uid} seenAt={seen[g.id]} onBalance={onBalance} />
            ))}
          </ul>
        )}

        {archived.length > 0 && (
          <>
            <button className="link-btn" onClick={() => setShowArchived(!showArchived)}>
              {showArchived ? t('Ocultar archivados ({n})', { n: archived.length }) : t('Ver archivados ({n})', { n: archived.length })}
            </button>
            {showArchived && (
              <ul className="list archived">
                {archived.map((g) => (
                  <GroupRow key={g.id} group={g} uid={session.uid} seenAt={seen[g.id]} onBalance={onBalance} />
                ))}
              </ul>
            )}
          </>
        )}
      </main>
      <button className="fab" onClick={() => go('/new')} aria-label={t('Nuevo grupo')}>
        + <span>{t('Nuevo grupo')}</span>
      </button>
      <BottomNav active="groups" />
    </>
  );
}
