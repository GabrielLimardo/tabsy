import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { track } from '../app/analytics';
import { actorFor, createExpense, deleteVotesMissing, editGroup, leaveGroup, materializeRecurring, setExpenseDeleted, unvoteDelete, voteDelete } from '../data/ops';
import { go, groupUrl, type Route } from '../app/router';
import { exportCsv, exportPdf } from '../app/exportTrip';
import { markSeen } from '../app/seen';
import { useActivity, useExpenses, useGroup, useSession, useStore } from '../app/store';
import { computeBalances, computeStats, futureProjection, settleUp } from '../domain/balances';
import { formatMoney } from '../domain/money';
import { formatDay, formatMonthLong, formatShortDay, monthsAgo, todayIso } from '../domain/text';
import { categoryName } from '../domain/categories';
import { allSettled } from '../domain/summary';
import type { Expense, Group } from '../domain/types';
import { t } from '../i18n/i18n';
import { ActivityList } from '../ui/ActivityList';
import { WhoAmI } from '../ui/WhoAmI';
import { InviteSheet } from '../ui/InviteSheet';
import { BudgetBar } from '../ui/BudgetBar';
import { StatsTab } from './StatsTab';
import { repeatLabel } from '../ui/repeat';
import { useWide } from '../app/wide';
import { RemindersCard } from '../ui/RemindersCard';
import { payLink } from '../domain/payLinks';
import { Empty, Loading, MemberAvatar, MoreIcon, Money, Segmented, TopBar, celebrate, copyText, shareOrCopy, shareWhatsApp, toast } from '../ui/ui';

type Tab = 'expenses' | 'balances' | 'stats' | 'activity';

export function GroupView({ id, route }: { id: string; route: Route }) {
  const group = useGroup(id);
  const expenses = useExpenses(id);
  const session = useSession();
  const wide = useWide();
  const tab = (route.query.get('tab') as Tab) || 'expenses';
  const setTab = (t: Tab) => go(`/g/${id}?tab=${t}`, true);

  // Lo que había visto antes de entrar: sirve para resaltar lo nuevo mientras estoy en la pantalla.
  const seenBefore = useRef<number | null>(null);
  useEffect(() => {
    if (!group) return;
    if (seenBefore.current === null) {
      seenBefore.current = JSON.parse(localStorage.getItem('tabsy:seen:v1') || '{}')[id] ?? 0;
    }
    markSeen(id, group.lastActivity?.at ?? Date.now());
  }, [group, id]);

  // Gastos fijos vencidos: los carga quien abra el grupo (con id fijo por mes, así no se duplican).
  const { repo } = useStore();
  const loading = useRef(false);
  useEffect(() => {
    if (!group?.recurring?.length || !expenses || loading.current || group.archived) return;
    const writes = materializeRecurring(group, new Set(expenses.map((e) => e.id)), actorFor(group, session.uid, session.name), todayIso());
    if (!writes.length) return;
    loading.current = true;
    void (async () => {
      try {
        for (const w of writes) await repo.commit(w);
        toast(writes.length === 1 ? t('Se cargó el gasto fijo «{title}»', { title: writes[0].expense!.title }) : t('Se cargaron {n} gastos fijos', { n: writes.length }));
      } catch (e) {
        console.warn('gastos fijos', e); // otro teléfono los cargó primero
      } finally {
        loading.current = false;
      }
    })();
  }, [group, expenses, repo, session.uid, session.name]);

  if (group === undefined || expenses === undefined) return <Loading />;
  if (group === null)
    return (
      <>
        <TopBar onBack="/" />
        <Empty icon="?" title={t('No encontramos este grupo')}>
          {t('Puede que no tengas acceso. Pide el link de invitación a alguien del grupo.')}
        </Empty>
      </>
    );

  const solo = group.members.length === 1;
  const me = group.links[session.uid] ?? (solo ? group.members[0].id : undefined);
  // En pantalla ancha, Gastos y Saldos van lado a lado (no hace falta la pestaña Saldos).
  const split = wide && !solo;
  const shown: Tab = (solo || split) && tab === 'balances' ? 'expenses' : tab;
  const invite = route.query.get('invite');
  return (
    <>
      <TopBar onBack="/" actions={<GroupMenu group={group} expenses={expenses} />} />
      <main className="page">
        <div className="group-head" style={group.color ? ({ '--gc': group.color } as CSSProperties) : undefined}>
          <span className={`group-emoji big ${group.color ? 'colored' : ''}`}>{group.emoji}</span>
          <h1>{group.name}</h1>
          {group.archived && <span className="badge">{t('archivado')}</span>}
          {solo && <span className="badge">{t('solo yo')}</span>}
        </div>
        {(group.deleteVotes?.length ?? 0) > 0 && <DeleteVote group={group} />}
        {!me && !solo && <WhoAmI group={group} />}
        {invite && !solo && <InviteSheet group={group} justCreated={invite === 'new'} onClose={() => go(`/g/${id}`, true)} />}
        <Segmented<Tab>
          value={shown}
          onChange={setTab}
          options={[
            ['expenses', t('Gastos')],
            ...(solo || split ? [] : ([['balances', t('Saldos')]] as [Tab, string][])),
            ['stats', t('Estadísticas')],
            ['activity', t('Actividad')],
          ]}
        />
        {shown === 'expenses' &&
          (split ? (
            <div className="two-col">
              <div>
                <ExpensesTab group={group} expenses={expenses} me={me} seenAt={seenBefore.current ?? 0} />
              </div>
              <aside className="side-col">
                <BalancesTab group={group} expenses={expenses} me={me} />
              </aside>
            </div>
          ) : (
            <ExpensesTab group={group} expenses={expenses} me={me} seenAt={seenBefore.current ?? 0} />
          ))}
        {shown === 'balances' && <BalancesTab group={group} expenses={expenses} me={me} />}
        {shown === 'stats' && <StatsTab group={group} expenses={expenses} me={me} />}
        {shown === 'activity' && <ActivityTab group={group} seenAt={seenBefore.current ?? 0} expenses={expenses} />}
      </main>
      {shown === 'expenses' && !group.archived && (
        <button className="fab" onClick={() => go(`/g/${id}/add`)} aria-label={t('Agregar gasto')}>
          + <span>{t('Gasto')}</span>
        </button>
      )}
    </>
  );
}

/**
 * Quien entra con el link elige de la lista quién es. Un nombre ya tomado se puede elegir igual
 * (la misma persona con dos teléfonos, o alguien que se equivocó): las dos cuentas comparten saldo.
 * Agregar nombres nuevos es cosa del grupo, en "Editar grupo"; acá solo se elige.
 */
/**
 * Un grupo compartido se borra solo si lo aceptan todas las cuentas. Mientras falte alguna queda
 * archivado y acá se ve quién falta, con el botón para aceptar o para arrepentirse.
 */
function DeleteVote({ group }: { group: Group }) {
  const { repo } = useStore();
  const session = useSession();
  const [busy, setBusy] = useState(false);
  const missing = deleteVotesMissing(group);
  const iVoted = (group.deleteVotes ?? []).includes(session.uid);

  const run = async (make: () => ReturnType<typeof voteDelete>) => {
    setBusy(true);
    try {
      const r = make();
      if (r) await repo.patchGroup(group.id, r.groupPatch, r.event);
    } catch (e) {
      console.warn(e);
      toast(t('No se pudo borrar. Prueba de nuevo.'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="card delete-vote">
      <h3>🗑 {t('Borrar este grupo')}</h3>
      <p className="muted small">
        {missing === 1
          ? t('Falta 1 persona por confirmar. Cuando confirmen todas, el grupo y sus gastos se borran para siempre.')
          : t('Faltan {n} personas por confirmar. Cuando confirmen todas, el grupo y sus gastos se borran para siempre.', { n: missing })}
      </p>
      {iVoted ? (
        <button className="btn ghost wide" disabled={busy} onClick={() => void run(() => unvoteDelete(group, session.uid))}>
          {t('No, dejarlo')}
        </button>
      ) : (
        <button className="btn danger wide" disabled={busy} onClick={() => void run(() => voteDelete(group, session.uid))}>
          {t('Confirmar que se borre')}
        </button>
      )}
    </section>
  );
}

function GroupMenu({ group, expenses }: { group: Group; expenses: Expense[] }) {
  const [open, setOpen] = useState(false);
  const { repo } = useStore();
  const session = useSession();

  const toggleArchive = async () => {
    const r = editGroup(group, { name: group.name, emoji: group.emoji, members: group.members, archived: !group.archived }, actorFor(group, session.uid, session.name));
    if (r) await repo.patchGroup(group.id, r.groupPatch, r.event);
    toast(group.archived ? t('Grupo restaurado') : t('Grupo archivado'));
  };

  const run = (f: () => Promise<void>) => () => void f().catch((e) => (console.warn(e), toast(t('No se pudo exportar.'))));

  const leave = async () => {
    const r = leaveGroup(group, session.uid);
    if (r) {
      await repo.patchGroup(group.id, r.groupPatch, r.event);
      go('/', true);
      toast(t('Saliste del grupo'));
    }
  };

  /** Grupo de una sola cuenta: se borra y listo. */
  const removeForever = async () => {
    if (!confirm(t('¿Eliminar "{name}" con todos sus gastos? No se puede deshacer.', { name: group.name }))) return;
    try {
      await repo.removeGroups([group.id], session.uid);
      go('/', true);
      toast(t('Grupo borrado'));
    } catch (e) {
      console.warn(e);
      toast(t('No se pudo borrar. Prueba de nuevo.'));
    }
  };

  /** Grupo compartido: lo tienen que aceptar todos. Queda archivado mientras falte alguno. */
  const askDelete = async () => {
    const r = voteDelete(group, session.uid);
    if (!r) return;
    try {
      await repo.patchGroup(group.id, r.groupPatch, r.event);
    } catch (e) {
      console.warn(e);
      return toast(t('No se pudo borrar. Prueba de nuevo.'));
    }
    const missing = deleteVotesMissing({ ...group, deleteVotes: r.groupPatch.deleteVotes });
    go('/', true);
    toast(missing ? t('Queda en archivados: faltan {n} por confirmar', { n: missing }) : t('Grupo borrado'));
  };

  const items: [string, () => void][] = [
    ...(group.members.length > 1
      ? ([[t('Invitar'), () => go(`/g/${group.id}?invite=1`, true)]] as [string, () => void][])
      : []),
    [t('Editar grupo'), () => go(`/g/${group.id}/edit`)],
    [t('Resumen en PDF'), run(() => exportPdf(group, expenses))],
    [t('Exportar a Excel'), run(() => exportCsv(group, expenses))],
    [group.archived ? t('Desarchivar') : t('Archivar'), toggleArchive],
    ...(group.memberUids.length === 1
      ? ([[t('Eliminar grupo'), removeForever]] as [string, () => void][])
      : ([
          [t('Eliminar para todos'), askDelete],
          [t('Salir del grupo'), leave],
        ] as [string, () => void][])),
  ];
  return (
    <div className="menu-wrap">
      <button className={`round-btn ${open ? 'on' : ''}`} aria-label={t('Más opciones')} aria-expanded={open} onClick={() => setOpen(!open)}>
        <MoreIcon />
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
  const settleCount = solo ? 0 : settleUp(computeBalances(expenses, group.members.map((m) => m.id), today)).length;
  const name = (id: string) => group.members.find((m) => m.id === id)?.name ?? '?';

  const visible = useMemo(() => {
    const ql = q.toLowerCase();
    return expenses
      .filter((e) => !e.deleted)
      .filter((e) => !ql || e.title.toLowerCase().includes(ql) || e.note?.toLowerCase().includes(ql))
      .filter((e) => !who || e.payers[who] || e.split[who])
      .sort((a, b) => b.date.localeCompare(a.date) || b.createdAt - a.createdAt);
  }, [expenses, q, who]);

  // Gastos por mes: los últimos 3 meses a la vista; los anteriores, guardados detrás de un botón.
  // Cada mes se puede plegar (se recuerda en este dispositivo).
  const filtering = Boolean(q || who);
  const cutoff = monthsAgo(today, 2);
  const byMonth = new Map<string, Expense[]>();
  for (const e of visible) byMonth.set(e.date.slice(0, 7), [...(byMonth.get(e.date.slice(0, 7)) ?? []), e]);
  const months = [...byMonth.entries()];
  const recent = months.filter(([ym]) => ym >= cutoff);
  const old = months.filter(([ym]) => ym < cutoff);
  const [showOld, setShowOld] = useState(false);
  const foldKey = `tabsy:fold:${group.id}`;
  const [folded, setFolded] = useState<Record<string, boolean>>(() => JSON.parse(localStorage.getItem(foldKey) || '{}'));
  const isFolded = (ym: string) => !filtering && (folded[ym] ?? ym < cutoff);
  const toggleFold = (ym: string) => {
    const next = { ...folded, [ym]: !isFolded(ym) };
    setFolded(next);
    localStorage.setItem(foldKey, JSON.stringify(next));
  };
  const shownMonths = filtering || showOld ? months : recent;

  /**
   * El día del mes en que se repite un gasto, o undefined si no es de un gasto fijo. Los que genera
   * un gasto fijo llevan su id dentro (rec_<idDelFijo>_<añoMes>), así que la fila puede decir
   * cuándo vuelve sin tener que entrar a Editar grupo a buscarlo.
   */
  const repeatRule = (e: Expense) => {
    if (!e.id.startsWith('rec_')) return undefined;
    return group.recurring?.find((r) => r.id === e.id.split('_')[1]);
  };

  const renderDay = (day: string, list: Expense[]) => (
    <section key={day}>
      <h4 className="day">{formatDay(day)}</h4>
      <ul className="list">
        {list.map((e) => {
          const fresh = e.updatedBy.uid !== session.uid && e.updatedAt > seenAt;
          const edited = e.updatedAt > e.createdAt;
          const future = e.date > today;
          const repeat = repeatRule(e);
          return (
            <li key={e.id}>
              <a className={`expense-row card ${fresh ? 'unseen' : ''} ${future ? 'future' : ''}`} href={`#/g/${group.id}/e/${e.id}`}>
                <span className="cat">{e.category}</span>
                <div className="grow">
                  <div className="title">
                    {e.title}
                    {e.receipt && <span className="clip" title={t('Comprobante')}>📎</span>}
                    {repeat && <span className="clip" title={t('Gasto fijo')}>🔁</span>}
                    {future && <span className="badge future">{t('a futuro')}</span>}
                    {fresh && <span className="badge">{edited ? t('editado') : t('nuevo')}</span>}
                  </div>
                  <div className="sub">
                    {solo ? (
                      t(categoryName(e.category, group.categories))
                    ) : e.kind === 'transfer' ? (
                      <>
                        <b>{Object.keys(e.payers).map(name).join(' + ')}</b> → <b>{Object.keys(e.split).map(name).join(', ')}</b>
                      </>
                    ) : (
                      <>
                        {e.kind === 'income' ? t('Recibió') : t('Pagó')} <b>{Object.keys(e.payers).map(name).join(' + ')}</b>
                      </>
                    )}
                    {repeat && <span className="muted"> · {repeatLabel(repeat)}</span>}
                    {e.currency && e.originalAmount != null && <span className="muted"> · {formatMoney(e.originalAmount, e.currency)}</span>}
                    {edited && (
                      <span className="muted"> · {t('editado por {name}', { name: e.updatedBy.uid === session.uid ? t('tú') : e.updatedBy.name })}</span>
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
  );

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

      {group.budget ? <BudgetBar budget={group.budget} spent={stats.total} currency={group.currency} /> : null}

      {!solo && settleCount > 0 && (
        <button className="settle-cta" onClick={() => go(`/g/${group.id}?tab=balances`, true)}>
          ⇄ {t('¿Quién le paga a quién?')} <span className="muted small">· {settleCount === 1 ? t('1 pago') : t('{n} pagos', { n: settleCount })}</span>
        </button>
      )}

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
          {expenses.length ? '' : t('Toca “+ Gasto” para cargar el primero.')}
        </Empty>
      ) : (
        <>
          {shownMonths.map(([ym, list]) => {
            const byDay = new Map<string, Expense[]>();
            for (const e of list) byDay.set(e.date, [...(byDay.get(e.date) ?? []), e]);
            // Igual que el total del grupo y Estadísticas: cuentan solo los gastos (no transferencias ni ingresos).
            const spentList = list.filter((e) => e.kind === 'expense');
            const spent = spentList.reduce((a, e) => a + e.amount, 0);
            const closed = isFolded(ym);
            return (
              <section key={ym} className={`month ${closed ? 'closed' : ''}`}>
                <button className="month-head" onClick={() => toggleFold(ym)} aria-expanded={!closed}>
                  <span className="chev">{closed ? '▸' : '▾'}</span>
                  <span className="grow month-name">{formatMonthLong(ym)}</span>
                  <span className="muted small">{spentList.length === 1 ? t('1 gasto') : t('{n} gastos', { n: spentList.length })}</span>
                  <Money cents={spent} currency={group.currency} />
                </button>
                {!closed && [...byDay.entries()].map(([day, l]) => renderDay(day, l))}
              </section>
            );
          })}
          {!filtering && old.length > 0 && (
            <button className="btn ghost wide" onClick={() => setShowOld(!showOld)}>
              {showOld ? t('Ocultar meses anteriores') : t('Ver {n} meses anteriores', { n: old.length })}
            </button>
          )}
        </>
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
    track('payment_recorded');
    const after = { ...bal, [from]: (bal[from] ?? 0) + amount, [to]: (bal[to] ?? 0) - amount };
    if (allSettled(after)) celebrate(t('¡Ya está todo en paz! 🎉'));
    else toast(t('Pago registrado'), { label: t('Deshacer'), run: () => void repo.commit(setExpenseDeleted(group, w.expense!, true, actor)) });
  };

  const aliasOf = (id: string) => group.members.find((m) => m.id === id)?.payAlias?.trim() || undefined;

  /** Recordatorio amable por WhatsApp, con el link al grupo (y el alias de quien cobra, si lo cargó). */
  const remind = (x: { from: string; to: string; amount: number }) => {
    const amount = formatMoney(x.amount, group.currency);
    const text =
      x.to === me
        ? t('¡Hola {from}! Según Tabsy me debes {amount} de «{group}». Cuando puedas, me lo pasas 🙌', { from: name(x.from), amount, group: group.name })
        : x.from === me
          ? t('¡Hola {to}! Según Tabsy te debo {amount} de «{group}». Ya te lo paso 🙌', { to: name(x.to), amount, group: group.name })
          : t('Recordatorio de Tabsy: {from} le debe {amount} a {to} en «{group}».', { from: name(x.from), to: name(x.to), amount, group: group.name });
    track('reminder_sent', { alias: !!aliasOf(x.to) });
    const alias = aliasOf(x.to);
    void shareWhatsApp(`${text}${alias ? `\n${t('Alias para pagar')}: ${alias}` : ''}\n${groupUrl(group.id)}`);
  };

  const shareSummary = () => {
    const lines = transfers.map((x) => `• ${name(x.from)} → ${name(x.to)}: ${formatMoney(x.amount, group.currency)}`);
    shareOrCopy(group.name, `${group.emoji} ${group.name}\n${t('Para quedar en paz')}:\n${lines.join('\n')}`, groupUrl(group.id));
  };

  return (
    <>
      {me && (
        <section className={`card mine ${bal[me] > 0 ? 'pos' : bal[me] < 0 ? 'neg' : ''}`}>
          {bal[me] === 0 ? (
            <h3>{t('Estás al día')} ✓</h3>
          ) : (
            <>
              <div className="small muted">{bal[me] > 0 ? t('Te deben') : t('Debes')}</div>
              <Money cents={Math.abs(bal[me])} currency={group.currency} />
            </>
          )}
          {future.length > 0 && <div className="small muted">{t('a hoy')}</div>}
        </section>
      )}

      {future.length > 0 && (
        <section className="card future-card">
          <h4>📅 {t('Hay gastos a futuro')}</h4>
          <p className="muted small">{t('Todavía no cuentan en el saldo. Así quedará cada uno cuando lleguen:')}</p>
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
                      {m.id === me ? t('Tú') : m.name} <Money cents={v} currency={group.currency} signed />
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
                <MemberAvatar member={m} name={m.name} />
                <div className="grow">
                  <div>
                    {m.name} {m.id === me && <span className="badge">{t('tú')}</span>}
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

      <h4 className="day">{t('Para quedar en paz')}</h4>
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
                  {aliasOf(x.to) && (
                    <button className="alias-chip" onClick={() => copyText(aliasOf(x.to)!, t('Alias copiado'))} title={t('Copiar alias')}>
                      💳 <span className="alias-text">{aliasOf(x.to)}</span> <span className="muted">⧉</span>
                    </button>
                  )}
                </div>
                <div className="settle-btns">
                  {(() => {
                    const link = x.from === me ? payLink(aliasOf(x.to), x.amount, group.currency) : null;
                    return (
                      link && (
                        <a className="btn primary" href={link.url} target="_blank" rel="noopener noreferrer">
                          {t('Pagar con {service}', { service: link.service })}
                        </a>
                      )
                    );
                  })()}
                  <button className="btn" onClick={() => record(x.from, x.to, x.amount)}>
                    {t('Registrar pago')}
                  </button>
                  <button className="btn ghost wa-btn" onClick={() => remind(x)} aria-label={t('Recordar por WhatsApp')}>
                    💬 {t('Recordar')}
                  </button>
                </div>
              </li>
            ))}
          </ul>
          <button className="btn ghost wide" onClick={shareSummary}>
            {t('Compartir resumen')}
          </button>
        </>
      )}
      <RemindersCard group={group} />
    </>
  );
}

function ActivityTab({ group, seenAt, expenses }: { group: Group; seenAt: number; expenses: Expense[] }) {
  const events = useActivity(group.id);
  const session = useSession();
  if (!events) return <Loading />;
  return <ActivityList events={events} groups={{ [group.id]: group }} myUid={session.uid} seenAt={{ [group.id]: seenAt }} expenses={expenses} />;
}

