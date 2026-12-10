import { useEffect, useState } from 'react';
import { isIOS, isInstalled } from '../app/install';
import { go, inviteUrl } from '../app/router';
import { useSession, useStore } from '../app/store';
import { INVITE_INVALID } from '../data/ops';
import { Empty, Loading, TopBar, copyText } from '../ui/ui';
import { t } from '../i18n/i18n';

/**
 * Link de invitación (#/join/<grupo>/<código>): suma la cuenta al grupo, gasta un uso del link
 * y lleva a elegir "quién eres". Los links viejos sin código ya no sirven.
 *
 * En el iPhone los links se abren siempre en Safari, y la app de la pantalla de inicio tiene su propia
 * sesión: si se uniera solo, el link (de un uso) se gastaría en Safari y la app quedaría afuera.
 * Por eso ahí se pregunta primero dónde unirse.
 */
export function Join({ groupId, code }: { groupId: string; code?: string }) {
  const { repo } = useStore();
  const session = useSession();
  const [error, setError] = useState(code ? '' : INVITE_INVALID);
  const [ask, setAsk] = useState(() => !!code && isIOS() && !isInstalled());
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    if (!code || ask) return;
    repo
      .join(groupId, code, session.uid)
      .then(() => go(`/g/${groupId}`, true))
      .catch((e: Error) => setError(e.message));
  }, [repo, groupId, code, session.uid, ask]);

  if (ask && code)
    return (
      <>
        <TopBar onBack="/" />
        <main className="page join-choice">
          <Empty icon="🔗" title={t('Te invitaron a un grupo')}>
            {t('¿Tienes Tabsy en la pantalla de inicio? Únete desde ahí, así el grupo aparece en la app.')}
          </Empty>
          {copied ? (
            <section className="card steps">
              <b>{t('Link copiado ✓')}</b>
              <ol>
                <li>{t('Abre Tabsy desde el icono de la pantalla de inicio.')}</li>
                <li>{t('Toca "Unirme a un grupo con un link o código".')}</li>
                <li>{t('Toca "Pegar".')}</li>
              </ol>
            </section>
          ) : (
            <button
              className="btn primary big wide"
              onClick={async () => {
                await copyText(inviteUrl(groupId, code), t('Link copiado'));
                setCopied(true);
              }}
            >
              📲 {t('Tengo la app: copiar el link')}
            </button>
          )}
          <button className="btn ghost wide" onClick={() => setAsk(false)}>
            {t('Unirme aquí, en el navegador')}
          </button>
          <p className="muted small center">{t('Si quieres tenerla como app: Compartir (□↑) → "Añadir a pantalla de inicio", y después únete desde ahí.')}</p>
        </main>
      </>
    );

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
