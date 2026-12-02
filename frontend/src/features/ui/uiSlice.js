import { createSlice } from '@reduxjs/toolkit';

const THEME_KEY = 'smartcaisse_theme';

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
  initialState: { theme: initialTheme() },
  reducers: {
    toggleTheme(state) {
      state.theme = state.theme === 'dark' ? 'light' : 'dark';
      try {
        localStorage.setItem(THEME_KEY, state.theme);
      } catch {
        /* stockage indisponible (navigation privée) : le thème n'est simplement pas mémorisé */
      }
    },
  },
});

export const { toggleTheme } = uiSlice.actions;
export default uiSlice.reducer;
