import axios from 'axios';

// Instance Axios unique pour toute l'application : l'URL de base vient de .env (VITE_API_URL).
const api = axios.create({
  baseURL: import.meta.env.VITE_API_URL || 'http://localhost:5000/api',
  headers: { 'Content-Type': 'application/json' },
});

// Le store est "injecté" depuis main.jsx (store.js importe déjà ce fichier,
// importer store.js ici créerait une dépendance circulaire).
let store;
export const injectStore = (s) => {
  store = s;
};

// Intercepteur de REQUÊTE : ajoute le jeton JWT à chaque appel si l'utilisateur est connecté.
api.interceptors.request.use((config) => {
  const token = store?.getState().auth.user?.token;
  if (token) config.headers.Authorization = `Bearer ${token}`;
  return config;
});

// Intercepteur de RÉPONSE : si l'API répond 401 (jeton expiré ou invalide) sur une requête
// authentifiée, on déconnecte l'utilisateur. La redirection vers /login est faite par ProtectedRoute.
api.interceptors.response.use(
  (response) => response,
  (error) => {
    const hadToken = Boolean(error.config?.headers?.Authorization);
    if (error.response?.status === 401 && hadToken && store) {
      store.dispatch({ type: 'auth/logout' });
    }
    return Promise.reject(error);
  }
);

// Extrait un message lisible d'une erreur Axios.
export const getErrorMessage = (error) =>
  error.response?.data?.message || error.message || 'Une erreur est survenue';

export default api;
