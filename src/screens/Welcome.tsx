import { useState } from 'react';
import { useStore } from '../app/store';
import { LangSelect } from '../ui/LangSelect';
import { t } from '../i18n/i18n';

export function Welcome() {
  const { repo } = useStore();
  const [name, setName] = useState('');
  const [error, setError] = useState('');
  const cloud = repo.mode === 'cloud';

  const start = async (withGoogle = false) => {
    setError('');
    try {
      await repo.signIn(withGoogle ? undefined : name);
    } catch (e) {
      setError((e as Error).message);
    }
  };

  return (
    <main className="welcome">
      <LangSelect compact />
      <img src="/icon.svg" alt="" width={84} height={84} />
      <h1>Tabsy</h1>
      <p className="lead">{t('Gastos compartidos sin discusiones. Desde el móvil o el navegador, y siempre sabés quién cambió qué.')}</p>
      <ul className="features">
        <li>⟳ {t('Historial de cada cambio: quién, cuándo y qué')}</li>
        <li>◎ {t('Tu saldo en cada grupo de un vistazo')}</li>
        <li>📊 {t('Estadísticas: en qué se va la plata')}</li>
        <li>⇄ {t('Liquidación con el mínimo de pagos')}</li>
      </ul>
      <form
        className="stack"
        onSubmit={(e) => {
          e.preventDefault();
          if (name.trim()) start();
        }}
      >
        <label className="field">
          <span>{t('¿Cómo te llamás?')}</span>
          <input autoFocus value={name} onChange={(e) => setName(e.target.value)} placeholder={t('Tu nombre')} />
        </label>
        <button className="btn primary big" disabled={!name.trim()}>
          {t('Empezar')}
        </button>
        {cloud ? (
          <p className="hint">{t('Sin cuenta ni contraseña. Si cambiás de celular, pedile a tu grupo un link nuevo y elegí tu nombre de nuevo.')}</p>
        ) : (
          <p className="hint">{t('Modo local: los datos quedan solo en este navegador. Configurá Firebase para sincronizar entre dispositivos.')}</p>
        )}
      </form>
      {cloud && repo.canUseGoogle && (
        <button className="btn ghost wide" onClick={() => start(true)}>
          {t('Entrar con Google')}
        </button>
      )}
      {error && <p className="error">{error}</p>}
    </main>
  );
}
