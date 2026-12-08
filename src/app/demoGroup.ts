import { demoGroup } from '../data/demo';
import type { Repo, Session } from '../data/repo';
import { todayIso } from '../domain/text';
import { t } from '../i18n/i18n';
import { track } from './analytics';

/** Crea el grupo de ejemplo (en el idioma de la app) y devuelve su id. */
export async function createDemoGroup(repo: Repo, session: Session): Promise<string> {
  const r = demoGroup(
    { uid: session.uid, name: session.name },
    { group: t('Ejemplo: viaje a la costa'), friends: [t('Lucía'), t('Tomás')], expenses: [t('Hotel'), t('Súper'), t('Cena'), t('Gasolina')] },
    'EUR',
    todayIso(),
  );
  await repo.addGroup(r.group, r.event);
  for (const w of r.writes) await repo.commit(w);
  track('demo_created');
  return r.group.id;
}
