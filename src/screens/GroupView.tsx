import { useEffect, useMemo, useRef, useState } from 'react';
import { actorFor, createExpense, editGroup, linkEvent } from '../data/ops';
import { go, inviteUrl, type Route } from '../app/router';
import { markSeen } from '../app/seen';
import { useActivity, useExpenses, useGroup, useSession, useStore } from '../app/store';
import { computeBalances, computeStats, settleUp } from '../domain/balances';
import { formatMoney } from '../domain/money';
import { csvEscape, formatDay, todayIso } from '../domain/text';
import type { Expense, Group } from '../domain/types';
import { ActivityList } from '../ui/ActivityList';
import { Avatar, Empty, Loading, Money, Segmented, TopBar, shareOrCopy, toast } from '../ui/ui';

type Tab = 'expenses' | 'balances' | 'activity';

export function GroupView({ id, route }: { id: string; route: Route }) {
  const group = useGroup(id);
  const expenses = useExpenses(id);
  const session = useSession();
  const tab = (route.query.get('tab') as Tab) || 'expenses';
  const setTab = (t: Tab) => go(`/g/${id}?tab=${t}`, true);

  // Lo que había visto antes de entrar: sirve para resaltar lo nuevo mientras estoy en la pantalla.
  const seenBefore = useRef<number | null>(null);
  useEffect(() => {
    if (!group) return;
    if (seenBefore.current === null) {
      seenBefore.current = JSON.parse(localStorage.getItem('cc:seen:v1') || '{}')[id] ?? 0;
    }
    markSeen(id, group.lastActivity?.at ?? Date.now());
  }, [group, id]);

  if (group === undefined || expenses === undefined) return <Loading />;
  if (group === null)
    return (
      <>
        <TopBar onBack="/" />
        <Empty icon="?" title="No encontramos este grupo">
          Puede que no tengas acceso. Pedí el link de invitación a alguien del grupo.
        </Empty>
      </>
    );

  const me = group.links[session.uid];
  return (
    <>
      <TopBar onBack="/" actions={<GroupMenu group={group} expenses={expenses} />} />
      <main className="page">
        <div className="group-head">
          <span className="group-emoji big">{group.emoji}</span>
          <h1>{group.name}</h1>
          {group.archived && <span className="badge">archivado</span>}
        </div>
        {!me && <WhoAmI group={group} />}
        <Segmented<Tab>
          value={tab}
          onChange={setTab}
          options={[
            ['expenses', 'Gastos'],
            ['balances', 'Saldos'],
            ['activity', 'Actividad'],
          ]}
        />
        {tab === 'expenses' && <ExpensesTab group={group} expenses={expenses} me={me} seenAt={seenBefore.current ?? 0} />}
        {tab === 'balances' && <BalancesTab group={group} expenses={expenses} me={me} />}
        {tab === 'activity' && <ActivityTab group={group} seenAt={seenBefore.current ?? 0} />}
      </main>
      {tab === 'expenses' && !group.archived && (
        <button className="fab" onClick={() => go(`/g/${id}/add`)} aria-label="Agregar gasto">
          + <span>Gasto</span>
        </button>
      )}
    </>
  );
}

function WhoAmI({ group }: { group: Group }) {
  const { repo } = useStore();
  const session = useSession();
  const taken = new Set(Object.entries(group.links).filter(([uid]) => uid !== session.uid).map(([, m]) => m));
  const pick = async (memberId: string) => {
    const { groupPatch, event } = linkEvent(group, { uid: session.uid, name: session.name }, memberId);
    await repo.patchGroup(group.id, groupPatch, event);
  };
  return (
    <section className="card whoami">
      <h3>¿Quién sos en este grupo?</h3>
      <p className="muted small">Así tus cambios quedan firmados con tu nombre y ves tu saldo.</p>
      <div className="chips">
        {group.members.map((m) => (
          <button key={m.id} className="chip" disabled={taken.has(m.id)} onClick={() => pick(m.id)}>
            {m.name}
            {taken.has(m.id) && ' ✓'}
          </button>
        ))}
      </div>
    </section>
  );
}

function GroupMenu({ group, expenses }: { group: Group; expenses: Expense[] }) {
  const [open, setOpen] = useState(false);
  const { repo } = useStore();
  const session = useSession();

  const exportCsv = () => {
    const name = (id: string) => group.members.find((m) => m.id === id)?.name ?? '?';
    const rows = [['Fecha', 'Tipo', 'Título', 'Importe', 'Pagó', 'Creado por', 'Editado por', 'Última edición']];
    for (const e of [...expenses].filter((e) => !e.deleted).sort((a, b) => a.date.localeCompare(b.date))) {
      rows.push([
        e.date,
        e.kind,
        e.title,
        (e.amount / 100).toFixed(2).replace('.', ','),
        Object.keys(e.payers).map(name).join(' + '),
        e.createdBy.name,
        e.updatedBy.name,
        new Date(e.updatedAt).toLocaleString('es-ES'),
      ]);
    }
    const csv = '﻿' + rows.map((r) => r.map(csvEscape).join(';')).join('\r\n');
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
    a.download = `${group.name.replace(/[^\w\- ]+/g, '').trim() || 'grupo'}.csv`;
    a.click();
    URL.revokeObjectURL(a.href);
  };

  const toggleArchive = async () => {
    const r = editGroup(group, { name: group.name, emoji: group.emoji, members: group.members, archived: !group.archived }, actorFor(group, session.uid, session.name));
    if (r) await repo.patchGroup(group.id, r.groupPatch, r.event);
    toast(group.archived ? 'Grupo restaurado' : 'Grupo archivado');
  };

  const items: [string, () => void][] = [
    ['Invitar', () => shareOrCopy(group.name, `Sumate a "${group.name}" en Cuentas Claras`, inviteUrl(group.id))],
    ['Editar grupo', () => go(`/g/${group.id}/edit`)],
    ['Exportar CSV', exportCsv],
    [group.archived ? 'Desarchivar' : 'Archivar', toggleArchive],
  ];
  return (
    <div className="menu-wrap">
      <button className="icon-btn" aria-label="Más opciones" onClick={() => setOpen(!open)}>
        ⋮
      </button>
      {open && (
        <>
          <div className="backdrop" onClick={() => setOpen(false)} />
          <div className="menu">
            {items.map(([label, run]) => (
              <button
                key={label}
                onClick={() => {
                  setOpen(false);
                  run();
                }}
              >
                {label}
              </button>
            ))}
          </div>
        </>
      )}
    </div>
  );
}

function ExpensesTab({ group, expenses, me, seenAt }: { group: Group; expenses: Expense[]; me?: string; seenAt: number }) {
  const session = useSession();
  const [q, setQ] = useState('');
  const [who, setWho] = useState('');
  const stats = computeStats(expenses, me);
  const name = (id: string) => group.members.find((m) => m.id === id)?.name ?? '?';

  const visible = useMemo(() => {
    const ql = q.toLowerCase();
    return expenses
      .filter((e) => !e.deleted)
      .filter((e) => !ql || e.title.toLowerCase().includes(ql) || e.note?.toLowerCase().includes(ql))
      .filter((e) => !who || e.payers[who] || e.split[who])
      .sort((a, b) => b.date.localeCompare(a.date) || b.createdAt - a.createdAt);
  }, [expenses, q, who]);

  const byDay = new Map<string, Expense[]>();
  for (const e of visible) byDay.set(e.date, [...(byDay.get(e.date) ?? []), e]);

  return (
    <>
      <section className="stats">
        <div>
          <div className="small muted">Total del grupo</div>
          <Money cents={stats.total} currency={group.currency} />
        </div>
        {me && (
          <>
            <div>
              <div className="small muted">Pagué yo</div>
              <Money cents={stats.paidByMe} currency={group.currency} />
            </div>
            <div>
              <div className="small muted">Mi parte</div>
              <Money cents={stats.myShare} currency={group.currency} />
            </div>
          </>
        )}
      </section>

      {expenses.length > 0 && (
        <div className="filters">
          <input className="search" placeholder="Buscar gasto…" value={q} onChange={(e) => setQ(e.target.value)} />
          <select value={who} onChange={(e) => setWho(e.target.value)} aria-label="Filtrar por persona">
            <option value="">Todos</option>
            {group.members.map((m) => (
              <option key={m.id} value={m.id}>
                {m.name}
              </option>
            ))}
          </select>
        </div>
      )}

      {!visible.length ? (
        <Empty icon="🧾" title={expenses.length ? 'Nada coincide con el filtro' : 'Sin gastos todavía'}>
          {expenses.length ? '' : 'Tocá “+ Gasto” para cargar el primero.'}
        </Empty>
      ) : (
        [...byDay.entries()].map(([day, list]) => (
          <section key={day}>
            <h4 className="day">{formatDay(day)}</h4>
            <ul className="list">
              {list.map((e) => {
                const fresh = e.updatedBy.uid !== session.uid && e.updatedAt > seenAt;
                const edited = e.updatedAt > e.createdAt;
                return (
                  <li key={e.id}>
                    <a className={`expense-row card ${fresh ? 'unseen' : ''}`} href={`#/g/${group.id}/e/${e.id}`}>
                      <span className="cat">{e.category}</span>
                      <div className="grow">
                        <div className="title">
                          {e.title}
                          {fresh && <span className="badge">{edited ? 'editado' : 'nuevo'}</span>}
                        </div>
                        <div className="sub">
                          {e.kind === 'transfer' ? 'Transferencia de ' : e.kind === 'income' ? 'Recibió ' : 'Pagó '}
                          <b>{Object.keys(e.payers).map(name).join(' + ')}</b>
                          {e.kind === 'transfer' && (
                            <>
                              {' '}
                              a <b>{Object.keys(e.split).map(name).join(', ')}</b>
                            </>
                          )}
                          {edited && <span className="muted"> · editado por {e.updatedBy.uid === session.uid ? 'vos' : e.updatedBy.name}</span>}
                        </div>
                      </div>
                      <Money cents={e.kind === 'income' ? -e.amount : e.amount} currency={group.currency} />
                    </a>
                  </li>
                );
              })}
            </ul>
          </section>
        ))
      )}
    </>
  );
}

function BalancesTab({ group, expenses, me }: { group: Group; expenses: Expense[]; me?: string }) {
  const { repo } = useStore();
  const session = useSession();
  const bal = computeBalances(expenses, group.members.map((m) => m.id));
  const transfers = settleUp(bal);
  const max = Math.max(1, ...Object.values(bal).map(Math.abs));
  const name = (id: string) => group.members.find((m) => m.id === id)?.name ?? '?';

  const record = async (from: string, to: string, amount: number) => {
    const actor = actorFor(group, session.uid, session.name);
    const w = createExpense(
      group,
      { kind: 'transfer', title: `Pago de ${name(from)} a ${name(to)}`, category: '⇄', amount, date: todayIso(), payers: { [from]: amount }, splitMode: 'amounts', split: { [to]: amount } },
      actor,
    );
    await repo.commit(w);
    toast('Pago registrado');
  };

  const shareSummary = () => {
    const lines = transfers.map((t) => `• ${name(t.from)} → ${name(t.to)}: ${formatMoney(t.amount, group.currency)}`);
    shareOrCopy(group.name, `${group.emoji} ${group.name}\nPara quedar a mano:\n${lines.join('\n')}`, inviteUrl(group.id));
  };

  return (
    <>
      {me && (
        <section className={`card mine ${bal[me] > 0 ? 'pos' : bal[me] < 0 ? 'neg' : ''}`}>
          {bal[me] === 0 ? (
            <h3>Estás al día ✓</h3>
          ) : (
            <>
              <div className="small muted">{bal[me] > 0 ? 'Te deben' : 'Debés'}</div>
              <Money cents={Math.abs(bal[me])} currency={group.currency} />
            </>
          )}
        </section>
      )}

      <ul className="list balances">
        {[...group.members]
          .sort((a, b) => (bal[b.id] ?? 0) - (bal[a.id] ?? 0))
          .map((m) => {
            const v = bal[m.id] ?? 0;
            return (
              <li key={m.id} className="card balance-row">
                <Avatar name={m.name} />
                <div className="grow">
                  <div>
                    {m.name} {m.id === me && <span className="badge">vos</span>}
                  </div>
                  <div className="bar">
                    <span className={v >= 0 ? 'pos' : 'neg'} style={{ width: `${(Math.abs(v) / max) * 100}%` }} />
                  </div>
                </div>
                <Money cents={v} currency={group.currency} signed tone />
              </li>
            );
          })}
      </ul>

      <h4 className="day">Para quedar a mano</h4>
      {!transfers.length ? (
        <p className="muted">Nadie le debe nada a nadie. 🎉</p>
      ) : (
        <>
          <p className="muted small">El mínimo de pagos posible ({transfers.length}).</p>
          <ul className="list">
            {transfers.map((t) => (
              <li key={`${t.from}-${t.to}`} className="card settle-row">
                <div className="grow">
                  <b>{name(t.from)}</b> <span className="muted">le paga a</span> <b>{name(t.to)}</b>
                  <div>
                    <Money cents={t.amount} currency={group.currency} />
                  </div>
                </div>
                <button className="btn" onClick={() => record(t.from, t.to, t.amount)}>
                  Registrar pago
                </button>
              </li>
            ))}
          </ul>
          <button className="btn ghost wide" onClick={shareSummary}>
            Compartir resumen
          </button>
        </>
      )}
    </>
  );
}

function ActivityTab({ group, seenAt }: { group: Group; seenAt: number }) {
  const events = useActivity(group.id);
  const session = useSession();
  if (!events) return <Loading />;
  return <ActivityList events={events} groups={{ [group.id]: group }} myUid={session.uid} seenAt={{ [group.id]: seenAt }} />;
}
