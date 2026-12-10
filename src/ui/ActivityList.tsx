import { formatMoney } from '../domain/money';
import { timeAgo } from '../domain/text';
import type { ActivityEvent, Expense, Group } from '../domain/types';
import { actorFor, canUndo, undoEvent } from '../data/ops';
import { useSession, useStore } from '../app/store';
import { MemberAvatar, Empty, memberOfUid, toast } from './ui';
import { t } from '../i18n/i18n';

const VERB: Record<ActivityEvent['type'], string> = {
  'expense.created': 'agregó',
  'expense.updated': 'editó',
  'expense.deleted': 'borró',
  'expense.restored': 'restauró',
  'expense.commented': 'comentó',
  'group.created': 'creó el grupo',
  'group.updated': 'cambió el grupo',
  'member.joined': '',
};

/** Mismo verbo cuando lo hiciste tú ("Tú agregaste"). */
const VERB_YOU: Record<ActivityEvent['type'], string> = {
  'expense.created': 'agregaste',
  'expense.updated': 'editaste',
  'expense.deleted': 'borraste',
  'expense.restored': 'restauraste',
  'expense.commented': 'comentaste',
  'group.created': 'creaste el grupo',
  'group.updated': 'cambiaste el grupo',
  'member.joined': '',
};

/** Valores guardados en español en el historial ("Gasto", "por importes", "sí"…): se traducen al mostrarlos. */
const tr = (v: string) => v.split(', ').map((x) => t(x)).join(', ');

/** Feed de "lo último editado": quién, qué, cuándo y qué cambió exactamente. */
export function ActivityList({
  events,
  groups,
  myUid,
  seenAt,
  showGroup,
  expenses,
}: {
  events: ActivityEvent[];
  groups: Record<string, Group>;
  myUid: string;
  seenAt?: Record<string, number>;
  showGroup?: boolean;
  /** Gastos del grupo: con ellos se ofrece "Deshacer"/"Restaurar" en cada evento que se pueda revertir. */
  expenses?: Expense[];
}) {
  const { repo } = useStore();
  const session = useSession();
  const byId = new Map((expenses ?? []).map((e) => [e.id, e]));

  const undo = async (ev: ActivityEvent, g: Group) => {
    const w = undoEvent(g, ev, byId.get(ev.expenseId ?? ''), actorFor(g, session.uid, session.name));
    if (!w) return;
    if (ev.type !== 'expense.deleted' && !confirm(t('¿Deshacer este cambio? Queda anotado en la actividad.'))) return;
    await repo.commit(w);
    toast(ev.type === 'expense.deleted' ? t('Gasto restaurado') : t('Cambio deshecho'));
  };

  if (!events.length)
    return (
      <Empty icon="⟳" title={t('Sin actividad todavía')}>
        {t('Aquí verás cada gasto que se agrega, edita o borra, y quién lo hizo.')}
      </Empty>
    );
  // Solo el último evento de cada gasto se puede deshacer (los anteriores quedaron superados).
  const latest = new Set<string>();
  const seenExp = new Set<string>();
  for (const ev of events) {
    // Un comentario no cambia el gasto: no le quita el "Deshacer" a la última edición.
    if (ev.expenseId && ev.type !== 'expense.commented' && !seenExp.has(ev.expenseId)) {
      seenExp.add(ev.expenseId);
      latest.add(ev.id);
    }
  }
  return (
    <ul className="activity">
      {events.map((ev) => {
        const g = groups[ev.groupId];
        const isNew = ev.actor.uid !== myUid && ev.at > (seenAt ? (seenAt[ev.groupId] ?? 0) : Infinity);
        const link = ev.expenseId ? `#/g/${ev.groupId}/e/${ev.expenseId}` : `#/g/${ev.groupId}?tab=activity`;
        const undoable = expenses && g && latest.has(ev.id) && canUndo(g, myUid) && undoEvent(g, ev, byId.get(ev.expenseId ?? ''), { uid: myUid, name: '' }, ev.at + 1) !== null;
        const who = ev.actor.uid === myUid ? t('Tú') : ev.actor.name;
        return (
          <li key={ev.id} className={[isNew && 'new', undoable && 'has-undo'].filter(Boolean).join(' ')}>
            <a href={link}>
              <MemberAvatar member={memberOfUid(g, ev.actor.uid)} name={ev.actor.name} size={34} />
              <div className="act-body">
                <div className="act-line">
                  {ev.type === 'member.joined' ? (
                    <b>{t('{name} se unió', { name: ev.title.replace(/ se unió$/, '') })}</b>
                  ) : (
                    <>
                      <b>{who}</b> {t((ev.actor.uid === myUid ? VERB_YOU : VERB)[ev.type])} {ev.type.startsWith('expense') && <b>{ev.title}</b>}
                      {ev.amount != null && ev.type !== 'expense.updated' && ev.type !== 'expense.commented' && ev.type.startsWith('expense') && g && (
                        <span className={ev.type === 'expense.deleted' ? 'deleted-amount' : ''}> · {formatMoney(ev.amount, g.currency)}</span>
                      )}
                    </>
                  )}
                </div>
                {ev.comment && <p className="act-comment">“{ev.comment}”</p>}
                {ev.changes?.length ? (
                  <ul className="changes">
                    {ev.changes.map((c) => (
                      <li key={c.field}>
                        <span className="muted">{t(c.label)}:</span> <s>{tr(c.before) || '—'}</s> → <span>{tr(c.after) || '—'}</span>
                      </li>
                    ))}
                  </ul>
                ) : null}
                <div className="act-meta">
                  {timeAgo(ev.at)}
                  {showGroup && g && (
                    <>
                      {' '}
                      · {g.emoji} {g.name}
                    </>
                  )}
                  {isNew && <span className="badge">{t('nuevo')}</span>}
                </div>
              </div>
            </a>
            {undoable && (
              <button className="undo-btn" onClick={() => void undo(ev, g)}>
                ↶ {ev.type === 'expense.deleted' ? t('Restaurar') : t('Deshacer')}
              </button>
            )}
          </li>
        );
      })}
    </ul>
  );
}
