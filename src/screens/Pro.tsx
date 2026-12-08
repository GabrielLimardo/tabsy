import { useEffect } from 'react';
import { PRO_FEATURES, PRO_PRICE, usePro } from '../app/monetization';
import { track } from '../app/analytics';
import { t } from '../i18n/i18n';
import { TopBar } from '../ui/ui';

/** Tabsy Pro: pago único, sin publicidad. Qué más trae se define después (PRO_FEATURES). */
export function Pro() {
  const pro = usePro();
  useEffect(() => track('pro_viewed'), []);
  return (
    <>
      <TopBar onBack="/profile" title="Tabsy Pro" />
      <main className="page form">
        <section className="card pro-card">
          <div className="pro-badge">✦ PRO</div>
          <h2>{pro ? t('Ya tienes Tabsy Pro. ¡Gracias!') : t('Tabsy sin publicidad')}</h2>
          <p className="muted">{t('Un solo pago, para siempre. Ayuda a que Tabsy siga siendo gratis para todos.')}</p>
          <ul className="pro-list">
            {PRO_FEATURES.map((f) => (
              <li key={f}>✓ {t(f)}</li>
            ))}
            <li className="muted">＋ {t('Más funciones: próximamente')}</li>
          </ul>
          {!pro && (
            <button className="btn primary big wide" disabled={!PRO_PRICE}>
              {PRO_PRICE ? t('Comprar por {price}', { price: PRO_PRICE }) : t('Próximamente')}
            </button>
          )}
        </section>
      </main>
    </>
  );
}
