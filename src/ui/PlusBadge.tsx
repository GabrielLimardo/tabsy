import { t } from '../i18n/i18n';

/**
 * Marca las funciones de Tabsy+. Mientras son gratis para todos, avisa que más adelante serán de Tabsy+;
 * así nadie se sorprende cuando empiece el cobro.
 */
export function PlusBadge({ small }: { small?: boolean }) {
  const title = t('Función de Tabsy+: por ahora gratis para todos');
  return (
    <span className={`plus-badge ${small ? 'small' : ''}`} title={title} aria-label={title}>
      ⭐ Plus
    </span>
  );
}
