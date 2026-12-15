import { useEffect, useState } from 'react';
import api from '../api/axios';

// Suggestions de la caisse : produits souvent achetés avec ceux du panier (analyse des paniers IA).
// On attend 300 ms après le dernier ajout avant d'appeler l'API (« debounce ») : si le serveur
// ajoute 3 produits très vite, on ne fait qu'un seul appel.
export default function useSuggestions(items) {
  const [suggestions, setSuggestions] = useState([]);
  const ids = items.map((i) => i.product._id).sort().join(',');

  useEffect(() => {
    if (!ids) return undefined;
    const controller = new AbortController();
    const timer = setTimeout(() => {
      api
        .get('/products/suggestions', { params: { ids }, signal: controller.signal })
        .then((res) => setSuggestions(res.data))
        .catch(() => setSuggestions([])); // sans suggestion, la caisse fonctionne normalement
    }, 300);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [ids]);

  // Panier vide : pas de suggestion (valeur dérivée, sans modifier le state dans l'effet).
  return ids ? suggestions : [];
}
