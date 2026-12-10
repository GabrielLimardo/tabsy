import { linkEvent } from '../data/ops';
import { useSession, useStore } from '../app/store';
import { suggestSeat } from '../domain/people';
import type { Group } from '../domain/types';
import { t } from '../i18n/i18n';

export function WhoAmI({ group }: { group: Group }) {
  const { repo } = useStore();
  const session = useSession();
  const taken = new Set(Object.entries(group.links).filter(([uid]) => uid !== session.uid).map(([, m]) => m));
  const suggested = suggestSeat(group, session.uid, session.name);
  const pick = async (memberId: string) => {
    const { groupPatch, event } = linkEvent(group, { uid: session.uid, name: session.name }, memberId);
    await repo.patchGroup(group.id, groupPatch, event);
  };
  return (
    <section className="card whoami">
      <h3>{t('¿Quién eres en este grupo?')}</h3>
      <p className="muted small">{t('Así tus cambios quedan firmados con tu nombre y ves tu saldo.')}</p>
      <div className="chips">
        {group.members.map((m) => (
          <button key={m.id} className="chip" style={m.id === suggested ? { borderColor: 'var(--accent)' } : undefined} onClick={() => pick(m.id)}>
            {m.name}
            {m.id === suggested && <span className="muted small"> · {t('¿eres tú?')}</span>}
            {taken.has(m.id) && <span className="muted small"> · {t('ya en uso')}</span>}
          </button>
        ))}
      </div>
    </section>
  );
}
