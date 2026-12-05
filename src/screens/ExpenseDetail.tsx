import { actorFor, setExpenseDeleted } from '../data/ops';
import { go } from '../app/router';
import { useActivity, useExpenses, useGroup, useSession, useStore } from '../app/store';
import { shareOf } from '../domain/balances';
import { formatDay, timeAgo } from '../domain/text';
import { ActivityList } from '../ui/ActivityList';
import { Avatar, Empty, Loading, Money, TopBar, toast } from '../ui/ui';

const MODE = { equal: 'a partes iguales', shares: 'por partes', amounts: 'por importes', percent: 'por porcentaje' } as const;

export function ExpenseDetail({ groupId, expenseId }: { groupId: string; expenseId: string }) {
  const { repo } = useStore();
  const session = useSession();
  const group = useGroup(groupId);
  const expenses = useExpenses(groupId);
  const activity = useActivity(groupId);
  if (!group || !expenses || !activity) return <Loading />;
  const e = expenses.find((x) => x.id === expenseId);
  if (!e)
    return (
      <>
        <TopBar onBack={`/g/${groupId}`} />
        <Empty icon="?" title="Este gasto no existe" />
      </>
    );

  const name = (id: string) => group.members.find((m) => m.id === id)?.name ?? '?';
  const shares = shareOf(e);
  const history = activity.filter((a) => a.expenseId === e.id);
  const actor = actorFor(group, session.uid, session.name);
  const who = (a: { uid: string; name: string }) => (a.uid === session.uid ? 'vos' : a.name);

  const setDeleted = async (deleted: boolean) => {
    await repo.commit(setExpenseDeleted(group, e, deleted, actor));
    if (deleted) {
      toast('Gasto borrado', { label: 'Deshacer', run: () => repo.commit(setExpenseDeleted(group, { ...e, deleted: true }, false, actor)) });
      go(`/g/${groupId}`, true);
    } else toast('Gasto restaurado');
  };

  return (
    <>
      <TopBar
        onBack={`/g/${groupId}`}
        actions={
          !e.deleted && (
            <>
              <button className="btn ghost" onClick={() => go(`/g/${groupId}/add?dup=${e.id}`)}>
                Duplicar
              </button>
              <button className="btn" onClick={() => go(`/g/${groupId}/e/${e.id}/edit`)}>
                Editar
              </button>
            </>
          )
        }
      />
      <main className="page">
        <div className="expense-head">
          <span className="cat big">{e.category}</span>
          <h1>{e.title}</h1>
          <Money cents={e.amount} currency={group.currency} />
          <div className="muted">{formatDay(e.date)}</div>
          {e.deleted && <span className="badge danger">borrado</span>}
        </div>

        <section className="card audit">
          <div>
            <span className="muted">Creado por</span> <b>{who(e.createdBy)}</b> · {timeAgo(e.createdAt)}
          </div>
          {e.updatedAt > e.createdAt && (
            <div>
              <span className="muted">Última edición de</span> <b>{who(e.updatedBy)}</b> · {timeAgo(e.updatedAt)}
            </div>
          )}
        </section>

        <h4 className="day">{e.kind === 'income' ? 'Lo recibió' : e.kind === 'transfer' ? 'Pagó' : 'Pagado por'}</h4>
        <ul className="list">
          {Object.entries(e.payers).map(([id, v]) => (
            <li key={id} className="card balance-row">
              <Avatar name={name(id)} />
              <span className="grow">{name(id)}</span>
              <Money cents={v} currency={group.currency} />
            </li>
          ))}
        </ul>

        <h4 className="day">
          {e.kind === 'transfer' ? 'Para' : 'Participantes'}
          {e.kind !== 'transfer' && <span className="muted small"> · {MODE[e.splitMode]}</span>}
        </h4>
        <ul className="list">
          {Object.entries(shares).map(([id, v]) => (
            <li key={id} className="card balance-row">
              <Avatar name={name(id)} />
              <span className="grow">
                {name(id)}
                {e.splitMode === 'shares' && <span className="muted small"> · {e.split[id]} partes</span>}
                {e.splitMode === 'percent' && <span className="muted small"> · {(e.split[id] / 100).toLocaleString('es-ES')} %</span>}
              </span>
              <Money cents={v} currency={group.currency} />
            </li>
          ))}
        </ul>

        {e.note && (
          <section className="card note">
            <div className="muted small">Nota</div>
            {e.note}
          </section>
        )}

        <h4 className="day">Historial</h4>
        <ActivityList events={history} groups={{ [group.id]: group }} myUid={session.uid} />

        {e.deleted ? (
          <button className="btn wide" onClick={() => setDeleted(false)}>
            Restaurar gasto
          </button>
        ) : (
          <button
            className="btn danger wide"
            onClick={() => {
              if (confirm(`¿Borrar "${e.title}"? Vas a poder deshacerlo.`)) setDeleted(true);
            }}
          >
            Borrar gasto
          </button>
        )}
      </main>
    </>
  );
}
