import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { Provider } from 'react-redux';
import { BrowserRouter } from 'react-router-dom';
import { store } from './app/store';
import { injectStore } from './api/axios';
import App from './App';
import './index.css';

// Donne au fichier axios.js l'accès au store (lecture du jeton, déconnexion sur 401).
injectStore(store);

createRoot(document.getElementById('root')).render(
  <StrictMode>
    {/* Provider rend le store Redux accessible à tous les composants */}
    <Provider store={store}>
      {/* BrowserRouter active le routage côté client */}
      <BrowserRouter>
        <App />
      </BrowserRouter>
    </Provider>
  </StrictMode>
);
