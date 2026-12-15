// Client du service IA (Python, dossier ai/ du projet).
//
// L'API Express envoie des données au service IA (historique des ventes, commandes...) et
// reçoit ses analyses. Trois protections pour chaque appel :
// 1. délai maximal (AI_TIMEOUT_MS) : le tableau de bord n'attend jamais trop longtemps ;
// 2. cache en mémoire : les mêmes données ne sont pas recalculées à chaque affichage ;
// 3. en cas d'échec, la fonction renvoie null et l'appelant utilise une solution de secours.

const CACHE_TTL_MS = 60 * 60 * 1000; // 1 heure
const cache = new Map(); // clé -> { expires, data }

const baseUrl = () => (process.env.AI_SERVICE_URL || '').replace(/\/$/, '');

// Appel générique d'une route du service IA, avec cache, délai maximal et repli.
const callAi = async (path, body, cacheKey) => {
  if (!baseUrl()) return null; // service IA non configuré

  const cached = cache.get(cacheKey);
  if (cached && cached.expires > Date.now()) return cached.data;

  // AbortController : annule la requête si elle dépasse le délai.
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), Number(process.env.AI_TIMEOUT_MS) || 15000);

  try {
    const response = await fetch(`${baseUrl()}${path}`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(process.env.AI_SERVICE_KEY ? { 'X-AI-Key': process.env.AI_SERVICE_KEY } : {}),
      },
      body: JSON.stringify(body),
      signal: controller.signal,
    });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const data = await response.json();
    cache.set(cacheKey, { expires: Date.now() + CACHE_TTL_MS, data });
    return data;
  } catch (error) {
    console.warn(`Service IA indisponible (${path}) : ${error.message}`);
    return null;
  } finally {
    clearTimeout(timer);
  }
};

// Prévision des ventes. Empreinte de l'historique : si une vente passée change, elle change aussi.
const getAiForecast = (history, { country = 'TN', horizon = 7 } = {}) => {
  const total = history.reduce((sum, d) => sum + d.value, 0).toFixed(3);
  const key = `forecast|${history.length}|${history.at(-1)?.date}|${total}`;
  return callAi('/forecast', { history, country, horizon }, key);
};

// Analyse du menu et des paniers. `fingerprint` résume les données (nombre de commandes, dernière date...).
const getAiMenuInsights = (orders, products, fingerprint) =>
  callAi('/menu-insights', { orders, products }, `menu|${fingerprint}`);

// Détection d'anomalies (annulations, journées inhabituelles, produits en chute).
const getAiAnomalies = (orders, end, fingerprint) => callAi('/anomalies', { orders, end }, `anomalies|${fingerprint}`);

// Compréhension d'une question du gérant (intention + période, produit, serveur).
const understandQuestion = (question, today, products, servers) =>
  callAi('/assistant/understand', { question, today, products, servers }, `ask|${today}|${question.toLowerCase()}`);

// Réveille le service IA au démarrage (sur l'offre gratuite de Render, il se met en veille).
const warmUpAiService = () => {
  if (baseUrl()) fetch(`${baseUrl()}/health`).catch(() => {});
};

module.exports = { getAiForecast, getAiMenuInsights, getAiAnomalies, understandQuestion, warmUpAiService };
