import { useSeen } from '../app/seen';
import { useAllActivity, useGroups, useSession } from '../app/store';
import { ActivityList } from '../ui/ActivityList';
import { BottomNav, Loading, TopBar } from '../ui/ui';
import { t } from '../i18n/i18n';

/** Feed general: lo último que se cargó o editó en todos tus grupos. */
export function Activity() {
  const session = useSession();
  const groups = useGroups();
  const seen = useSeen();
  const events = useAllActivity(groups?.map((g) => g.id) ?? []);
  return (
    <>
      <TopBar title={t('Actividad')} />
      <main className="page">
        {!groups || !events ? (
          <Loading />
        ) : (
          <ActivityList events={events.slice(0, 150)} groups={Object.fromEntries(groups.map((g) => [g.id, g]))} myUid={session.uid} seenAt={seen} showGroup />
        )}
      </main>
      <BottomNav active="activity" />
    </>
  );
}
