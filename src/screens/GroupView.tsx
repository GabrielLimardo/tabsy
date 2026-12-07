import { useEffect, useMemo, useRef, useState } from 'react';
import { actorFor, createExpense, editGroup, linkEvent } from '../data/ops';
import { go, groupUrl, type Route } from '../app/router';
import { isNative, nativeShareFile } from '../app/native';
import { markSeen } from '../app/seen';
import { useActivity, useExpenses, useGroup, useSession, useStore } from '../app/store';
import { computeBalances, computeStats, futureProjection, settleUp } from '../domain/balances';
import { formatMoney } from '../domain/money';
import { csvEscape, formatDay, formatShortDay, todayIso } from '../domain/text';
import { categoryName } from '../domain/categories';
import type { Expense, Group } from '../domain/types';
import { locale, t } from '../i18n/i18n';
import { ActivityList } from '../ui/ActivityList';
import { InviteSheet } from '../ui/InviteSheet';
import { StatsTab } from './StatsTab';
import { Avatar, Empty, Loading, Money, Segmented, TopBar, shareOrCopy, toast } from '../ui/ui';

type Tab = 'expenses' | 'balances' | 'stats' | 'activity';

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
        <Empty icon="?" title={t('No encontramos este grupo')}>
          {t('Puede que no tengas acceso. Pedí el link de invitación a alguien del grupo.')}
        </Empty>
      </>
    );

  const solo = group.members.length === 1;
  const me = group.links[session.uid] ?? (solo ? group.members[0].id : undefined);
  const shown: Tab = solo && tab === 'balances' ? 'expenses' : tab;
  const invite = route.query.get('invite');
  return (
    <>
      <TopBar onBack="/" actions={<GroupMenu group={group} expenses={expenses} />} />
      <main className="page">
        <div className="group-head">
          <span className="group-emoji big">{group.emoji}</span>
          <h1>{group.name}</h1>
          {group.archived && <span className="badge">{t('archivado')}</span>}
          {solo && <span className="badge">{t('solo yo')}</span>}
        </div>
        {!me && !solo && <WhoAmI group={group} />}
        {invite && !solo && <InviteSheet group={group} justCreated={invite === 'new'} onClose={() => go(`/g/${id}`, true)} />}
        <Segmented<Tab>
          value={shown}
          onChange={setTab}
          options={[
            ['expenses', t('Gastos')],
            ...(solo ? [] : ([['balances', t('Saldos')]] as [Tab, string][])),
            ['stats', t('Estadísticas')],
            ['activity', t('Actividad')],
          ]}
        />
        {shown === 'expenses' && <ExpensesTab group={group} expenses={expenses} me={me} seenAt={seenBefore.current ?? 0} />}
        {shown === 'balances' && <BalancesTab group={group} expenses={expenses} me={me} />}
        {shown === 'stats' && <StatsTab group={group} expenses={expenses} me={me} />}
        {shown === 'activity' && <ActivityTab group={group} seenAt={seenBefore.current ?? 0} />}
      </main>
      {shown === 'expenses' && !group.archived && (
        <button className="fab" onClick={() => go(`/g/${id}/add`)} aria-label={t('Agregar gasto')}>
          + <span>{t('Gasto')}</span>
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
      <h3>{t('¿Quién sos en este grupo?')}</h3>
      <p className="muted small">{t('Así tus cambios quedan firmados con tu nombre y ves tu saldo.')}</p>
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
    const rows = [[t('Fecha'), t('Tipo'), t('Título'), t('Categoría'), t('Importe'), t('Pagó'), t('Creado por'), t('Editado por'), t('Última edición')]];
    for (const e of [...expenses].filter((e) => !e.deleted).sort((a, b) => a.date.localeCompare(b.date))) {
      rows.push([
        e.date,
        t(e.kind === 'expense' ? 'Gasto' : e.kind === 'income' ? 'Ingreso' : 'Transferencia'),
        e.title,
        t(categoryName(e.category)),
        (e.amount / 100).toFixed(2).replace('.', ','),
        Object.keys(e.payers).map(name).join(' + '),
        e.createdBy.name,
        e.updatedBy.name,
        new Date(e.updatedAt).toLocaleString(locale()),
      ]);
    }
    const csv = '﻿' + rows.map((r) => r.map(csvEscape).join(';')).join('\r\n');
    const fileName = `${group.name.replace(/[^\w\- ]+/g, '').trim() || 'cuentas'}.csv`;
    // En el APK la descarga por blob no anda: guardamos el archivo y abrimos "Compartir".
    if (isNative()) {
      void nativeShareFile(fileName, csv, group.name);
      return;
    }
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
    a.download = fileName;
    a.click();
    URL.revokeObjectURL(a.href);
  };

  const toggleArchive = async () => {
    const r = editGroup(group, { name: group.name, emoji: group.emoji, members: group.members, archived: !group.archived }, actorFor(group, session.uid, session.name));
    if (r) await repo.patchGroup(group.id, r.groupPatch, r.event);
    toast(group.archived ? t('Grupo restaurado') : t('Grupo archivado'));
  };

  const items: [string, () => void][] = [
    ...(group.members.length > 1
      ? ([[t('Invitar'), () => go(`/g/${group.id}?invite=1`, true)]] as [string, () => void][])
      : []),
    [t('Editar grupo'), () => go(`/g/${group.id}/edit`)],
    [t('Exportar CSV'), exportCsv],
    [group.archived ? t('Desarchivar') : t('Archivar'), toggleArchive],
  ];
  return (
    <div className="menu-wrap">
      <button className="icon-btn" aria-label={t('Más opciones')} onClick={() => setOpen(!open)}>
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
  const today = todayIso();
  const stats = computeStats(expenses, me, today);
  const solo = group.members.length === 1;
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
          <div className="small muted">{solo ? t('Gastado') : t('Total del grupo')}</div>
          <Money cents={stats.total} currency={group.currency} />
        </div>
        {me && !solo && (
          <>
            <div>
              <div className="small muted">{t('Pagué yo')}</div>
              <Money cents={stats.paidByMe} currency={group.currency} />
            </div>
            <div>
              <div className="small muted">{t('Mi parte')}</div>
              <Money cents={stats.myShare} currency={group.currency} />
            </div>
          </>
        )}
      </section>

      {expenses.length > 0 && (
        <div className="filters">
          <input className="search" placeholder={t('Buscar gasto…')} value={q} onChange={(e) => setQ(e.target.value)} />
          {!solo && (
          <select value={who} onChange={(e) => setWho(e.target.value)} aria-label={t('Filtrar por persona')}>
            <option value="">{t('Todos')}</option>
            {group.members.map((m) => (
              <option key={m.id} value={m.id}>
                {m.name}
              </option>
            ))}
          </select>
          )}
        </div>
      )}

      {!visible.length ? (
        <Empty icon="🧾" title={expenses.length ? t('Nada coincide con el filtro') : t('Sin gastos todavía')}>
          {expenses.length ? '' : t('Tocá “+ Gasto” para cargar el primero.')}
        </Empty>
      ) : (
        [...byDay.entries()].map(([day, list]) => (
          <section key={day}>
            <h4 className="day">{formatDay(day)}</h4>
            <ul className="list">
              {list.map((e) => {
                const fresh = e.updatedBy.uid !== session.uid && e.updatedAt > seenAt;
                const edited = e.updatedAt > e.createdAt;
                const future = e.date > today;
                return (
                  <li key={e.id}>
                    <a className={`expense-row card ${fresh ? 'unseen' : ''} ${future ? 'future' : ''}`} href={`#/g/${group.id}/e/${e.id}`}>
                      <span className="cat">{e.category}</span>
                      <div className="grow">
                        <div className="title">
                          {e.title}
                          {future && <span className="badge future">{t('a futuro')}</span>}
                          {fresh && <span className="badge">{edited ? t('editado') : t('nuevo')}</span>}
                        </div>
                        <div className="sub">
                          {solo ? (
                            t(categoryName(e.category))
                          ) : e.kind === 'transfer' ? (
                            <>
                              <b>{Object.keys(e.payers).map(name).join(' + ')}</b> → <b>{Object.keys(e.split).map(name).join(', ')}</b>
                            </>
                          ) : (
                            <>
                              {e.kind === 'income' ? t('Recibió') : t('Pagó')} <b>{Object.keys(e.payers).map(name).join(' + ')}</b>
                            </>
                          )}
                          {edited && (
                            <span className="muted"> · {t('editado por {name}', { name: e.updatedBy.uid === session.uid ? t('vos') : e.updatedBy.name })}</span>
                          )}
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
  const ids = group.members.map((m) => m.id);
  const today = todayIso();
  const bal = computeBalances(expenses, ids, today);
  const future = futureProjection(expenses, ids, today);
  const transfers = settleUp(bal);
  const max = Math.max(1, ...Object.values(bal).map(Math.abs));
  const name = (id: string) => group.members.find((m) => m.id === id)?.name ?? '?';

  const record = async (from: string, to: string, amount: number) => {
    const actor = actorFor(group, session.uid, session.name);
    const w = createExpense(
      group,
      { kind: 'transfer', title: t('Pago de {from} a {to}', { from: name(from), to: name(to) }), category: '⇄', amount, date: todayIso(), payers: { [from]: amount }, splitMode: 'amounts', split: { [to]: amount } },
      actor,
    );
    await repo.commit(w);
    toast(t('Pago registrado'));
  };

  const shareSummary = () => {
    const lines = transfers.map((x) => `• ${name(x.from)} → ${name(x.to)}: ${formatMoney(x.amount, group.currency)}`);
    shareOrCopy(group.name, `${group.emoji} ${group.name}\n${t('Para quedar a mano')}:\n${lines.join('\n')}`, groupUrl(group.id));
  };

  return (
    <>
      {me && (
        <section className={`card mine ${bal[me] > 0 ? 'pos' : bal[me] < 0 ? 'neg' : ''}`}>
          {bal[me] === 0 ? (
            <h3>{t('Estás al día')} ✓</h3>
          ) : (
            <>
              <div className="small muted">{bal[me] > 0 ? t('Te deben') : t('Debés')}</div>
              <Money cents={Math.abs(bal[me])} currency={group.currency} />
            </>
          )}
          {future.length > 0 && <div className="small muted">{t('a hoy')}</div>}
        </section>
      )}

      {future.length > 0 && (
        <section className="card future-card">
          <h4>📅 {t('Hay gastos a futuro')}</h4>
          <p className="muted small">{t('Todavía no cuentan en el saldo. Así va a quedar cada uno cuando lleguen:')}</p>
          {future.slice(0, 4).map((p) => (
            <div key={p.date} className="future-row">
              <div className="small">
                <b>{formatShortDay(p.date)}</b> · {p.expenses.map((e) => e.title).join(', ')}
              </div>
              <div className="fchips">
                {group.members.map((m) => {
                  const v = p.balances[m.id] ?? 0;
                  return (
                    <span key={m.id} className={`fchip ${v < 0 ? 'neg' : v > 0 ? 'pos' : ''}`}>
                      {m.id === me ? t('Vos') : m.name} <Money cents={v} currency={group.currency} signed />
                    </span>
                  );
                })}
              </div>
            </div>
          ))}
          {future.length > 4 && <p className="muted small">{t('y {n} fechas más', { n: future.length - 4 })}</p>}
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
                    {m.name} {m.id === me && <span className="badge">{t('vos')}</span>}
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

      <h4 className="day">{t('Para quedar a mano')}</h4>
      {!transfers.length ? (
        <p className="muted">{t('Nadie le debe nada a nadie.')} 🎉</p>
      ) : (
        <>
          <p className="muted small">{t('El mínimo de pagos posible ({n}).', { n: transfers.length })}</p>
          <ul className="list">
            {transfers.map((x) => (
              <li key={`${x.from}-${x.to}`} className="card settle-row">
                <div className="grow">
                  <b>{name(x.from)}</b> <span className="muted">{t('le paga a')}</span> <b>{name(x.to)}</b>
                  <div>
                    <Money cents={x.amount} currency={group.currency} />
                  </div>
                </div>
                <button className="btn" onClick={() => record(x.from, x.to, x.amount)}>
                  {t('Registrar pago')}
                </button>
              </li>
            ))}
          </ul>
          <button className="btn ghost wide" onClick={shareSummary}>
            {t('Compartir resumen')}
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
