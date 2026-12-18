// Traduction de l'interface : français (langue d'origine) et derja tunisienne en lettres arabes.
//
// Style "gettext" : la clé est le texte français lui-même. t('Caisse') renvoie "Caisse" en
// français et "الكاسة" en derja. Une phrase absente du dictionnaire reste en français (jamais
// d'écran vide) ; "npm run i18n:check" liste les phrases encore à traduire.
//
// Variables : t('{n} commandes', { n: 3 }).
import { useMemo } from 'react';
import { useSelector } from 'react-redux';
import ar from './ar';

const DICTS = { ar };

export const LANGS = [
  { code: 'fr', label: 'FR', dir: 'ltr' },
  { code: 'ar', label: 'دارجة', dir: 'rtl' },
];

export const dirOf = (lang) => (lang === 'ar' ? 'rtl' : 'ltr');

const fill = (text, vars) =>
  vars ? text.replace(/\{(\w+)\}/g, (m, k) => (vars[k] !== undefined && vars[k] !== null ? String(vars[k]) : m)) : text;

export function translate(lang, key, vars) {
  const found = DICTS[lang]?.[key];
  return fill(found ?? key, vars);
}

// Hook : const t = useT(); t('Caisse'); t.lang -> 'fr' | 'ar'
export function useT() {
  const lang = useSelector((state) => state.ui.lang);
  return useMemo(() => Object.assign((key, vars) => translate(lang, key, vars), { lang }), [lang]);
}
