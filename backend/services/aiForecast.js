// Client du service IA de prévision (Python, dossier ai/ du projet).
//
// L'API Express envoie l'historique des ventes quotidiennes au service IA, qui renvoie
// la prévision des 7 prochains jours. Trois protections :
// 1. délai maximal (AI_TIMEOUT_MS) : le tableau de bord n'attend jamais trop longtemps ;
// 2. cache en mémoire : le même historique n'est pas recalculé à chaque affichage ;
// 3. en cas d'échec, la fonction renvoie null et le contrôleur utilise la règle simple.

const CACHE_TTL_MS = 60 * 60 * 1000; // 1 heure
const cache = new Map(); // clé : empreinte de l'historique -> { expires, data }

// Empreinte de l'historique : si une vente passée change, l'empreinte change aussi.
const fingerprint = (history) =>
  `${history.length}|${history.at(-1)?.date}|${history.reduce((sum, d) => sum + d.value, 0).toFixed(3)}`;

const getAiForecast = async (history, { country = 'TN', horizon = 7 } = {}) => {
  const baseUrl = process.env.AI_SERVICE_URL;
  if (!baseUrl) return null; // service IA non configuré : on reste sur la règle simple

  const key = fingerprint(history);
  const cached = cache.get(key);
  if (cached && cached.expires > Date.now()) return cached.data;

  // AbortController : annule la requête si elle dépasse le délai.
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), Number(process.env.AI_TIMEOUT_MS) || 15000);

  try {
    const response = await fetch(`${baseUrl.replace(/\/$/, '')}/forecast`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(process.env.AI_SERVICE_KEY ? { 'X-AI-Key': process.env.AI_SERVICE_KEY } : {}),
      },
      body: JSON.stringify({ history, country, horizon }),
      signal: controller.signal,
    });
    if (!response.ok) throw new Error(`Service IA : HTTP ${response.status}`);
    const data = await response.json();
    cache.set(key, { expires: Date.now() + CACHE_TTL_MS, data });
    return data;
  } catch (error) {
    console.warn(`Prévision IA indisponible, règle simple utilisée : ${error.message}`);
    return null;
  } finally {
    clearTimeout(timer);
  }
};

// Réveille le service IA au démarrage (sur l'offre gratuite de Render, il se met en veille).
const warmUpAiService = () => {
  const baseUrl = process.env.AI_SERVICE_URL;
  if (baseUrl) fetch(`${baseUrl.replace(/\/$/, '')}/health`).catch(() => {});
};

module.exports = { getAiForecast, warmUpAiService };
