import { useState } from 'react';
import { track } from '../app/analytics';
import { useAllExpenses, useSession, useStore } from '../app/store';
import { actorFor, createExpense } from '../data/ops';
import { formatMoney } from '../domain/money';
import { balancesByPerson, unlinkedPeopleWithDebts, type PersonBalance } from '../domain/people';
import { todayIso } from '../domain/text';
import type { Group } from '../domain/types';
import { t } from '../i18n/i18n';
import { MemberAvatar, celebrate, memberOfUid, toast } from './ui';

/**
 * "Con cada persona": cuánto te debe (o le debés a) cada uno sumando todos los grupos que comparten,
 * y un botón para dejar todo saldado de una vez (registra un pago en cada grupo).
 */
export function PeopleCard({ groups }: { groups: Group[] }) {
  const { repo } = useStore();
  const session = useSession();
  const shared = groups.filter((g) => !g.archived && g.members.length > 1 && g.links[session.uid]);
  const expenses = useAllExpenses(shared.map((g) => g.id));
  const [open, setOpen] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  if (!expenses) return null;
  const people = balancesByPerson(shared, expenses, session.uid, todayIso());
  const unlinked = unlinkedPeopleWithDebts(shared, expenses, session.uid, todayIso());
  if (!people.length && !unlinked) return null;
  const byId = new Map(shared.map((g) => [g.id, g]));

  const settleAll = async (p: PersonBalance) => {
    const total = Object.entries(p.net)
      .map(([cur, v]) => formatMoney(Math.abs(v), cur))
      .join(' + ');
    if (!confirm(t('¿Registrar como pagado todo lo pendiente con {name} ({total})? Se anota un pago en cada grupo.', { name: p.name, total }))) return;
    setBusy(true);
    try {
      for (const d of p.debts) {
        const g = byId.get(d.groupId)!;
        const nm = (id: string) => g.members.find((m) => m.id === id)?.name ?? '?';
        const title = t('Pago de {from} a {to}', { from: nm(d.from), to: nm(d.to) });
        await repo.commit(
          createExpense(g, { kind: 'transfer', title, category: '⇄', amount: d.amount, date: todayIso(), payers: { [d.from]: d.amount }, splitMode: 'amounts', split: { [d.to]: d.amount } }, actorFor(g, session.uid, session.name)),
        );
      }
      track('settle_all', { groups: new Set(p.debts.map((d) => d.groupId)).size });
      celebrate(t('¡Ya estás en paz con {name}! 🎉', { name: p.name }));
      setOpen(null);
    } catch (e) {
      console.warn(e);
      toast(t('No se pudo registrar el pago.'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <h4 className="day">{t('Con cada persona')}</h4>
      <ul className="list">
        {people.map((p) => {
          const nGroups = new Set(p.debts.map((d) => d.groupId)).size;
          return (
          <li key={p.uid} className="card person-bal">
            <button className="person-bal-head" onClick={() => setOpen(open === p.uid ? null : p.uid)} aria-expanded={open === p.uid}>
              <MemberAvatar member={memberOfUid(byId.get(p.debts[0].groupId), p.uid)} name={p.name} />
              <span className="grow">
                <b>{p.name}</b>
                <span className="muted small"> · {nGroups === 1 ? t('1 grupo') : t('{n} grupos', { n: nGroups })}</span>
              </span>
              <span className="person-net">
                {Object.entries(p.net).map(([cur, v]) => (
                  <span key={cur} className={v > 0 ? 'pos' : v < 0 ? 'neg' : 'muted'}>
                    {v > 0 ? t('te debe') : v < 0 ? t('le debes') : t('en paz')} {formatMoney(Math.abs(v), cur)}
                  </span>
                ))}
              </span>
            </button>
            {open === p.uid && (
              <div className="person-bal-body">
                {p.debts.map((d, i) => {
                  const g = byId.get(d.groupId)!;
                  return (
                    <a key={i} href={`#/g/${g.id}?tab=balances`} className="small person-debt">
                      <span className="grow">
                        {g.emoji} {g.name}
                      </span>
                      <span className={d.owedToMe ? 'pos' : 'neg'}>
                        {d.owedToMe ? '+' : '−'}
                        {formatMoney(d.amount, d.currency)}
                      </span>
                    </a>
                  );
                })}
                <button className="btn primary wide" disabled={busy} onClick={() => settleAll(p)}>
                  {t('Saldar todo con {name}', { name: p.name })}
                </button>
              </div>
            )}
          </li>
          );
        })}
      </ul>
      {unlinked > 0 && (
        <p className="muted small">
          {unlinked === 1
            ? t('1 persona sin cuenta en Tabsy no aparece aquí: su saldo está dentro de su grupo.')
            : t('{n} personas sin cuenta en Tabsy no aparecen aquí: su saldo está dentro de cada grupo.', { n: unlinked })}
        </p>
      )}
    </>
  );
}
