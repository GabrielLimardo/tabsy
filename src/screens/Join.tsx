import { useEffect, useState } from 'react';
import { go } from '../app/router';
import { useSession, useStore } from '../app/store';
import { INVITE_INVALID } from '../data/ops';
import { Empty, Loading, TopBar } from '../ui/ui';
import { t } from '../i18n/i18n';

/**
 * Link de invitación (#/join/<grupo>/<código>): suma la cuenta al grupo, gasta un uso del link
 * y lleva a elegir "quién sos". Los links viejos sin código ya no sirven.
 */
export function Join({ groupId, code }: { groupId: string; code?: string }) {
  const { repo } = useStore();
  const session = useSession();
  const [error, setError] = useState(code ? '' : INVITE_INVALID);
  useEffect(() => {
    if (!code) return;
    repo
      .join(groupId, code, session.uid)
      .then(() => go(`/g/${groupId}`, true))
      .catch((e: Error) => setError(e.message));
  }, [repo, groupId, code, session.uid]);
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
