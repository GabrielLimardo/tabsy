import { useState } from 'react';
import { useStore } from '../app/store';
import { LangSelect } from '../ui/LangSelect';
import { t } from '../i18n/i18n';
import { PRIVACY_URL, TERMS_URL } from '../app/links';

export function Welcome() {
  const { repo } = useStore();
  const [name, setName] = useState('');
  const [error, setError] = useState('');
  const [agreed, setAgreed] = useState(false);
  const cloud = repo.mode === 'cloud';

  const start = async () => {
    setError('');
    try {
      await repo.signIn(name);
    } catch (e) {
      setError((e as Error).message);
    }
  };

  return (
    <main className="welcome">
      <LangSelect compact />
      <img src="/icon.svg" alt="" width={84} height={84} />
      <h1>Tabsy</h1>
      <p className="lead">{t('Gastos compartidos sin discusiones. Desde el móvil o el navegador, y siempre sabes quién cambió qué.')}</p>
      <ul className="features">
        <li>⟳ {t('Historial de cada cambio: quién, cuándo y qué')}</li>
        <li>◎ {t('Tu saldo en cada grupo de un vistazo')}</li>
        <li>📊 {t('Estadísticas: en qué se va el dinero')}</li>
        <li>⇄ {t('Liquidación con el mínimo de pagos')}</li>
      </ul>
      <form
        className="stack"
        onSubmit={(e) => {
          e.preventDefault();
          if (name.trim() && agreed) start();
        }}
      >
        <label className="field">
          <span>{t('¿Cómo te llamas?')}</span>
          <input autoFocus value={name} onChange={(e) => setName(e.target.value)} placeholder={t('Tu nombre')} />
        </label>
        <label className="check consent">
          <input type="checkbox" checked={agreed} onChange={(e) => setAgreed(e.target.checked)} />
          <span className="small">{t('Tengo 14 años o más y acepto los términos de uso y la política de privacidad.')}</span>
        </label>
        <p className="hint legal-links">
          <a href={TERMS_URL} target="_blank" rel="noopener noreferrer">{t('Términos de uso')}</a> · <a href={PRIVACY_URL} target="_blank" rel="noopener noreferrer">{t('Privacidad')}</a>
        </p>
        <button className="btn primary big" disabled={!name.trim() || !agreed}>
          {t('Empezar')}
        </button>
        {cloud ? (
          <p className="hint">{t('Sin cuenta ni contraseña. Si cambias de móvil, pide a tu grupo un link nuevo y elige tu nombre otra vez.')}</p>
        ) : (
          <p className="hint">{t('Modo local: los datos quedan solo en este navegador. Configura Firebase para sincronizar entre dispositivos.')}</p>
        )}
      </form>
      {error && <p className="error">{error}</p>}
    </main>
  );
}
