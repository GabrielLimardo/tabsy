import { formatMoney } from '../domain/money';
import { t } from '../i18n/i18n';

/** Cuánto del presupuesto del viaje se gastó (verde; amarillo desde el 80 %; rojo al pasarse). */
export function BudgetBar({ budget, spent, currency }: { budget: number; spent: number; currency: string }) {
  const pct = Math.round((spent / budget) * 100);
  const tone = pct > 100 ? 'neg' : pct >= 80 ? 'warn' : 'pos';
  return (
    <section className={`card budget ${tone}`}>
      <div className="budget-line">
        <span className="small">
          {t('Presupuesto')}: <b>{formatMoney(spent, currency)}</b> {t('de')} {formatMoney(budget, currency)}
        </span>
        <span className="small budget-pct">{pct} %</span>
      </div>
      <div className="bar">
        <span style={{ width: `${Math.min(100, pct)}%` }} />
      </div>
      <div className="muted small">{spent <= budget ? t('Quedan {left}', { left: formatMoney(budget - spent, currency) }) : t('Se pasaron por {over}', { over: formatMoney(spent - budget, currency) })}</div>
    </section>
  );
}
