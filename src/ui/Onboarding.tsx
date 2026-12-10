import { useState } from 'react';
import { ANALYTICS_AVAILABLE, setAnalyticsConsent } from '../app/analytics';
import { createDemoGroup } from '../app/demoGroup';
import { go } from '../app/router';
import { useSession, useStore } from '../app/store';
import { t } from '../i18n/i18n';

const KEY = 'tabsy:onboarded';
export const needsOnboarding = () => localStorage.getItem(KEY) !== '1';

/** Bienvenida de 3 pasos la primera vez: qué hace la app, en pocas palabras, y un ejemplo para probar. */
export function Onboarding({ onDone }: { onDone: () => void }) {
  const { repo } = useStore();
  const session = useSession();
  const [step, setStep] = useState(0);
  const [stats, setStats] = useState(false);
  const [busy, setBusy] = useState(false);
  const steps = [
    { icon: '🧾', title: t('Carga un gasto'), text: t('Quién pagó, cuánto y entre quiénes. Puedes sumar partes, cambiar de moneda o escanear el ticket.') },
    { icon: '🔗', title: t('Invita con link o QR'), text: t('Cada uno lo ve y carga desde su teléfono, sin registrarse. Todo queda firmado con su nombre.') },
    { icon: '⇄', title: t('Mira quién le paga a quién'), text: t('Tabsy calcula el mínimo de pagos para quedar en paz y te ayuda a recordarlo por WhatsApp.') },
  ];
  const finish = async (demo: boolean) => {
    setBusy(true);
    localStorage.setItem(KEY, '1');
    if (ANALYTICS_AVAILABLE) setAnalyticsConsent(stats);
    try {
      if (demo) go(`/g/${await createDemoGroup(repo, session)}?tab=balances`);
    } finally {
      onDone();
    }
  };
  const last = step === steps.length - 1;
  const s = steps[step];
  return (
    <div className="onboarding" role="dialog" aria-label={t('Bienvenida')}>
      <button className="link-btn onb-skip" onClick={() => finish(false)}>
        {t('Saltar')}
      </button>
      <div className="onb-icon">{s.icon}</div>
      <h2>{s.title}</h2>
      <p className="muted">{s.text}</p>
      <div className="onb-dots" aria-hidden="true">
        {steps.map((_, i) => (
          <span key={i} className={i === step ? 'on' : ''} />
        ))}
      </div>
      {last && ANALYTICS_AVAILABLE && (
        <label className="check onb-stats small">
          <input type="checkbox" checked={stats} onChange={(e) => setStats(e.target.checked)} />
          <span>{t('Mandar estadísticas de uso anónimas para mejorar Tabsy (nunca nombres ni importes).')}</span>
        </label>
      )}
      {last ? (
        <div className="onb-actions">
          <button className="btn primary big wide" disabled={busy} onClick={() => finish(true)}>
            🏖️ {t('Probar con un ejemplo')}
          </button>
          <button className="btn ghost wide" disabled={busy} onClick={() => finish(false)}>
            {t('Empezar de cero')}
          </button>
        </div>
      ) : (
        <button className="btn primary big wide" onClick={() => setStep(step + 1)}>
          {t('Siguiente')}
        </button>
      )}
    </div>
  );
}
