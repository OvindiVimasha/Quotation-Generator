/**
 * i18n setup. All three languages are wired from the start so no string
 * ever gets hard-coded into a component.
 */
import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';
import type { Lang } from '@qg/shared';
import { LANGS } from '@qg/shared';

import en from './locales/en.json';
import si from './locales/si.json';
import ta from './locales/ta.json';

const STORAGE_KEY = 'qg.lang';

/** Saved choice first, then the phone's language, then English. */
export function detectLang(): Lang {
  const saved = localStorage.getItem(STORAGE_KEY);
  if (saved && (LANGS as readonly string[]).includes(saved)) return saved as Lang;

  for (const nav of navigator.languages ?? [navigator.language]) {
    const base = nav.toLowerCase().split('-')[0];
    if (base && (LANGS as readonly string[]).includes(base)) return base as Lang;
  }
  return 'en';
}

/**
 * Sets <html lang>, which switches --font-body in tokens.css, so the whole
 * app changes script without any component knowing about fonts.
 */
export function applyLang(lang: Lang): void {
  document.documentElement.lang = lang;
  localStorage.setItem(STORAGE_KEY, lang);
}

export async function setLang(lang: Lang): Promise<void> {
  await i18n.changeLanguage(lang);
  applyLang(lang);
}

const initial = detectLang();

void i18n.use(initReactI18next).init({
  resources: {
    en: { translation: en },
    si: { translation: si },
    ta: { translation: ta },
  },
  lng: initial,
  fallbackLng: 'en',
  interpolation: { escapeValue: false }, // React escapes already
  returnNull: false,
});

applyLang(initial);

export default i18n;

/** Names are each written in their own script, never translated. */
export const LANG_NAMES: Record<Lang, string> = {
  en: 'English',
  si: 'සිංහල',
  ta: 'தமிழ்',
};
