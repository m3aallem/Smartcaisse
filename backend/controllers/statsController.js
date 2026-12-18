const Order = require('../models/Order');
const Product = require('../models/Product');
const Review = require('../models/Review');
const asyncHandler = require('../utils/asyncHandler');
const { getAiForecast, getAiAnomalies } = require('../services/aiService');

// La Tunisie est à UTC+1 toute l'année (pas d'heure d'été).
const TZ = 'Africa/Tunis';
const OFFSET_MS = 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;

// Minuit (heure de Tunis) du jour de "date", exprimé en UTC.
const startOfDayTunis = (date) => {
  const local = new Date(date.getTime() + OFFSET_MS);
  local.setUTCHours(0, 0, 0, 0);
  return new Date(local.getTime() - OFFSET_MS);
};
// Clé "AAAA-MM-JJ" d'une date, en heure de Tunis (même format que $dateToString plus bas).
const dayKey = (date) => new Date(date.getTime() + OFFSET_MS).toISOString().slice(0, 10);
const round3 = (n) => Math.round(n * 1000) / 1000;
const HISTORY_DAYS = 730; // historique envoyé au modèle IA : 2 ans, pour qu’il ait vu la saison précédente (fin d’été, Ramadan)
const FORECAST_DAYS = 7;

// Prévision simple : moyenne du chiffre d'affaires du même jour de la semaine
// sur les 4 semaines précédentes (ex : pour un vendredi, les 4 derniers vendredis).
const forecastFor = (targetDayStart, revenueByDay) => {
  const values = [1, 2, 3, 4]
    .map((w) => revenueByDay[dayKey(new Date(targetDayStart.getTime() - w * 7 * DAY_MS))])
    .filter((v) => v !== undefined);
  if (values.length === 0) return null;
  return round3(values.reduce((s, v) => s + v, 0) / values.length);
};

// Heure de Tunis au format ISO sans fuseau (ex : "2026-12-14T20:15:00"), pour que le service IA
// découpe les journées à minuit heure de Tunis et non à minuit UTC.
const tunisIso = (date) => new Date(date.getTime() + OFFSET_MS).toISOString().slice(0, 19);

// Détection d'anomalies par le service IA (commandes payées ET annulées).
// 120 jours : le détecteur de journées inhabituelles a besoin de 4 semaines pour calculer la
// normale de chaque jour, puis d'au moins 3 semaines d'historique pour connaître les variations
// habituelles du café, en plus des 14 jours examinés (63 jours minimum).
const ANOMALY_DAYS = 120;
const fetchAiAnomalies = async (todayStart) => {
  const since = new Date(todayStart.getTime() - ANOMALY_DAYS * DAY_MS);
  const orders = await Order.find({ createdAt: { $gte: since, $lt: todayStart } }, 'createdAt updatedAt status total server items')
    .populate('server', 'name')
    .populate('items.product', 'name')
    .lean();
  if (orders.length === 0) return null;
  const payload = orders.map((o) => ({
    created_at: tunisIso(o.createdAt),
    server_name: o.server?.name || 'Inconnu',
    status: o.status,
    total: o.total,
    lines: o.items.filter((i) => i.product).map((i) => ({ name: i.product.name, quantity: i.quantity })),
  }));
  const end = dayKey(new Date(todayStart.getTime() - DAY_MS)); // hier : dernière journée complète
  const last = orders.reduce((m, o) => Math.max(m, new Date(o.updatedAt || o.createdAt).getTime()), 0);
  return getAiAnomalies(payload, end, `${orders.length}|${end}|${last}`);
};

// Calcule toutes les données du tableau de bord. Fonction séparée du contrôleur pour être
// réutilisée par l'assistant du gérant : il répond ainsi avec exactement les mêmes chiffres.
const computeDashboard = async () => {
  const now = new Date();
  const todayStart = startOfDayTunis(now);
  const since7 = new Date(todayStart.getTime() - 6 * DAY_MS);
  const since30 = new Date(todayStart.getTime() - 29 * DAY_MS);
  const sinceHistory = new Date(todayStart.getTime() - HISTORY_DAYS * DAY_MS);

  // Plusieurs requêtes indépendantes lancées en parallèle avec Promise.all.
  const [daily, topProducts, byHour, serverStats, ratingAgg, negativeReviews, products, cancelledToday] =
    await Promise.all([
      // 1. Chiffre d'affaires et nombre de commandes payées par jour (HISTORY_DAYS derniers jours)
      Order.aggregate([
        { $match: { status: 'payee', paidAt: { $gte: sinceHistory } } },
        {
          $group: {
            _id: { $dateToString: { format: '%Y-%m-%d', date: '$paidAt', timezone: TZ } },
            revenue: { $sum: '$total' },
            orders: { $sum: 1 },
          },
        },
      ]),

      // 2. Top 5 des produits sur 30 jours, avec la marge
      Order.aggregate([
        { $match: { status: 'payee', paidAt: { $gte: since30 } } },
        { $unwind: '$items' }, // une ligne par produit vendu
        {
          $group: {
            _id: '$items.product',
            quantity: { $sum: '$items.quantity' },
            revenue: { $sum: { $multiply: ['$items.quantity', '$items.unitPrice'] } },
          },
        },
        { $lookup: { from: 'products', localField: '_id', foreignField: '_id', as: 'product' } },
        { $unwind: '$product' },
        {
          $project: {
            name: '$product.name',
            category: '$product.category',
            quantity: 1,
            revenue: 1,
            // Coût non renseigné (0, ex. produit importé) : marge inconnue plutôt que marge = chiffre d'affaires.
            margin: {
              $cond: [
                { $gt: ['$product.cost', 0] },
                { $subtract: ['$revenue', { $multiply: ['$quantity', '$product.cost'] }] },
                null,
              ],
            },
          },
        },
        { $sort: { revenue: -1 } },
        { $limit: 5 },
      ]),

      // 3. Affluence par heure sur 30 jours (heures de pointe)
      Order.aggregate([
        { $match: { status: 'payee', paidAt: { $gte: since30 } } },
        {
          $group: {
            _id: { $hour: { date: '$paidAt', timezone: TZ } },
            orders: { $sum: 1 },
            revenue: { $sum: '$total' },
          },
        },
        { $sort: { _id: 1 } },
      ]),

      // 4. Commandes et annulations par serveur sur 7 jours
      Order.aggregate([
        { $match: { createdAt: { $gte: since7 } } },
        {
          $group: {
            _id: '$server',
            total: { $sum: 1 },
            cancelled: { $sum: { $cond: [{ $eq: ['$status', 'annulee'] }, 1, 0] } },
          },
        },
        { $lookup: { from: 'users', localField: '_id', foreignField: '_id', as: 'server' } },
        { $unwind: '$server' },
        { $project: { name: '$server.name', total: 1, cancelled: 1 } },
      ]),

      // 5. Note moyenne des avis sur 30 jours
      Review.aggregate([
        { $match: { createdAt: { $gte: since30 } } },
        { $group: { _id: null, average: { $avg: '$rating' }, count: { $sum: 1 } } },
      ]),

      // 6. Avis négatifs de la semaine
      Review.countDocuments({ createdAt: { $gte: since7 }, rating: { $lte: 2 } }),

      // 7. Produits du menu (pour les marges et les produits qui ne se vendent pas)
      Product.find({ available: true }),

      // 8. Annulations du jour
      Order.countDocuments({ status: 'annulee', updatedAt: { $gte: todayStart } }),
    ]);

  // --- Indicateurs du jour ---
  const revenueByDay = Object.fromEntries(daily.map((d) => [d._id, d.revenue]));
  const ordersByDay = Object.fromEntries(daily.map((d) => [d._id, d.orders]));
  const todayRevenue = round3(revenueByDay[dayKey(now)] || 0);
  const todayOrders = ordersByDay[dayKey(now)] || 0;
  const lastSale = await Order.findOne({ status: 'payee' }, 'createdAt').sort({ createdAt: -1 }).lean();

  // --- Courbe des 7 derniers jours ---
  const last7Days = Array.from({ length: 7 }, (_, i) => {
    const day = new Date(todayStart.getTime() - (6 - i) * DAY_MS);
    return { date: dayKey(day), revenue: round3(revenueByDay[dayKey(day)] || 0) };
  });

  // --- Prévisions ---
  // --- Prévisions des 7 prochains jours (aujourd'hui compris) ---
  // Règle simple, toujours calculée : elle sert de comparaison et de solution de secours.
  const nextDays = Array.from({ length: FORECAST_DAYS }, (_, i) => new Date(todayStart.getTime() + i * DAY_MS));
  const ruleForecast = nextDays.map((day) => ({ date: dayKey(day), value: forecastFor(day, revenueByDay) }));

  // Historique pour le modèle IA : journées COMPLÈTES uniquement (jusqu'à hier), jours sans vente = 0.
  const history = [];
  const firstSaleDay = daily.map((d) => d._id).sort()[0];
  for (let t = sinceHistory.getTime(); t < todayStart.getTime(); t += DAY_MS) {
    const key = dayKey(new Date(t));
    if (firstSaleDay && key >= firstSaleDay) history.push({ date: key, value: round3(revenueByDay[key] || 0) });
  }
  const ai = history.length >= 35 ? await getAiForecast(history, { country: 'TN', horizon: FORECAST_DAYS }) : null;

  const next7 = nextDays.map((day, i) => ({
    date: dayKey(day),
    value: ai && ai.forecast[i] ? round3(ai.forecast[i].value) : ruleForecast[i].value,
    rule: ruleForecast[i].value, // pour comparer l'IA et la règle
  }));
  const forecastToday = next7[0].value;
  const forecastTomorrow = next7[1].value;

  // --- Alertes ---
  // 1. Anomalies détectées par le service IA (tests statistiques). Si le service n'est pas
  //    disponible, on revient à l'ancienne règle à seuil fixe pour les annulations.
  const alerts = [];
  const aiAnomalies = await fetchAiAnomalies(todayStart);
  if (aiAnomalies) {
    aiAnomalies.alerts.forEach((a) => alerts.push({ level: a.level, type: a.type, message: a.message, params: a.params, source: 'ia' }));
  }

  // 2. Règles métier (toujours actives) : avis négatifs, activité du jour, marges, menu.
  if (!aiAnomalies) serverStats.forEach((s) => {
    const rate = s.cancelled / s.total;
    if (s.total >= 5 && rate >= 0.15) {
      alerts.push({
        level: 'danger',
        type: 'annulations',
        params: { server: s.name, cancelled: s.cancelled, orders: s.total, days: 7, rate: round3(rate) },
        message: `Taux d'annulation élevé pour ${s.name} : ${Math.round(rate * 100)} % (${s.cancelled} sur ${s.total}) sur 7 jours.`,
      });
    }
  });

  if (negativeReviews > 0) {
    alerts.push({
      level: 'warning',
      type: 'avis',
      params: { count: negativeReviews },
      message: `${negativeReviews} avis négatif(s) (note ≤ 2/5) cette semaine. Consultez-les rapidement.`,
    });
  }

  const tunisHour = new Date(now.getTime() + OFFSET_MS).getUTCHours();
  if (forecastToday && tunisHour >= 15 && todayRevenue < forecastToday * 0.5) {
    alerts.push({
      level: 'warning',
      type: 'activite',
      params: { actual: todayRevenue, expected: forecastToday },
      message: `Activité faible : ${todayRevenue} DT encaissés contre ${forecastToday} DT prévus aujourd'hui.`,
    });
  }

  products
    .filter((p) => p.cost > 0 && p.price <= p.cost) // coût 0 = pas encore renseigné
    .forEach((p) =>
      alerts.push({
        level: 'danger',
        type: 'marge',
        params: { product: p.name, price: p.price, cost: p.cost },
        message: `Marge nulle ou négative sur « ${p.name} » : prix ${p.price} DT, coût ${p.cost} DT.`,
      })
    );

  const soldIds = new Set(topProducts.map((p) => p._id.toString()));
  const soldAll = await Order.distinct('items.product', { status: 'payee', paidAt: { $gte: since30 } });
  soldAll.forEach((id) => soldIds.add(id.toString()));
  const neverSold = products.filter((p) => !soldIds.has(p._id.toString()));
  // Si plus rien ne s'est vendu (caisse importée ancienne), l'alerte n'apprend rien au gérant.
  if (neverSold.length > 0 && soldIds.size > 0) {
    const shown = neverSold.slice(0, 8).map((p) => p.name).join(', ');
    const more = neverSold.length > 8 ? ` et ${neverSold.length - 8} autres` : '';
    alerts.push({
      level: 'info',
      type: 'menu',
      params: { products: neverSold.slice(0, 8).map((p) => p.name), more: Math.max(0, neverSold.length - 8) },
      message: `Aucune vente sur 30 jours : ${shown}${more}. À retirer ou à mettre en avant ?`,
    });
  }

  return {
    generatedAt: now, // heure du calcul, affichée par le front-end
    today: {
      revenue: todayRevenue,
      orders: todayOrders,
      averageTicket: todayOrders ? round3(todayRevenue / todayOrders) : 0,
      cancelled: cancelledToday,
    },
    // Date de la dernière vente : si la caisse est importée, elle peut dater d'hier ou d'avant.
    lastSaleAt: lastSale ? lastSale.createdAt : null,
    forecast: {
      today: forecastToday,
      tomorrow: forecastTomorrow,
      next7,
      // D'où vient la prévision affichée :
      // "ia" = modèle retenu par le service IA ;
      // "regle-validee" = le service IA a mesuré que la règle simple est plus précise pour ce café ;
      // "historique-court" = pas encore assez de jours pour entraîner et vérifier le modèle ;
      // "regle" = service IA non disponible.
      source: !ai
        ? 'regle'
        : ai.method === 'lightgbm'
          ? 'ia'
          : ai.validation
            ? 'regle-validee'
            : 'historique-court',
      method: ai ? ai.method : 'same_weekday_mean',
      historyDays: ai ? ai.history_days : history.length,
      message: ai ? ai.message : 'Moyenne des 4 mêmes jours de la semaine (service IA non disponible).',
      validation: ai ? ai.validation : null, // erreurs mesurées sur les 4 dernières semaines
    },
    last7Days,
    topProducts: topProducts.map((p) => ({ ...p, revenue: round3(p.revenue), margin: p.margin === null ? null : round3(p.margin) })),
    salesByHour: byHour.map((h) => ({ hour: h._id, orders: h.orders, revenue: round3(h.revenue) })),
    rating: ratingAgg[0]
      ? { average: Math.round(ratingAgg[0].average * 10) / 10, count: ratingAgg[0].count }
      : { average: null, count: 0 },
    alerts,
  };
};

// @desc   Tableau de bord intelligent du gérant
// @route  GET /api/stats/dashboard  (admin)
const getDashboard = asyncHandler(async (req, res) => {
  res.status(200).json(await computeDashboard());
});

module.exports = { getDashboard, computeDashboard, dayKey, DAY_MS };
