import { actorFor, setExpenseDeleted } from '../data/ops';
import { go } from '../app/router';
import { useActivity, useExpenses, useGroup, useSession, useStore } from '../app/store';
import { shareOf } from '../domain/balances';
import { formatDay, timeAgo, todayIso } from '../domain/text';
import { ActivityList } from '../ui/ActivityList';
import { Avatar, Empty, Loading, Money, TopBar, toast } from '../ui/ui';
import { categoryName } from '../domain/categories';
import { locale, t } from '../i18n/i18n';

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
        <Empty icon="?" title={t('Este gasto no existe')} />
      </>
    );

  const name = (id: string) => group.members.find((m) => m.id === id)?.name ?? '?';
  const shares = shareOf(e);
  const history = activity.filter((a) => a.expenseId === e.id);
  const actor = actorFor(group, session.uid, session.name);
  const who = (a: { uid: string; name: string }) => (a.uid === session.uid ? t('vos') : a.name);
  const solo = group.members.length === 1;

  const setDeleted = async (deleted: boolean) => {
    await repo.commit(setExpenseDeleted(group, e, deleted, actor));
    if (deleted) {
      toast(t('Gasto borrado'), { label: t('Deshacer'), run: () => repo.commit(setExpenseDeleted(group, { ...e, deleted: true }, false, actor)) });
      go(`/g/${groupId}`, true);
    } else toast(t('Gasto restaurado'));
  };

  return (
    <>
      <TopBar
        onBack={`/g/${groupId}`}
        actions={
          !e.deleted && (
            <>
              <button className="btn ghost" onClick={() => go(`/g/${groupId}/add?dup=${e.id}`)}>
                {t('Duplicar')}
              </button>
              <button className="btn" onClick={() => go(`/g/${groupId}/e/${e.id}/edit`)}>
                {t('Editar')}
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
          <div className="muted">
            {t(categoryName(e.category))} · {formatDay(e.date)}
          </div>
          {e.date > todayIso() && <span className="badge future">{t('a futuro: todavía no cuenta en el saldo')}</span>}
          {e.deleted && <span className="badge danger">{t('borrado')}</span>}
        </div>

        <section className="card audit">
          <div>
            <span className="muted">{t('Creado por')}</span> <b>{who(e.createdBy)}</b> · {timeAgo(e.createdAt)}
          </div>
          {e.updatedAt > e.createdAt && (
            <div>
              <span className="muted">{t('Última edición de')}</span> <b>{who(e.updatedBy)}</b> · {timeAgo(e.updatedAt)}
            </div>
          )}
        </section>

        {!solo && (
          <>
        <h4 className="day">{e.kind === 'income' ? t('Lo recibió') : e.kind === 'transfer' ? t('Pagó') : t('Pagado por')}</h4>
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
          {e.kind === 'transfer' ? t('Para') : t('Participantes')}
          {e.kind !== 'transfer' && <span className="muted small"> · {t(MODE[e.splitMode])}</span>}
        </h4>
        <ul className="list">
          {Object.entries(shares).map(([id, v]) => (
            <li key={id} className="card balance-row">
              <Avatar name={name(id)} />
              <span className="grow">
                {name(id)}
                {e.splitMode === 'shares' && <span className="muted small"> · {t('{n} partes', { n: e.split[id] })}</span>}
                {e.splitMode === 'percent' && <span className="muted small"> · {(e.split[id] / 100).toLocaleString(locale())} %</span>}
              </span>
              <Money cents={v} currency={group.currency} />
            </li>
          ))}
        </ul>
          </>
        )}

        {e.note && (
          <section className="card note">
            <div className="muted small">{t('Nota')}</div>
            {e.note}
          </section>
        )}

        <h4 className="day">{t('Historial')}</h4>
        <ActivityList events={history} groups={{ [group.id]: group }} myUid={session.uid} />

        {e.deleted ? (
          <button className="btn wide" onClick={() => setDeleted(false)}>
            {t('Restaurar gasto')}
          </button>
        ) : (
          <button
            className="btn danger wide"
            onClick={() => {
              if (confirm(t('¿Borrar "{title}"? Vas a poder deshacerlo.', { title: e.title }))) setDeleted(true);
            }}
          >
            {t('Borrar gasto')}
          </button>
        )}
      </main>
    </>
  );
}
