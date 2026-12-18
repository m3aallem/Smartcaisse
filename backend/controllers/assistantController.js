// Assistant du gérant (gratuit, sans API payante).
//
// 1. Le service IA comprend la question : intention + détails (période, produit, serveur).
// 2. Ici, un « outil » par intention calcule la réponse sur les VRAIES données du café,
//    puis la rédige en français. Aucun chiffre ne vient du modèle : il ne peut pas en inventer.
// Plus tard, un grand modèle de langage pourra remplacer l'étape 1 sans toucher aux outils.

const Order = require('../models/Order');
const Product = require('../models/Product');
const Review = require('../models/Review');
const User = require('../models/User');
const asyncHandler = require('../utils/asyncHandler');
const { understandQuestion } = require('../services/aiService');
const { texts } = require('../utils/assistantLang');
const { computeDashboard, dayKey, DAY_MS } = require('./statsController');
const { fetchInsights } = require('./insightsController');

const INTENT_LABELS = texts('fr').intents;

// ------------------------------------------------------------------ outils de calcul
const num = (n, digits = 1) => Number(n).toLocaleString('fr-FR', { maximumFractionDigits: digits }); // virgule décimale
const tunisMidnight = (iso) => new Date(`${iso}T00:00:00+01:00`); // la Tunisie est à UTC+1 toute l'année
const addDays = (iso, n) => dayKey(new Date(tunisMidnight(iso).getTime() + n * DAY_MS + 12 * 3600 * 1000));
const lengthInDays = (p) => Math.round((tunisMidnight(p.end) - tunisMidnight(p.start)) / DAY_MS) + 1;
// Période de comparaison : un jour est comparé au même jour de la semaine précédente (un lundi
// à un lundi, pas à un dimanche) ; une période de plusieurs jours, à la période de même durée juste avant.
const previousPeriod = (p, T) => {
  if (p.kind === 'day') {
    const d = addDays(p.start, -7);
    return { start: d, end: d, label: T.previousDay(d) };
  }
  const n = lengthInDays(p);
  return { start: addDays(p.start, -n), end: addDays(p.start, -1), label: T.previousPeriod };
};

// Ventes payées entre deux jours inclus (heure de Tunis) : totaux et produits.
const salesBetween = async (start, end) => {
  const match = { status: 'payee', paidAt: { $gte: tunisMidnight(start), $lt: tunisMidnight(addDays(end, 1)) } };
  const [totals] = await Order.aggregate([
    { $match: match },
    { $group: { _id: null, revenue: { $sum: '$total' }, orders: { $sum: 1 } } },
  ]);
  const products = await Order.aggregate([
    { $match: match },
    { $unwind: '$items' },
    {
      $group: {
        _id: '$items.product',
        quantity: { $sum: '$items.quantity' },
        revenue: { $sum: { $multiply: ['$items.quantity', '$items.unitPrice'] } },
      },
    },
    { $lookup: { from: 'products', localField: '_id', foreignField: '_id', as: 'product' } },
    { $unwind: '$product' },
    { $project: { name: '$product.name', cost: '$product.cost', quantity: 1, revenue: 1 } },
    { $sort: { revenue: -1 } },
  ]);
  const cancelled = await Order.countDocuments({
    status: 'annulee',
    createdAt: { $gte: tunisMidnight(start), $lt: tunisMidnight(addDays(end, 1)) },
  });
  return { revenue: totals?.revenue || 0, orders: totals?.orders || 0, cancelled, products };
};

const change = (now, before) => (before > 0 ? ((now - before) / before) * 100 : null);

// ------------------------------------------------------------------ un outil par intention
// Chaque outil reçoit le contexte (période, produit, serveur, date du jour) et T, les textes dans
// la langue du gérant (français ou derja, voir utils/assistantLang.js).
const tools = {
  async sales({ period, today, T }) {
    const p = period || { kind: 'day', start: today, end: today, label: "aujourd'hui" };
    const prev = previousPeriod(p, T);
    const [now, before] = await Promise.all([salesBetween(p.start, p.end), salesBetween(prev.start, prev.end)]);
    const partial = p.end >= today;
    // Une période pas encore finie (aujourd'hui, ce mois) comparée à une période complète donnerait
    // une fausse baisse (« -100 % » à l'ouverture) : pas de comparaison tant qu'elle n'est pas finie.
    const evolution = partial ? null : change(now.revenue, before.revenue);
    const top = [...now.products].sort((a, b) => b.quantity - a.quantity).slice(0, 3);
    return {
      answer: T.sales({ p, now, before, prev, evolution, top, partial }),
      facts: [
        { label: T.facts.revenue, value: T.money(now.revenue) },
        { label: T.facts.paidOrders, value: String(now.orders) },
        { label: prev.label.charAt(0).toUpperCase() + prev.label.slice(1), value: T.money(before.revenue) },
      ],
      followUps: [T.follow.forecastTomorrow, T.follow.topProducts],
    };
  },

  async forecast({ period, today, T }) {
    const dash = await computeDashboard();
    const days = dash.forecast.next7;
    const last = days.at(-1).date;
    const p = period || { kind: 'day', start: addDays(today, 1), end: addDays(today, 1), label: 'demain' };
    const selected = days.filter((d) => d.date >= p.start && d.date <= p.end);
    if (p.start > last || selected.length === 0) {
      return { answer: T.forecastOutOfRange(last), facts: [], followUps: [T.follow.forecastWeek] };
    }
    const total = selected.reduce((s, d) => s + d.value, 0);
    return {
      answer: T.forecast({ p, total, selected, method: T.forecastMethod(dash.forecast), last, truncated: p.end > last }),
      facts: selected.map((d) => ({ label: T.dayLabel(d.date), value: T.money(d.value) })),
      followUps: [T.follow.peakHours, T.follow.lastWeek],
      links: [{ label: T.links.dashboard, to: '/dashboard' }],
    };
  },

  async anomalies({ period, today, T }) {
    const dash = await computeDashboard();
    const ai = dash.alerts.filter((a) => a.source === 'ia');
    const rules = dash.alerts.filter((a) => a.source !== 'ia');
    let dayFocus = '';
    // Question sur un jour passé précis (« pourquoi mercredi était faible ») : chiffres de ce jour.
    if (period?.kind === 'day' && period.start < today) {
      const usualDays = [7, 14, 21, 28].map((k) => addDays(period.start, -k));
      const [day, ...previous] = await Promise.all([period.start, ...usualDays].map((d) => salesBetween(d, d)));
      const usual = previous.map((x) => x.revenue).sort((a, b) => a - b);
      const median = (usual[1] + usual[2]) / 2;
      dayFocus = T.dayFocus({ period, day, median, gap: change(day.revenue, median) });
    }
    const list = [...ai, ...rules].slice(0, 5).map((a) => `• ${T.alert(a)}`);
    return {
      answer:
        dayFocus + (list.length ? T.anomaliesList(Boolean(dayFocus), list) : T.nothingWrong) + (ai.length ? T.aiNote : ''),
      facts: [
        { label: T.facts.aiAlerts, value: String(ai.length) },
        { label: T.facts.rules, value: String(rules.length) },
      ],
      followUps: [T.follow.whoCancels, T.follow.menu],
      links: [{ label: T.links.alerts, to: '/dashboard' }],
    };
  },

  async top_products({ period, today, T }) {
    const p = period || { kind: 'range', start: addDays(today, -29), end: today, label: 'les 30 derniers jours' };
    const { products } = await salesBetween(p.start, p.end);
    if (!products.length) return { answer: T.noSales(p), facts: [] };
    const top = products.slice(0, 5);
    return {
      answer: T.topProducts(p, top),
      facts: top.map((x) => ({ label: x.name, value: T.money(x.revenue) })),
      followUps: [T.follow.menu, T.follow.upsellLablabi],
      links: [{ label: T.links.menu, to: '/analyse-menu' }],
    };
  },

  async menu({ T }) {
    const { insights, reason } = await fetchInsights();
    if (!insights) return { answer: T.menuUnavailable(reason), facts: [] };
    const loss = insights.menu.filter((m) => m.note.startsWith('Vendu à perte'));
    const never = insights.menu.filter((m) => m.quantity === 0);
    const dead = insights.menu.filter((m) => m.class === 'dead_weight');
    const workhorses = insights.menu.filter((m) => m.class === 'workhorse' && m.unit_margin > 0).slice(0, 3);
    const puzzles = insights.menu.filter((m) => m.class === 'puzzle' && m.quantity > 0);
    const lines = [];
    if (loss.length) lines.push(T.menuLines.loss(loss));
    if (never.length) lines.push(T.menuLines.never(never));
    if (dead.length) lines.push(T.menuLines.dead(dead));
    if (workhorses.length) lines.push(T.menuLines.workhorses(workhorses));
    if (puzzles.length) lines.push(T.menuLines.puzzles(puzzles));
    return {
      answer: lines.length ? T.menuIntro + lines.join('\n') : T.menuBalanced,
      facts: Object.entries(insights.summary).map(([k, v]) => ({ label: T.facts.classes[k], value: String(v) })),
      followUps: [T.follow.topProducts, T.follow.upsellLablabi],
      links: [{ label: T.links.menu, to: '/analyse-menu' }],
    };
  },

  async product({ period, product, today, T }) {
    if (!product) return tools.top_products({ period, today, T });
    const p = period || { kind: 'range', start: addDays(today, -29), end: today, label: 'les 30 derniers jours' };
    const prev = previousPeriod(p, T);
    const [now, before, { insights }] = await Promise.all([
      salesBetween(p.start, p.end),
      salesBetween(prev.start, prev.end),
      fetchInsights(),
    ]);
    const item = now.products.find((x) => x.name === product);
    const old = before.products.find((x) => x.name === product);
    const info = insights?.menu.find((m) => m.name === product);
    const quantity = item?.quantity || 0;
    const evolution = change(quantity, old?.quantity || 0);
    const pairs = insights?.baskets.pairs.filter((x) => x.if_name === product).slice(0, 2) || [];
    return {
      answer: T.product({ product, p, quantity, revenue: item?.revenue || 0, evolution, prev, info, pairs }),
      facts: [
        { label: T.facts.quantity, value: String(quantity) },
        { label: T.facts.revenue, value: T.money(item?.revenue || 0) },
        ...(info ? [{ label: T.facts.unitMargin, value: T.money(info.unit_margin) }] : []),
      ],
      followUps: [T.follow.upsellWith(product), T.follow.menu],
    };
  },

  async staff({ period, server, today, T }) {
    const p = period || { kind: 'range', start: addDays(today, -13), end: today, label: 'les 14 derniers jours' };
    const rows = await Order.aggregate([
      { $match: { createdAt: { $gte: tunisMidnight(p.start), $lt: tunisMidnight(addDays(p.end, 1)) } } },
      {
        $group: {
          _id: '$server',
          orders: { $sum: 1 },
          cancelled: { $sum: { $cond: [{ $eq: ['$status', 'annulee'] }, 1, 0] } },
          revenue: { $sum: { $cond: [{ $eq: ['$status', 'payee'] }, '$total', 0] } },
        },
      },
      { $lookup: { from: 'users', localField: '_id', foreignField: '_id', as: 'user' } },
      { $unwind: '$user' },
      { $project: { name: '$user.name', orders: 1, cancelled: 1, revenue: 1 } },
      { $sort: { revenue: -1 } },
    ]);
    const shown = server ? rows.filter((r) => r.name === server) : rows;
    if (!shown.length) return { answer: T.noStaff(server, p), facts: [] };
    const dash = await computeDashboard();
    const flagged = dash.alerts.filter(
      (a) => a.type === 'annulations' && (!server || (a.params?.server ?? a.message).startsWith(server))
    );
    return {
      answer: T.staff(p, shown, flagged),
      facts: shown.map((r) => ({ label: r.name, value: T.facts.staffRow(r) })),
      followUps: [T.follow.anomalies, T.follow.peakHours],
      links: [{ label: T.links.staff, to: '/personnel' }],
    };
  },

  async reviews({ period, today, T }) {
    const p = period || { kind: 'range', start: addDays(today, -29), end: today, label: 'les 30 derniers jours' };
    const range = { $gte: tunisMidnight(p.start), $lt: tunisMidnight(addDays(p.end, 1)) };
    const [stats, negatives] = await Promise.all([
      Review.aggregate([{ $match: { createdAt: range } }, { $group: { _id: null, avg: { $avg: '$rating' }, n: { $sum: 1 } } }]),
      Review.find({ createdAt: range, rating: { $lte: 2 } }).sort({ createdAt: -1 }).limit(3).lean(),
    ]);
    if (!stats.length) return { answer: T.noReviews(p), facts: [] };
    const { avg, n } = stats[0];
    return {
      answer: T.reviews(p, n, avg, negatives.map((r) => ({ ...r, day: dayKey(r.createdAt) }))),
      facts: [
        { label: T.facts.reviews, value: String(n) },
        { label: T.facts.avgRating, value: `${num(avg)} / 5` },
      ],
      followUps: [T.follow.anomalies, T.follow.peakHours],
      links: [{ label: T.links.reviews, to: '/avis' }],
    };
  },

  async peak_hours({ T }) {
    const dash = await computeDashboard();
    const hours = [...dash.salesByHour].sort((a, b) => b.orders - a.orders);
    if (!hours.length) return { answer: T.noPeak, facts: [] };
    const peak = hours.slice(0, 3);
    const calm = hours.slice(-2).reverse();
    return {
      answer: T.peak(peak, calm),
      facts: peak.map((h) => ({ label: `${h.hour}h`, value: T.facts.orders(h.orders) })),
      followUps: [T.follow.forecastTomorrow, T.follow.whoCancels],
    };
  },

  async upsell({ product, T }) {
    const { insights, reason } = await fetchInsights();
    if (!insights) return { answer: T.basketsUnavailable(reason), facts: [] };
    const pairs = product
      ? insights.baskets.pairs.filter((x) => x.if_name === product || x.then_name === product)
      : insights.baskets.pairs;
    if (!pairs.length) return { answer: T.noPairs(product), facts: [] };
    return {
      answer: T.upsell(product, pairs.slice(0, 4)),
      facts: pairs.slice(0, 4).map((x) => ({ label: `${x.if_name} → ${x.then_name}`, value: `${Math.round(x.confidence_pct)} %` })),
      links: [{ label: T.links.menu, to: '/analyse-menu' }],
    };
  },

  async help({ T }) {
    return { answer: T.help, facts: [], followUps: [T.follow.soldToday, T.follow.anomalies] };
  },

  async unknown({ T }) {
    return { answer: T.unknown, facts: [], followUps: [T.follow.soldYesterday, T.follow.menu, T.follow.help] };
  },
};

// @desc   Poser une question à l'assistant
// @route  POST /api/assistant/ask  (admin)
// Corps : { question: "...", intent?: "...", lang?: "fr" | "ar" } — intent permet au gérant de corriger
// l'interprétation ; lang choisit la langue de la réponse (derja en lettres arabes si "ar").
const ask = asyncHandler(async (req, res) => {
  const question = String(req.body.question || '').trim();
  if (!question || question.length > 500) {
    res.status(400);
    throw new Error('La question doit contenir entre 1 et 500 caractères');
  }
  const forced = req.body.intent;
  if (forced && !tools[forced]) {
    res.status(400);
    throw new Error('Intention inconnue');
  }

  const T = texts(req.body.lang);
  const today = dayKey(new Date());
  const [products, servers] = await Promise.all([
    Product.find({}, 'name').lean(),
    User.find({}, 'name').lean(),
  ]);
  const understood = await understandQuestion(question, today, products.map((p) => p.name), servers.map((s) => s.name));
  if (!understood) {
    return res.status(200).json({
      question,
      intent: null,
      // Cas le plus fréquent : sur l'offre gratuite de Render, le service IA se met en veille et
      // met une vingtaine de secondes à redémarrer. L'appel suivant fonctionne.
      answer: T.waking,
      facts: [],
      followUps: [],
    });
  }

  const intent = forced || understood.intent;
  const context = { ...understood.entities, today, T };
  const result = await tools[intent](context);

  res.status(200).json({
    question,
    intent,
    intentLabel: T.intents[intent],
    confidence: forced ? null : understood.confidence,
    corrected: Boolean(forced),
    // Autres interprétations possibles : le gérant peut corriger l'assistant en un clic.
    alternatives: understood.alternatives
      .filter((a) => tools[a.intent] && a.intent !== intent && a.intent !== 'help')
      .map((a) => ({ intent: a.intent, label: T.intents[a.intent] })),
    entities: understood.entities,
    answer: result.answer,
    facts: result.facts || [],
    links: result.links || [],
    followUps: result.followUps || [],
  });
});

module.exports = { ask, INTENT_LABELS };
