import { formatMoney } from '../domain/money';
import { timeAgo } from '../domain/text';
import type { ActivityEvent, Group } from '../domain/types';
import { Avatar, Empty } from './ui';

const VERB: Record<ActivityEvent['type'], string> = {
  'expense.created': 'agregó',
  'expense.updated': 'editó',
  'expense.deleted': 'borró',
  'expense.restored': 'restauró',
  'group.created': 'creó el grupo',
  'group.updated': 'cambió el grupo',
  'member.joined': '',
};

/** Feed de "lo último editado": quién, qué, cuándo y qué cambió exactamente. */
export function ActivityList({
  events,
  groups,
  myUid,
  seenAt,
  showGroup,
}: {
  events: ActivityEvent[];
  groups: Record<string, Group>;
  myUid: string;
  seenAt?: Record<string, number>;
  showGroup?: boolean;
}) {
  if (!events.length) return <Empty icon="⟳" title="Sin actividad todavía">Acá vas a ver cada gasto que se agrega, edita o borra, y quién lo hizo.</Empty>;
  return (
    <ul className="activity">
      {events.map((ev) => {
        const g = groups[ev.groupId];
        const isNew = ev.actor.uid !== myUid && ev.at > (seenAt ? (seenAt[ev.groupId] ?? 0) : Infinity);
        const link = ev.expenseId && ev.type !== 'expense.deleted' ? `#/g/${ev.groupId}/e/${ev.expenseId}` : `#/g/${ev.groupId}?tab=activity`;
        const who = ev.actor.uid === myUid ? 'Vos' : ev.actor.name;
        return (
          <li key={ev.id} className={isNew ? 'new' : ''}>
            <a href={link}>
              <Avatar name={ev.actor.name} size={34} />
              <div className="act-body">
                <div className="act-line">
                  {ev.type === 'member.joined' ? (
                    <b>{ev.title}</b>
                  ) : (
                    <>
                      <b>{who}</b> {VERB[ev.type]} {ev.type.startsWith('expense') && <b>{ev.title}</b>}
                      {ev.amount != null && ev.type === 'expense.created' && g && <> · {formatMoney(ev.amount, g.currency)}</>}
                    </>
                  )}
                </div>
                {ev.changes?.length ? (
                  <ul className="changes">
                    {ev.changes.map((c) => (
                      <li key={c.field}>
                        <span className="muted">{c.label}:</span> <s>{c.before || '—'}</s> → <span>{c.after || '—'}</span>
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
                  {isNew && <span className="badge">nuevo</span>}
                </div>
              </div>
            </a>
          </li>
        );
      })}
    </ul>
  );
}
