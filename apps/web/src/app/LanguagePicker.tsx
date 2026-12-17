import { useTranslation } from 'react-i18next';
import { LANGS, type Lang } from '@qg/shared';
import { LANG_NAMES, setLang } from '../i18n';

/** Three big buttons - faster one-handed than a dropdown. */
export function LanguagePicker() {
  const { i18n } = useTranslation();
  const current = i18n.language as Lang;

  return (
    <div className="lang-row" role="group" aria-label="Language">
      {LANGS.map((lang) => (
        <button
          key={lang}
          type="button"
          className={'lang-btn' + (current === lang ? ' is-active' : '')}
          aria-pressed={current === lang}
          onClick={() => void setLang(lang)}
          /* Each name renders in its own script regardless of the UI
             language, so the lang attribute is set per button. */
          lang={lang}
        >
          {LANG_NAMES[lang]}
        </button>
      ))}
    </div>
  );
}
