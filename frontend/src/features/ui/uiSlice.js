import { createSlice } from '@reduxjs/toolkit';

const THEME_KEY = 'smartcaisse_theme';
const LANG_KEY = 'smartcaisse_lang';

// Langue : français par défaut, derja (lettres arabes) si choisie.
const initialLang = () => {
  try {
    return localStorage.getItem(LANG_KEY) === 'ar' ? 'ar' : 'fr';
  } catch {
    return 'fr';
  }
};

// Thème initial : celui choisi précédemment, sinon celui du système (clair ou sombre).
const initialTheme = () => {
  try {
    const saved = localStorage.getItem(THEME_KEY);
    if (saved === 'light' || saved === 'dark') return saved;
    return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  } catch {
    return 'light';
  }
};

// Préférences d'interface partagées par toute l'application.
const uiSlice = createSlice({
  name: 'ui',
  initialState: { theme: initialTheme(), lang: initialLang() },
  reducers: {
    toggleTheme(state) {
      state.theme = state.theme === 'dark' ? 'light' : 'dark';
      try {
        localStorage.setItem(THEME_KEY, state.theme);
      } catch {
        /* stockage indisponible (navigation privée) : le thème n'est simplement pas mémorisé */
      }
    },
    setLang(state, action) {
      state.lang = action.payload === 'ar' ? 'ar' : 'fr';
      try {
        localStorage.setItem(LANG_KEY, state.lang);
      } catch {
        /* stockage indisponible : la langue n'est pas mémorisée */
      }
    },
  },
});

export const { toggleTheme, setLang } = uiSlice.actions;
export default uiSlice.reducer;
