import { LANGS, lang, setLang, t, type Lang } from '../i18n/i18n';

/** Selector de idioma; al cambiar se recarga la app ya traducida. */
export function LangSelect({ compact }: { compact?: boolean }) {
  const select = (
    <select value={lang()} onChange={(e) => setLang(e.target.value as Lang)} aria-label={t('Idioma')}>
      {LANGS.map(([code, label]) => (
        <option key={code} value={code}>
          {label}
        </option>
      ))}
    </select>
  );
  if (compact) return <div className="lang-compact">🌐 {select}</div>;
  return (
    <label className="field">
      <span>{t('Idioma')}</span>
      {select}
    </label>
  );
}
