import { useEffect, useState } from 'react';
import { go } from '../app/router';
import { useSession, useStore } from '../app/store';
import { Empty, Loading, TopBar } from '../ui/ui';
import { t } from '../i18n/i18n';

/** Link de invitación: suma la cuenta al grupo y lleva a elegir "quién sos". */
export function Join({ groupId }: { groupId: string }) {
  const { repo } = useStore();
  const session = useSession();
  const [error, setError] = useState('');
  useEffect(() => {
    repo
      .join(groupId, session.uid)
      .then(() => go(`/g/${groupId}`, true))
      .catch((e: Error) => setError(e.message));
  }, [repo, groupId, session.uid]);
  return (
    <>
      <TopBar onBack="/" />
      {error ? (
        <Empty icon="⚠" title={t('No pudimos sumarte al grupo')}>
          {t(error)}
        </Empty>
      ) : (
        <Loading />
      )}
    </>
  );
}
