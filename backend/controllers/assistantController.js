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
const { computeDashboard, dayKey, DAY_MS } = require('./statsController');
const { fetchInsights } = require('./insightsController');

const INTENT_LABELS = {
  sales: 'Ventes',
  forecast: 'Prévision',
  anomalies: 'Anomalies',
  top_products: 'Meilleurs produits',
  menu: 'Analyse du menu',
  product: 'Un produit',
  staff: 'Équipe',
  reviews: 'Avis clients',
  peak_hours: 'Heures de pointe',
  upsell: 'Suggestions de vente',
  help: 'Aide',
  unknown: 'Non comprise',
};

const DAYS_FR = ['dimanche', 'lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi'];

// ------------------------------------------------------------------ outils de calcul
const fmt = (n) => `${Number(n || 0).toLocaleString('fr-FR', { minimumFractionDigits: 3, maximumFractionDigits: 3 })} DT`;
const pct = (n) => `${n > 0 ? '+' : ''}${Math.round(n)} %`;
const num = (n, digits = 1) => Number(n).toLocaleString('fr-FR', { maximumFractionDigits: digits }); // virgule décimale
const tunisMidnight = (iso) => new Date(`${iso}T00:00:00+01:00`); // la Tunisie est à UTC+1 toute l'année
const addDays = (iso, n) => dayKey(new Date(tunisMidnight(iso).getTime() + n * DAY_MS + 12 * 3600 * 1000));
const dayLabel = (iso) => {
  const d = new Date(`${iso}T12:00:00+01:00`);
  return `${DAYS_FR[d.getUTCDay()]} ${iso.slice(8, 10)}/${iso.slice(5, 7)}`;
};
const periodText = (p) => (p.kind === 'day' ? `${p.label} (${dayLabel(p.start)})` : p.label);
const lengthInDays = (p) => Math.round((tunisMidnight(p.end) - tunisMidnight(p.start)) / DAY_MS) + 1;
// Période de comparaison : un jour est comparé au même jour de la semaine précédente (un lundi
// à un lundi, pas à un dimanche) ; une période de plusieurs jours, à la période de même durée juste avant.
const previousPeriod = (p) => {
  if (p.kind === 'day') {
    const d = addDays(p.start, -7);
    return { start: d, end: d, label: `${DAYS_FR[new Date(`${d}T12:00:00+01:00`).getUTCDay()]} précédent` };
  }
  const n = lengthInDays(p);
  return { start: addDays(p.start, -n), end: addDays(p.start, -1), label: 'la période précédente' };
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
const tools = {
  async sales({ period, today }) {
    const p = period || { kind: 'day', start: today, end: today, label: "aujourd'hui" };
    const prev = previousPeriod(p);
    const [now, before] = await Promise.all([salesBetween(p.start, p.end), salesBetween(prev.start, prev.end)]);
    const evolution = change(now.revenue, before.revenue);
    const top = [...now.products].sort((a, b) => b.quantity - a.quantity).slice(0, 3).map((x) => `${x.name} (${x.quantity})`);
    const partial = p.end >= today ? ' La journée en cours n’est pas terminée.' : '';
    return {
      answer:
        `**${periodText(p)}** : ${fmt(now.revenue)} encaissés sur ${now.orders} commandes` +
        (now.orders ? `, panier moyen ${fmt(now.revenue / now.orders)}` : '') +
        (evolution !== null ? `, soit **${pct(evolution)}** par rapport à ${prev.label} (${fmt(before.revenue)}).` : '.') +
        (top.length ? ` Produits les plus vendus : ${top.join(', ')}.` : '') +
        (now.cancelled ? ` ${now.cancelled} commande(s) annulée(s).` : '') +
        partial,
      facts: [
        { label: "Chiffre d'affaires", value: fmt(now.revenue) },
        { label: 'Commandes payées', value: String(now.orders) },
        { label: prev.label.charAt(0).toUpperCase() + prev.label.slice(1), value: fmt(before.revenue) },
      ],
      followUps: ['Prévision pour demain', 'Quels sont les meilleurs produits ?'],
    };
  },

  async forecast({ period, today }) {
    const dash = await computeDashboard();
    const days = dash.forecast.next7;
    const last = days.at(-1).date;
    const p = period || { kind: 'day', start: addDays(today, 1), end: addDays(today, 1), label: 'demain' };
    const selected = days.filter((d) => d.date >= p.start && d.date <= p.end);
    if (p.start > last || selected.length === 0) {
      return {
        answer: `Je prévois les 7 prochains jours seulement (jusqu'au ${dayLabel(last)}). Demandez par exemple « prévision pour demain » ou « prévision de la semaine ».`,
        facts: [],
        followUps: ['Prévision de la semaine'],
      };
    }
    const total = selected.reduce((s, d) => s + d.value, 0);
    const method =
      dash.forecast.source === 'ia'
        ? `modèle IA (erreur mesurée de ${num(dash.forecast.validation.wmape_model)} % sur 4 semaines, contre ${num(dash.forecast.validation.wmape_rule)} % pour la règle simple)`
        : dash.forecast.source === 'regle-validee'
          ? `règle simple, vérifiée plus précise que le modèle IA pour votre café (${num(dash.forecast.validation.wmape_rule)} % d'erreur contre ${num(dash.forecast.validation.wmape_model)} %)`
          : 'moyenne des 4 mêmes jours de la semaine';
    const detail = selected.length > 1 ? ` Détail : ${selected.map((d) => `${dayLabel(d.date)} ${fmt(d.value)}`).join(' · ')}.` : '';
    const truncated = p.end > last ? ` (prévision disponible jusqu'au ${dayLabel(last)})` : '';
    return {
      answer: `Prévision pour **${periodText(p)}**${truncated} : environ **${fmt(total)}**.${detail} Méthode : ${method}.`,
      facts: selected.map((d) => ({ label: dayLabel(d.date), value: fmt(d.value) })),
      followUps: ['Quelles sont les heures de pointe ?', 'Combien j’ai vendu la semaine dernière ?'],
      links: [{ label: 'Voir le tableau de bord', to: '/dashboard' }],
    };
  },

  async anomalies({ period, today }) {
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
      const gap = change(day.revenue, median);
      dayFocus =
        `**${periodText(period)}** : ${fmt(day.revenue)} sur ${day.orders} commandes, contre environ ${fmt(median)} ` +
        `les 4 ${DAYS_FR[new Date(`${period.start}T12:00:00+01:00`).getUTCDay()]}s précédents` +
        (gap !== null ? ` (${pct(gap)}).` : '.') +
        (day.cancelled ? ` ${day.cancelled} commande(s) annulée(s) ce jour-là.` : '') +
        '';
    }
    const list = [...ai, ...rules].slice(0, 5).map((a) => `• ${a.message}`);
    return {
      answer:
        dayFocus +
        (list.length
          ? `${dayFocus ? '\n\nAutres points détectés en ce moment' : 'Ce que je détecte en ce moment'} :\n${list.join('\n')}`
          : 'Je ne détecte rien d’anormal en ce moment.') +
        (ai.length ? '\n\nLes points marqués par l’IA viennent de tests statistiques sur l’historique de votre café.' : ''),
      facts: [{ label: 'Alertes IA', value: String(ai.length) }, { label: 'Règles métier', value: String(rules.length) }],
      followUps: ['Qui annule le plus ?', 'Que dois-je retirer du menu ?'],
      links: [{ label: 'Voir les alertes', to: '/dashboard' }],
    };
  },

  async top_products({ period, today }) {
    const p = period || { kind: 'range', start: addDays(today, -29), end: today, label: 'les 30 derniers jours' };
    const { products } = await salesBetween(p.start, p.end);
    if (!products.length) return { answer: `Aucune vente sur ${periodText(p)}.`, facts: [] };
    const top = products.slice(0, 5);
    return {
      answer:
        `Meilleurs produits sur **${periodText(p)}** (par chiffre d'affaires) :\n` +
        top.map((x, i) => `${i + 1}. ${x.name} : ${fmt(x.revenue)} (${x.quantity} vendus)`).join('\n'),
      facts: top.map((x) => ({ label: x.name, value: fmt(x.revenue) })),
      followUps: ['Que dois-je retirer du menu ?', 'Que proposer avec le lablabi ?'],
      links: [{ label: "Voir l'analyse du menu", to: '/analyse-menu' }],
    };
  },

  async menu() {
    const { insights, reason } = await fetchInsights();
    if (!insights) return { answer: `Analyse du menu indisponible : ${reason}`, facts: [] };
    const loss = insights.menu.filter((m) => m.note.startsWith('Vendu à perte'));
    const never = insights.menu.filter((m) => m.quantity === 0);
    const dead = insights.menu.filter((m) => m.class === 'dead_weight');
    const workhorses = insights.menu.filter((m) => m.class === 'workhorse' && m.unit_margin > 0).slice(0, 3);
    const puzzles = insights.menu.filter((m) => m.class === 'puzzle' && m.quantity > 0);
    const lines = [];
    if (loss.length) lines.push(`• **Vendus à perte** : ${loss.map((m) => `${m.name} (${fmt(m.unit_margin)} par vente)`).join(', ')}. Revoir le prix ou le coût en priorité.`);
    if (never.length) lines.push(`• **Jamais vendus** sur 60 jours : ${never.map((m) => m.name).join(', ')}. À retirer ou à mettre en avant.`);
    if (dead.length) lines.push(`• **Poids morts** (ni populaires ni rentables) : ${dead.map((m) => m.name).join(', ')}.`);
    if (workhorses.length) lines.push(`• **Très demandés mais peu rentables** : ${workhorses.map((m) => m.name).join(', ')}. Une petite hausse de prix est à tester.`);
    if (puzzles.length) lines.push(`• **Rentables mais peu commandés** : ${puzzles.map((m) => m.name).join(', ')}. À faire suggérer par les serveurs.`);
    return {
      answer: lines.length ? `Mes recommandations pour le menu :\n${lines.join('\n')}` : 'Votre menu est équilibré : rien d’urgent à changer.',
      facts: Object.entries(insights.summary).map(([k, v]) => ({
        label: { star: 'Stars', workhorse: 'Chevaux de labour', puzzle: 'Énigmes', dead_weight: 'Poids morts' }[k],
        value: String(v),
      })),
      followUps: ['Quels sont les meilleurs produits ?', 'Que proposer avec le lablabi ?'],
      links: [{ label: "Voir l'analyse du menu", to: '/analyse-menu' }],
    };
  },

  async product({ period, product, today }) {
    if (!product) return tools.top_products({ period, today });
    const p = period || { kind: 'range', start: addDays(today, -29), end: today, label: 'les 30 derniers jours' };
    const prev = previousPeriod(p);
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
      answer:
        `**${product}** sur ${periodText(p)} : ${quantity} vendus pour ${fmt(item?.revenue || 0)}` +
        (evolution !== null ? ` (${pct(evolution)} par rapport à ${prev.label})` : '') +
        '.' +
        (info ? ` Marge unitaire : ${fmt(info.unit_margin)}. Classe : **${info.label}**. ${info.note || info.action}` : '') +
        (pairs.length ? ` Souvent pris avec : ${pairs.map((x) => `${x.then_name} (${Math.round(x.confidence_pct)} %)`).join(', ')}.` : ''),
      facts: [
        { label: 'Quantité', value: String(quantity) },
        { label: "Chiffre d'affaires", value: fmt(item?.revenue || 0) },
        ...(info ? [{ label: 'Marge unitaire', value: fmt(info.unit_margin) }] : []),
      ],
      followUps: [`Que proposer avec ${product} ?`, 'Que dois-je retirer du menu ?'],
    };
  },

  async staff({ period, server, today }) {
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
    if (!shown.length) return { answer: `Aucune commande${server ? ` pour ${server}` : ''} sur ${periodText(p)}.`, facts: [] };
    const dash = await computeDashboard();
    const flagged = dash.alerts.filter((a) => a.type === 'annulations' && (!server || a.message.startsWith(server)));
    return {
      answer:
        `Équipe sur **${periodText(p)}** :\n` +
        shown
          .map((r) => `• ${r.name} : ${r.orders} commandes, ${fmt(r.revenue)} encaissés, ${r.cancelled} annulation(s) (${Math.round((r.cancelled / r.orders) * 100)} %)`)
          .join('\n') +
        (flagged.length ? `\n\n⚠ ${flagged.map((a) => a.message).join(' ')}` : ''),
      facts: shown.map((r) => ({ label: r.name, value: `${r.orders} cmd · ${r.cancelled} ann.` })),
      followUps: ['Y a-t-il des anomalies ?', 'Quelles sont les heures de pointe ?'],
      links: [{ label: 'Voir le personnel', to: '/personnel' }],
    };
  },

  async reviews({ period, today }) {
    const p = period || { kind: 'range', start: addDays(today, -29), end: today, label: 'les 30 derniers jours' };
    const range = { $gte: tunisMidnight(p.start), $lt: tunisMidnight(addDays(p.end, 1)) };
    const [stats, negatives] = await Promise.all([
      Review.aggregate([{ $match: { createdAt: range } }, { $group: { _id: null, avg: { $avg: '$rating' }, n: { $sum: 1 } } }]),
      Review.find({ createdAt: range, rating: { $lte: 2 } }).sort({ createdAt: -1 }).limit(3).lean(),
    ]);
    if (!stats.length) return { answer: `Aucun avis sur ${periodText(p)}.`, facts: [] };
    const { avg, n } = stats[0];
    return {
      answer:
        `Sur **${periodText(p)}** : ${n} avis, note moyenne **${num(avg)} / 5**.` +
        (negatives.length
          ? ` Derniers avis négatifs : ${negatives.map((r) => `« ${r.comment || 'sans commentaire'} » (${r.rating}/5, ${dayLabel(dayKey(r.createdAt))})`).join(' · ')}.`
          : ' Aucun avis négatif sur la période.'),
      facts: [{ label: 'Avis', value: String(n) }, { label: 'Note moyenne', value: `${num(avg)} / 5` }],
      followUps: ['Y a-t-il des anomalies ?', 'Quelles sont les heures de pointe ?'],
      links: [{ label: 'Voir les avis', to: '/avis' }],
    };
  },

  async peak_hours() {
    const dash = await computeDashboard();
    const hours = [...dash.salesByHour].sort((a, b) => b.orders - a.orders);
    if (!hours.length) return { answer: 'Pas encore assez de ventes pour connaître les heures de pointe.', facts: [] };
    const peak = hours.slice(0, 3);
    const calm = hours.slice(-2).reverse();
    return {
      answer:
        `Sur 30 jours, vos heures les plus chargées sont **${peak.map((h) => `${h.hour}h`).join(', ')}** ` +
        `(${peak.map((h) => `${h.orders} commandes`).join(', ')}). Les plus calmes : ${calm.map((h) => `${h.hour}h`).join(' et ')}. ` +
        `Renforcez l'équipe aux heures de pointe, et testez une offre aux heures calmes.`,
      facts: peak.map((h) => ({ label: `${h.hour}h`, value: `${h.orders} commandes` })),
      followUps: ['Prévision pour demain', 'Qui annule le plus ?'],
    };
  },

  async upsell({ product }) {
    const { insights, reason } = await fetchInsights();
    if (!insights) return { answer: `Analyse des paniers indisponible : ${reason}`, facts: [] };
    const pairs = product
      ? insights.baskets.pairs.filter((x) => x.if_name === product || x.then_name === product)
      : insights.baskets.pairs;
    if (!pairs.length) {
      return {
        answer: product
          ? `Je ne trouve pas d'association nette pour ${product} : ses clients ne prennent pas un autre produit plus souvent que le hasard.`
          : 'Je ne trouve pas encore d’association nette entre les produits.',
        facts: [],
      };
    }
    return {
      answer:
        (product ? `Avec **${product}**, proposez :\n` : 'Associations à proposer à la caisse :\n') +
        pairs
          .slice(0, 4)
          .map((x) => `• ${x.if_name} → ${x.then_name} : ${Math.round(x.confidence_pct)} % des clients le prennent déjà (× ${num(x.lift)} par rapport au hasard)`)
          .join('\n') +
        '\nCes suggestions apparaissent automatiquement à la caisse.',
      facts: pairs.slice(0, 4).map((x) => ({ label: `${x.if_name} → ${x.then_name}`, value: `${Math.round(x.confidence_pct)} %` })),
      links: [{ label: "Voir l'analyse du menu", to: '/analyse-menu' }],
    };
  },

  async help() {
    return {
      answer:
        'Je réponds à vos questions sur votre café, à partir de vos vraies ventes. Par exemple :\n' +
        '• « Combien j’ai vendu hier ? »\n• « Prévision pour samedi »\n• « Pourquoi mercredi était faible ? »\n' +
        '• « Que dois-je retirer du menu ? »\n• « Qui annule le plus ? »\n• « Que proposer avec le lablabi ? »\n' +
        'Vous pouvez écrire en français, en derja ou en anglais.',
      facts: [],
      followUps: ['Combien j’ai vendu aujourd’hui ?', 'Y a-t-il des anomalies ?'],
    };
  },

  async unknown() {
    return {
      answer:
        "Je n'ai pas compris votre question, ou elle sort de ce que je sais faire. Je réponds sur les ventes, " +
        'les prévisions, le menu, l’équipe, les avis et les heures de pointe de votre café.',
      facts: [],
      followUps: ['Combien j’ai vendu hier ?', 'Que dois-je retirer du menu ?', 'Aide'],
    };
  },
};

// @desc   Poser une question à l'assistant
// @route  POST /api/assistant/ask  (admin)
// Corps : { question: "...", intent?: "..." } — intent permet au gérant de corriger l'interprétation.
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
      answer:
        "Le service IA est en train de démarrer (il se met en veille quand il n'est pas utilisé). " +
        'Réessayez dans une trentaine de secondes.',
      facts: [],
      followUps: [],
    });
  }

  const intent = forced || understood.intent;
  const context = { ...understood.entities, today };
  const result = await tools[intent](context);

  res.status(200).json({
    question,
    intent,
    intentLabel: INTENT_LABELS[intent],
    confidence: forced ? null : understood.confidence,
    corrected: Boolean(forced),
    // Autres interprétations possibles : le gérant peut corriger l'assistant en un clic.
    alternatives: understood.alternatives
      .filter((a) => tools[a.intent] && a.intent !== intent && a.intent !== 'help')
      .map((a) => ({ intent: a.intent, label: INTENT_LABELS[a.intent] })),
    entities: understood.entities,
    answer: result.answer,
    facts: result.facts || [],
    links: result.links || [],
    followUps: result.followUps || [],
  });
});

module.exports = { ask, INTENT_LABELS };
