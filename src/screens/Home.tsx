import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { go } from '../app/router';
import { suggestedGroup } from '../app/lastGroup';
import { isUnseen, useSeen } from '../app/seen';
import { useExpenses, useGroups, useSession, useStore } from '../app/store';
import { actorFor, deleteVotesMissing, editGroup, everyoneAgreedToDelete, unvoteDelete, voteDelete } from '../data/ops';
import { computeBalances } from '../domain/balances';
import { updateWidget, widgetContent } from '../app/tabsyNative';
import { usePlus } from '../app/plus';
import { runAutoBackup } from '../app/autoBackup';
import { timeAgo, todayIso } from '../domain/text';
import { t } from '../i18n/i18n';
import { useInstall } from '../app/install';
import type { Cents, Group } from '../domain/types';
import { BottomNav, Empty, Loading, Money, SearchIcon, TopBar, toast } from '../ui/ui';
import { PeopleCard } from '../ui/PeopleCard';
import { createDemoGroup } from '../app/demoGroup';
import { JoinSheet } from '../ui/JoinSheet';
import { cancelGroupDelete, scheduleGroupDelete, usePendingDeletes } from '../app/pendingDelete';

const GROUP_ORDER_KEY = 'tabsy:group-order';
/** Separación entre filas de `.list` (hace falta para calcular el arrastre). */
const ROW_GAP = 8;
/** Cuánto hay que mantener apretado para "levantar" una fila y moverla. */
const LONG_PRESS_MS = 320;
/** Cuánto hay que deslizar para que el gesto cuente. */
const SWIPE_THRESHOLD = 90;

/** Orden de los grupos elegido a mano: es una preferencia de este teléfono, no se sincroniza. */
function useGroupOrder(groups: Group[]) {
  const [savedOrder, setSavedOrder] = useState<string[]>(() => {
    try { return JSON.parse(localStorage.getItem(GROUP_ORDER_KEY) ?? '[]') as string[]; } catch { return []; }
  });

  const sortedGroups = useMemo(() => {
    const rank = new Map(savedOrder.map((id, i) => [id, i]));
    return [...groups].sort((a, b) => (rank.get(a.id) ?? 1e9) - (rank.get(b.id) ?? 1e9));
  }, [groups, savedOrder]);

  /** Mueve `fromId` a donde está `toId` y guarda el orden completo. */
  const reorder = useCallback((fromId: string, toId: string) => {
    const ids = sortedGroups.map((g) => g.id);
    const from = ids.indexOf(fromId);
    const to = ids.indexOf(toId);
    if (from < 0 || to < 0 || from === to) return;
    const [moved] = ids.splice(from, 1);
    ids.splice(to, 0, moved);
    localStorage.setItem(GROUP_ORDER_KEY, JSON.stringify(ids));
    setSavedOrder(ids);
  }, [sortedGroups]);

  return { sortedGroups, reorder };
}

/**
 * Un solo reconocedor de gestos para toda la lista, así el deslizar y el arrastrar no se pelean:
 * - deslizar en horizontal → archivar (→) o eliminar (←), con la tarjeta siguiendo el dedo
 * - mantener apretado y mover en vertical → cambiar de lugar el grupo
 * - mover en vertical sin esperar → scroll normal de la página
 * Los listeners son nativos porque React pone `touchmove` en modo pasivo y no deja frenar el scroll.
 */
function useListGestures(
  ulRef: React.RefObject<HTMLUListElement | null>,
  onSwipe: (index: number, action: 'archive' | 'delete') => void,
  onReorder: (from: number, to: number) => void,
  enabled: boolean,
) {
  const cbs = useRef({ onSwipe, onReorder });
  cbs.current = { onSwipe, onReorder };

  useEffect(() => {
    const ul = ulRef.current;
    if (!ul || !enabled) return;

    type Mode = 'idle' | 'pending' | 'swipe' | 'drag';
    let mode: Mode = 'idle';
    let li: HTMLLIElement | null = null;
    let rows: HTMLLIElement[] = [];
    let index = -1;
    let target = -1;
    let startX = 0;
    let startY = 0;
    let dx = 0;
    let dy = 0;
    let step = 0;
    let timer = 0;
    let swallowUntil = 0;

    const card = (row: HTMLLIElement) => row.querySelector<HTMLElement>('.group-row');
    const bg = (row: HTMLLIElement) => row.querySelector<HTMLElement>('.swipe-bg');
    const buzz = (ms: number) => { try { navigator.vibrate?.(ms); } catch { /* el navegador puede no dejar */ } };
    const clearTimer = () => { if (timer) { clearTimeout(timer); timer = 0; } };

    const paintSwipe = (x: number) => {
      if (!li) return;
      const c = card(li);
      const b = bg(li);
      if (c) c.style.transform = x ? `translateX(${x}px)` : '';
      if (b) {
        b.style.opacity = String(Math.min(Math.abs(x) / SWIPE_THRESHOLD, 1));
        b.dataset.dir = x >= 0 ? 'right' : 'left';
        b.classList.toggle('armed', Math.abs(x) >= SWIPE_THRESHOLD);
      }
    };

    const startDrag = () => {
      if (!li) return;
      mode = 'drag';
      rows = Array.from(ul.children) as HTMLLIElement[];
      step = li.offsetHeight + ROW_GAP;
      target = index;
      li.classList.add('dragging');
      ul.classList.add('dragging-list');
      buzz(14);
    };

    const paintDrag = () => {
      if (!li) return;
      li.style.transform = `translateY(${dy}px)`;
      const next = Math.max(0, Math.min(rows.length - 1, index + Math.round(dy / step)));
      if (next !== target) {
        target = next;
        buzz(5);
      }
      rows.forEach((r, i) => {
        if (i === index) return;
        let off = 0;
        if (target > index && i > index && i <= target) off = -step;
        if (target < index && i >= target && i < index) off = step;
        r.style.transition = 'transform .16s ease';
        r.style.transform = off ? `translateY(${off}px)` : '';
      });
    };

    /** Deja todo como estaba (sin tocar el orden). */
    const reset = () => {
      clearTimer();
      if (li) {
        const c = card(li);
        const b = bg(li);
        if (c) { c.style.transition = ''; c.style.transform = ''; c.style.opacity = ''; }
        if (b) { b.style.opacity = '0'; b.classList.remove('armed'); }
        li.classList.remove('dragging');
        li.style.transition = '';
        li.style.transform = '';
      }
      for (const r of rows) { r.style.transition = ''; r.style.transform = ''; }
      ul.classList.remove('dragging-list');
      mode = 'idle';
      li = null;
      rows = [];
      index = -1;
      dx = 0;
      dy = 0;
    };

    const onStart = (e: TouchEvent) => {
      if (mode !== 'idle' || e.touches.length !== 1) return;
      const row = (e.target as HTMLElement | null)?.closest('li');
      if (!row || row.parentElement !== ul) return;
      li = row as HTMLLIElement;
      index = Array.prototype.indexOf.call(ul.children, li);
      startX = e.touches[0].clientX;
      startY = e.touches[0].clientY;
      dx = 0;
      dy = 0;
      mode = 'pending';
      const c = card(li);
      if (c) c.style.transition = 'none';
      li.style.transition = 'none';
      timer = window.setTimeout(() => { if (mode === 'pending') startDrag(); }, LONG_PRESS_MS);
    };

    const onMove = (e: TouchEvent) => {
      if (!li || mode === 'idle') return;
      const mx = e.touches[0].clientX - startX;
      const my = e.touches[0].clientY - startY;
      if (mode === 'pending') {
        if (Math.abs(mx) < 10 && Math.abs(my) < 10) return;
        clearTimer();
        if (Math.abs(mx) <= Math.abs(my) * 1.2) {
          // Se va para arriba o para abajo sin haber esperado: es scroll, no es nuestro.
          reset();
          return;
        }
        mode = 'swipe';
      }
      if (e.cancelable) e.preventDefault();
      if (mode === 'swipe') {
        // Pasado el umbral cuesta más estirar: se nota que ya está armado.
        dx = Math.abs(mx) <= SWIPE_THRESHOLD ? mx : Math.sign(mx) * (SWIPE_THRESHOLD + (Math.abs(mx) - SWIPE_THRESHOLD) * 0.4);
        paintSwipe(dx);
      } else {
        dy = my;
        paintDrag();
      }
    };

    const onEnd = () => {
      if (!li) return reset();

      if (mode === 'swipe' && Math.abs(dx) >= SWIPE_THRESHOLD) {
        const action = dx > 0 ? 'archive' : 'delete';
        const i = index;
        const c = card(li);
        if (c) {
          c.style.transition = 'transform .22s cubic-bezier(.3,0,.5,1), opacity .22s linear';
          c.style.transform = dx > 0 ? 'translateX(115%)' : 'translateX(-115%)';
          c.style.opacity = '0';
        }
        swallowUntil = Date.now() + 600;
        clearTimer();
        mode = 'idle';
        li = null;
        // La fila se va de la lista cuando vuelve el callback; dejamos que termine la animación.
        window.setTimeout(() => cbs.current.onSwipe(i, action), 210);
        return;
      }

      if (mode === 'drag') {
        const from = index;
        const to = target;
        buzz(8);
        swallowUntil = Date.now() + 600;
        reset();
        if (from !== to) cbs.current.onReorder(from, to);
        return;
      }

      if (mode === 'swipe') {
        const c = card(li);
        if (c) c.style.transition = 'transform .18s ease';
        paintSwipe(0);
        const b = bg(li);
        if (b) b.style.opacity = '0';
        swallowUntil = Date.now() + 300;
      }
      reset();
    };

    /** Después de un gesto el dedo levanta encima de la fila: ese tap no debe abrir el grupo. */
    const onClickCapture = (e: Event) => {
      if (Date.now() < swallowUntil) {
        e.preventDefault();
        e.stopPropagation();
      }
    };

    ul.addEventListener('touchstart', onStart, { passive: true });
    ul.addEventListener('touchmove', onMove, { passive: false });
    ul.addEventListener('touchend', onEnd);
    ul.addEventListener('touchcancel', onEnd);
    ul.addEventListener('click', onClickCapture, true);
    return () => {
      clearTimer();
      ul.removeEventListener('touchstart', onStart);
      ul.removeEventListener('touchmove', onMove);
      ul.removeEventListener('touchend', onEnd);
      ul.removeEventListener('touchcancel', onEnd);
      ul.removeEventListener('click', onClickCapture, true);
    };
  }, [ulRef, enabled]);
}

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

function GroupRow({
  group, uid, seenAt, onBalance, gestures,
}: {
  group: Group;
  uid: string;
  seenAt?: number;
  onBalance: (id: string, v: Cents) => void;
  /** Si la fila entra en los gestos de la lista (los archivados no). */
  gestures: boolean;
}) {
  const bal = useMyBalance(group, uid);

  useEffect(() => {
    if (bal !== undefined) onBalance(group.id, bal);
  }, [bal, group.id, onBalance]);

  const unseen = isUnseen(group.lastActivity, seenAt, uid);
  const solo = group.members.length === 1;
  const last = group.lastActivity;
  const missingVotes = group.deleteVotes?.length ? deleteVotesMissing(group) : 0;

  return (
    <li className={gestures ? 'swipe-row' : undefined}>
      {gestures && (
        <div className="swipe-bg" aria-hidden="true">
          <span className="swipe-arch">📦 {t('Archivar')}</span>
          <span className="swipe-del">🗑 {t('Eliminar')}</span>
        </div>
      )}
      <a
        className={`group-row card ${unseen ? 'unseen' : ''} ${group.color ? 'colored' : ''}`}
        href={`#/g/${group.id}`}
        style={group.color ? ({ '--gc': group.color } as CSSProperties) : undefined}
      >
        <span className="group-emoji">{group.emoji}</span>
        <div className="grow">
          <div className="group-name">
            {group.name}
            {unseen && <span className="dot" aria-label={t('Cambios nuevos')} />}
            {missingVotes > 0 && <span className="badge warn">{t('faltan {n} por confirmar', { n: missingVotes })}</span>}
          </div>
          {last && (
            <div className="sub">
              {last.actor.uid === uid ? t('Tú') : last.actor.name} · {last.title} · {timeAgo(last.at)}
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
              <span className="small muted">{bal > 0 ? t('te deben') : t('debes')}</span>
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
  const { repo } = useStore();
  const groups = useGroups();
  const seen = useSeen();
  const [balances, setBalances] = useState<Record<string, Cents>>({});
  const [showArchived, setShowArchived] = useState(false);
  const [q, setQ] = useState('');
  const [joining, setJoining] = useState(false);
  /** Grupos que ya se fueron de la lista por un gesto, antes de que vuelva la escritura. */
  const [swept, setSwept] = useState<string[]>([]);
  const listRef = useRef<HTMLUListElement | null>(null);
  const pending = usePendingDeletes();
  /** Purgas ya lanzadas, para no mandarlas dos veces mientras llega el cambio. */
  const purging = useRef(new Set<string>());

  const inst = useInstall();
  const [hideInstall, setHideInstall] = useState(() => localStorage.getItem('tabsy:hideInstall') === '1');
  const onBalance = useCallback((id: string, v: Cents) => setBalances((b) => (b[id] === v ? b : { ...b, [id]: v })), []);
  const activeGroups = useMemo(
    () => (groups ?? []).filter((g) => !g.archived && !swept.includes(g.id) && !pending.includes(g.id)),
    [groups, swept, pending],
  );
  const { sortedGroups, reorder } = useGroupOrder(activeGroups);
  const visible = useMemo(
    () => sortedGroups.filter((g) => g.name.toLowerCase().includes(q.toLowerCase())),
    [sortedGroups, q],
  );

  const archiveGroup = useCallback(async (group: Group) => {
    const actor = actorFor(group, session.uid, session.name);
    const r = editGroup(group, { name: group.name, emoji: group.emoji, members: group.members, archived: true }, actor);
    if (!r) return;
    await repo.patchGroup(group.id, r.groupPatch, r.event);
    toast(t('Grupo archivado'), {
      label: t('Deshacer'),
      run: async () => {
        const undo = editGroup({ ...group, archived: true }, { name: group.name, emoji: group.emoji, members: group.members, archived: false }, actor);
        if (undo) await repo.patchGroup(group.id, undo.groupPatch, undo.event);
        setSwept((s) => s.filter((id) => id !== group.id));
      },
    });
  }, [repo, session.uid, session.name]);

  /**
   * Borrar un grupo. Si eres la única cuenta se borra, con unos segundos de gracia para deshacer.
   * Si lo comparten varios no se puede borrar por tu cuenta: queda archivado hasta que lo acepten
   * todos, y ahí se borra entero.
   */
  const deleteGroup = useCallback((group: Group) => {
    const unsweep = () => setSwept((x) => x.filter((id) => id !== group.id));

    if (group.memberUids.length === 1) {
      scheduleGroupDelete(
        group.id,
        () => repo.removeGroups([group.id], session.uid),
        () => {
          unsweep();
          toast(t('No se pudo borrar. Prueba de nuevo.'));
        },
      );
      toast(t('Grupo borrado'), {
        label: t('Deshacer'),
        run: () => {
          cancelGroupDelete(group.id);
          unsweep();
        },
      });
      return;
    }

    void (async () => {
      const r = voteDelete(group, session.uid);
      if (!r) return unsweep();
      try {
        await repo.patchGroup(group.id, r.groupPatch, r.event);
      } catch (e) {
        console.warn(e);
        unsweep();
        return toast(t('No se pudo borrar. Prueba de nuevo.'));
      }
      const voted = { ...group, deleteVotes: r.groupPatch.deleteVotes, archived: true };
      const missing = deleteVotesMissing(voted);
      toast(missing ? t('Queda en archivados: faltan {n} por confirmar', { n: missing }) : t('Grupo borrado'), {
        label: t('Deshacer'),
        run: async () => {
          const u = unvoteDelete(voted, session.uid);
          if (u) await repo.patchGroup(group.id, u.groupPatch, u.event);
          unsweep();
        },
      });
    })();
  }, [repo, session.uid]);

  /** Cuando ya aceptaron todos, el primero que lo ve lo borra de verdad. */
  useEffect(() => {
    const ready = (groups ?? []).filter((g) => everyoneAgreedToDelete(g) && !purging.current.has(g.id));
    if (!ready.length) return;
    for (const g of ready) purging.current.add(g.id);
    void repo.removeGroups(ready.map((g) => g.id), session.uid).catch((e) => {
      console.warn(e);
      for (const g of ready) purging.current.delete(g.id);
    });
  }, [groups, repo, session.uid]);

  /**
   * Limpieza de los archivados: los grupos donde quedó sola esta cuenta se borran de verdad,
   * de los compartidos salimos. No se puede deshacer, así que se pregunta antes.
   */
  const emptyArchived = useCallback(async (list: Group[]) => {
    if (!list.length) return;
    const names = list.map((g) => `${g.emoji} ${g.name}`).join(', ');
    const msg = t('¿Vaciar los archivados? Son {n}: {names}. Los grupos donde estás solo se borran con todos sus gastos; de los compartidos sales y los demás los siguen viendo. No se puede deshacer.', { n: list.length, names });
    if (!confirm(msg)) return;
    try {
      await repo.removeGroups(list.map((g) => g.id), session.uid);
      toast(t('Archivados vaciados ({n})', { n: list.length }));
    } catch (e) {
      console.warn(e);
      toast(t('No se pudieron borrar todos. Prueba de nuevo.'));
    }
  }, [repo, session.uid]);

  const handleSwipe = useCallback((index: number, action: 'archive' | 'delete') => {
    const group = visible[index];
    if (!group) return;
    setSwept((s) => (s.includes(group.id) ? s : [...s, group.id]));
    void (action === 'archive' ? archiveGroup(group) : deleteGroup(group));
  }, [visible, archiveGroup, deleteGroup]);

  const handleReorder = useCallback((from: number, to: number) => {
    const a = visible[from];
    const b = visible[to];
    if (a && b) reorder(a.id, b.id);
  }, [visible, reorder]);

  const { plus, entitlement } = usePlus();
  // Copia automática (Tabsy+): como mucho una vez por día, o cuando cambia la lista de grupos.
  useEffect(() => {
    if (groups && entitlement?.code) void runAutoBackup(repo, session, groups, entitlement.code);
  }, [groups, entitlement?.code, repo, session]);
  // Widget de Android (Tabsy+): se actualiza cuando cambian los saldos.
  useEffect(() => {
    if (groups) updateWidget(widgetContent(groups, balances, plus));
  }, [groups, balances, plus]);
  useListGestures(listRef, handleSwipe, handleReorder, (groups?.length ?? 0) > 0);

  if (!groups) return <Loading />;

  const makeDemo = async () => go(`/g/${await createDemoGroup(repo, session)}?tab=balances`);
  const archived = groups.filter((g) => g.archived && !pending.includes(g.id));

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
      <TopBar
        actions={
          <>
            <span className="hello">
              {t('Hola, {name}', { name: session.name.split(' ')[0] })}
              {plus && (
                <span className="supporter" title={t('Apoya a Tabsy con Tabsy+')} aria-label={t('Apoya a Tabsy con Tabsy+')}>
                  ⭐
                </span>
              )}
            </span>
            {(groups?.length ?? 0) > 0 && (
              <a className="round-btn small" href="#/search" aria-label={t('Buscar gastos')} title={t('Buscar gastos')}>
                <SearchIcon />
              </a>
            )}
          </>
        }
      />
      <main className="page">
        {(inst.available || inst.iosManual) && !hideInstall && (
          <section className="card install-card">
            <span className="install-icon">📲</span>
            <div className="grow">
              <b>{t('Instala la app')}</b>
              <div className="muted small">
                {inst.iosManual
                  ? t('En Safari: toca Compartir (□↑) y después "Añadir a pantalla de inicio".')
                  : t('Queda en tu pantalla de inicio y se abre como una app más.')}
              </div>
            </div>
            {!inst.iosManual && (
              <button className="btn primary" onClick={() => inst.install()}>
                {t('Instalar')}
              </button>
            )}
            <button
              className="icon-btn"
              aria-label={t('Cerrar')}
              onClick={() => {
                localStorage.setItem('tabsy:hideInstall', '1');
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
                  <div className="small muted">{t('Debes')}</div>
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
          <>
            <Empty icon="◎" title={t('Todavía no tienes grupos')}>
              {t('Crea uno para un viaje, la casa o una salida (o solo para tus gastos), o abre el link de invitación que te pasaron.')}
            </Empty>
            <button className="btn ghost wide" onClick={makeDemo}>
              🏖️ {t('Ver un ejemplo')}
            </button>
          </>
        ) : (
          <>
            <ul className="list group-list" ref={listRef}>
              {visible.map((g) => (
                <GroupRow
                  key={g.id}
                  group={g}
                  uid={session.uid}
                  seenAt={seen[g.id]}
                  onBalance={onBalance}
                  gestures
                />
              ))}
            </ul>
            {visible.length > 1 && (
              <p className="muted small gesture-hint">
                {t('Desliza una fila: → archivar · ← eliminar. Mantenla pulsada para cambiarla de lugar.')}
              </p>
            )}
          </>
        )}

        <button className="link-btn join-link" onClick={() => setJoining(true)}>
          🔗 {t('Unirme a un grupo con un link o código')}
        </button>

        <PeopleCard groups={groups} />

        {archived.length > 0 && (
          <>
            <button className="link-btn" onClick={() => setShowArchived(!showArchived)}>
              {showArchived ? t('Ocultar archivados ({n})', { n: archived.length }) : t('Ver archivados ({n})', { n: archived.length })}
            </button>
            {showArchived && (
              <>
                <button className="link-btn danger-link" onClick={() => void emptyArchived(archived)}>
                  🗑 {t('Vaciar archivados ({n})', { n: archived.length })}
                </button>
              <ul className="list archived">
                {archived.map((g) => (
                  <GroupRow
                    key={g.id}
                    group={g}
                    uid={session.uid}
                    seenAt={seen[g.id]}
                    onBalance={onBalance}
                    gestures={false}
                  />
                ))}
              </ul>
              </>
            )}
          </>
        )}
      </main>
      <button className="fab" onClick={() => go('/new')} aria-label={t('Nuevo grupo')}>
        + <span>{t('Nuevo grupo')}</span>
      </button>
      <BottomNav active="groups" />
      {joining && <JoinSheet onClose={() => setJoining(false)} />}
    </>
  );
}

/** Acceso rápido "Nuevo gasto" (atajo del ícono o #/add): directo al último grupo usado. */
export function QuickAdd() {
  const groups = useGroups();
  useEffect(() => {
    if (!groups) return;
    const g = suggestedGroup(groups);
    if (g) go(`/g/${g.id}/add`, true);
    else {
      go('/', true);
      if (groups.some((x) => !x.archived)) toast(t('Elige el grupo del gasto.'));
    }
  }, [groups]);
  return <Loading />;
}
