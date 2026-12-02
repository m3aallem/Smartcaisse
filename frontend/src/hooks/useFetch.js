import { useState, useEffect, useCallback } from 'react';
import api, { getErrorMessage } from '../api/axios';

// Hook personnalisé : charge des données depuis l'API et gère loading / error.
// "refetch" permet de recharger après une modification (ajout, suppression...).
export default function useFetch(url) {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [version, setVersion] = useState(0);

  const refetch = useCallback(() => setVersion((v) => v + 1), []);

  useEffect(() => {
    // AbortController : annule la requête si le composant disparaît avant la réponse.
    const controller = new AbortController();
    setLoading(true);
    setError(null);

    api
      .get(url, { signal: controller.signal })
      .then((res) => setData(res.data))
      .catch((err) => {
        if (err.name !== 'CanceledError') setError(getErrorMessage(err));
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });

    // Fonction de nettoyage : appelée quand url change ou quand le composant est démonté.
    return () => controller.abort();
  }, [url, version]);

  return { data, setData, loading, error, refetch };
}
