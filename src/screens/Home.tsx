import { useCallback, useEffect, useMemo, useState } from 'react';
import { go } from '../app/router';
import { isUnseen, useSeen } from '../app/seen';
import { useExpenses, useGroups, useSession } from '../app/store';
import { computeBalances } from '../domain/balances';
import { timeAgo } from '../domain/text';
import type { Cents, Group } from '../domain/types';
import { BottomNav, Empty, Loading, Money, TopBar } from '../ui/ui';

/** Saldo de "mí" en un grupo; cada fila se suscribe a sus gastos y reporta hacia arriba para el total. */
function useMyBalance(group: Group, uid: string): Cents | undefined {
  const expenses = useExpenses(group.id);
  return useMemo(() => {
    if (!expenses) return undefined;
    const me = group.links[uid];
    if (!me) return 0;
    return computeBalances(expenses, group.members.map((m) => m.id))[me] ?? 0;
  }, [expenses, group, uid]);
}

function GroupRow({ group, uid, seenAt, onBalance }: { group: Group; uid: string; seenAt?: number; onBalance: (id: string, v: Cents) => void }) {
  const bal = useMyBalance(group, uid);
  useEffect(() => {
    if (bal !== undefined) onBalance(group.id, bal);
  }, [bal, group.id, onBalance]);
  const unseen = isUnseen(group.lastActivity, seenAt, uid);
  const last = group.lastActivity;
  return (
    <li>
      <a className={`group-row card ${unseen ? 'unseen' : ''}`} href={`#/g/${group.id}`}>
        <span className="group-emoji">{group.emoji}</span>
        <div className="grow">
          <div className="group-name">
            {group.name}
            {unseen && <span className="dot" aria-label="Cambios nuevos" />}
          </div>
          {last && (
            <div className="sub">
              {last.actor.uid === uid ? 'Vos' : last.actor.name} · {last.title} · {timeAgo(last.at)}
            </div>
          )}
        </div>
        <div className="right">
          {bal === undefined ? (
            <span className="muted">…</span>
          ) : bal === 0 ? (
            <span className="muted small">al día</span>
          ) : (
            <>
              <span className="small muted">{bal > 0 ? 'te deben' : 'debés'}</span>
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

  const onBalance = useCallback((id: string, v: Cents) => setBalances((b) => (b[id] === v ? b : { ...b, [id]: v })), []);

  if (!groups) return <Loading />;

  const active = groups.filter((g) => !g.archived && g.name.toLowerCase().includes(q.toLowerCase()));
  const archived = groups.filter((g) => g.archived);
  // Totales por moneda (no se mezclan euros con dólares).
  const totals = new Map<string, { owed: Cents; owe: Cents }>();
  for (const g of groups) {
    const b = balances[g.id];
    if (!b || g.archived) continue;
    const t = totals.get(g.currency) ?? { owed: 0, owe: 0 };
    if (b > 0) t.owed += b;
    else t.owe += b;
    totals.set(g.currency, t);
  }

  return (
    <>
      <TopBar actions={<span className="hello">Hola, {session.name.split(' ')[0]}</span>} />
      <main className="page">
        {totals.size > 0 && (
          <section className="summary card">
            {[...totals.entries()].map(([cur, t]) => (
              <div key={cur} className="summary-row">
                <div>
                  <div className="small muted">Te deben</div>
                  <Money cents={t.owed} currency={cur} tone />
                </div>
                <div>
                  <div className="small muted">Debés</div>
                  <Money cents={t.owe} currency={cur} tone />
                </div>
                <div>
                  <div className="small muted">Neto</div>
                  <Money cents={t.owed + t.owe} currency={cur} tone signed />
                </div>
              </div>
            ))}
          </section>
        )}

        {groups.length > 4 && <input className="search" placeholder="Buscar grupo…" value={q} onChange={(e) => setQ(e.target.value)} />}

        {groups.length === 0 ? (
          <Empty icon="◎" title="Todavía no tenés grupos">
            Creá uno para un viaje, la casa o una salida, o abrí el link de invitación que te pasaron.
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
              {showArchived ? 'Ocultar' : 'Ver'} archivados ({archived.length})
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
      <button className="fab" onClick={() => go('/new')} aria-label="Nuevo grupo">
        + <span>Nuevo grupo</span>
      </button>
      <BottomNav active="groups" />
    </>
  );
}
