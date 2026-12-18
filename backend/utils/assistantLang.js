// Textes de l'assistant en français et en derja tunisienne (lettres arabes).
// Les outils de assistantController calculent les chiffres ; ce module les rédige.
// Même principe que l'interface : aucun chiffre n'est inventé, seule la phrase change.

const DAY_MS = 24 * 3600 * 1000;
const FSI = '\u2068'; // isolement bidirectionnel : un nom latin ou un montant reste lisible dans une phrase arabe
const PDI = '\u2069';

const DAYS = {
  fr: ['dimanche', 'lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi'],
  ar: ['الأحد', 'الإثنين', 'الثلاثاء', 'الإربعاء', 'الخميس', 'الجمعة', 'السبت'],
};

// Libellés de période renvoyés par le service IA (en français) -> derja.
const PERIOD_AR = {
  hier: 'البارح',
  "aujourd'hui": 'اليوم',
  demain: 'غدوة',
  'avant-hier': 'أوّل البارح',
  'après-demain': 'بعد غدوة',
  'la semaine dernière': 'الجمعة اللي فاتت',
  'les 7 prochains jours': 'الـ7 أيام الجاية',
  'le week-end': 'الويكاند',
  'les 7 derniers jours': 'آخر 7 أيام',
  'ce mois-ci': 'هالشهر',
  'les 14 derniers jours': 'آخر 14 يوم',
  'les 30 derniers jours': 'آخر 30 يوم',
  lundi: 'الإثنين',
  mardi: 'الثلاثاء',
  mercredi: 'الإربعاء',
  jeudi: 'الخميس',
  vendredi: 'الجمعة',
  samedi: 'السبت',
  dimanche: 'الأحد',
};

const CONTEXT_AR = {
  ramadan: 'رمضان',
  fin_ramadan: 'آخر رمضان والعيد',
  vacances: 'عطلة المدارس',
  saison: 'تبدّل الموسم السياحي',
  ferie: 'نهار عطلة رسمية',
};

const CLASS_AR = { star: 'نجمة', workhorse: 'حصان خدّام', puzzle: 'لغز', dead_weight: 'حمل ميّت' };

function make(lang) {
  const ar = lang === 'ar';
  const iso = (s) => (ar ? `${FSI}${s}${PDI}` : String(s));
  const money = (n) => {
    const v = Number(n || 0).toLocaleString('fr-FR', { minimumFractionDigits: 3, maximumFractionDigits: 3 });
    return ar ? iso(`${v} د.ت`) : `${v} DT`;
  };
  const pct = (n) => iso(`${n > 0 ? '+' : ''}${Math.round(n)} %`);
  const num = (n, digits = 1) => Number(n).toLocaleString('fr-FR', { maximumFractionDigits: digits });
  const weekdayOf = (day) => DAYS[lang][new Date(`${day}T12:00:00+01:00`).getUTCDay()];
  const dayLabel = (day) => `${weekdayOf(day)} ${iso(`${day.slice(8, 10)}/${day.slice(5, 7)}`)}`;
  const label = (l) => (ar ? PERIOD_AR[l] || l : l);
  const periodText = (p) => (p.kind === 'day' ? `${label(p.label)} (${dayLabel(p.start)})` : label(p.label));
  const name = (s) => iso(s);

  // Alertes du tableau de bord : en derja, rédigées à partir des valeurs brutes (params).
  const alert = (a) => {
    if (!ar || !a.params) return a.message;
    const p = a.params;
    const dm = (d) => iso(`${d.slice(8, 10)}/${d.slice(5, 7)}`);
    const sp = (x) => pct(x * 100);
    switch (a.type) {
      case 'annulations':
        return `${name(p.server)} : ${p.cancelled} كوموند ملغية من ${p.orders} في ${p.days} ${p.days > 10 ? 'يوم' : 'أيام'} (${iso(`${Math.round(p.rate * 100)} %`)}).`;
      case 'fermeture':
        return `${weekdayOf(p.date)} ${dm(p.date)} : ما تباع شي، والعادة تقريب ${money(p.expected)}. سكّرتو ولا الكاسة طاحت؟`;
      case 'journee':
        return `${weekdayOf(p.date)} ${dm(p.date)} : ${money(p.actual)} في عوض تقريب ${money(p.expected)} (${sp(p.gap)}).`;
      case 'rythme':
        return (
          `آخر 7 أيام : ${money(p.actual)} في عوض تقريب ${money(p.expected)} (${sp(p.gap)}).` +
          (p.context ? ` الفترة فيها ${CONTEXT_AR[p.context] || p.context}.` : '')
        );
      case 'produit':
        return `« ${name(p.product)} » : تطلب ${p.observed} مرة في ${p.days} ${p.days > 10 ? 'يوم' : 'أيام'}، والعادة تقريب ${p.expected}. كمّل الستوك؟`;
      case 'avis':
        return `${p.count} رأي سلبي هالجمعة.`;
      case 'activite':
        return `الخدمة خفيفة : ${money(p.actual)} في عوض ${money(p.expected)} متوقّعين اليوم.`;
      case 'marge':
        return `خسارة في « ${name(p.product)} » : السوم ${money(p.price)}، الكلفة ${money(p.cost)}.`;
      case 'menu':
        return `ما تباع شي في 30 يوم : ${p.products.map(name).join('، ')}${p.more ? ` و${p.more} أخرين` : ''}.`;
      default:
        return a.message;
    }
  };

  const fr = {
    intents: {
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
    },
    previousDay: (day) => `${weekdayOf(day)} précédent`,
    previousPeriod: 'la période précédente',
    sales: ({ p, now, before, prev, evolution, top, partial }) =>
      `**${periodText(p)}** : ${money(now.revenue)} encaissés sur ${now.orders} commandes` +
      (now.orders ? `, panier moyen ${money(now.revenue / now.orders)}` : '') +
      (evolution !== null ? `, soit **${pct(evolution)}** par rapport à ${prev.label} (${money(before.revenue)}).` : '.') +
      (top.length ? ` Produits les plus vendus : ${top.map((x) => `${x.name} (${x.quantity})`).join(', ')}.` : '') +
      (now.cancelled ? ` ${now.cancelled} commande(s) annulée(s).` : '') +
      (partial ? ' La journée en cours n’est pas terminée.' : ''),
    facts: {
      revenue: "Chiffre d'affaires",
      paidOrders: 'Commandes payées',
      quantity: 'Quantité',
      unitMargin: 'Marge unitaire',
      aiAlerts: 'Alertes IA',
      rules: 'Règles métier',
      reviews: 'Avis',
      avgRating: 'Note moyenne',
      orders: (n) => `${n} commandes`,
      staffRow: (r) => `${r.orders} cmd · ${r.cancelled} ann.`,
      classes: { star: 'Stars', workhorse: 'Chevaux de labour', puzzle: 'Énigmes', dead_weight: 'Poids morts' },
    },
    forecastOutOfRange: (last) =>
      `Je prévois les 7 prochains jours seulement (jusqu'au ${dayLabel(last)}). Demandez par exemple « prévision pour demain » ou « prévision de la semaine ».`,
    forecastMethod: (f) =>
      f.source === 'ia'
        ? `modèle IA (erreur mesurée de ${num(f.validation.wmape_model)} % sur 4 semaines, contre ${num(f.validation.wmape_rule)} % pour la règle simple)`
        : f.source === 'regle-validee'
          ? `règle simple, vérifiée plus précise que le modèle IA pour votre café (${num(f.validation.wmape_rule)} % d'erreur contre ${num(f.validation.wmape_model)} %)`
          : 'moyenne des 4 mêmes jours de la semaine',
    forecast: ({ p, total, selected, method, last, truncated }) =>
      `Prévision pour **${periodText(p)}**${truncated ? ` (prévision disponible jusqu'au ${dayLabel(last)})` : ''} : environ **${money(total)}**.` +
      (selected.length > 1 ? ` Détail : ${selected.map((d) => `${dayLabel(d.date)} ${money(d.value)}`).join(' · ')}.` : '') +
      ` Méthode : ${method}.`,
    dayFocus: ({ period, day, median, gap }) =>
      `**${periodText(period)}** : ${money(day.revenue)} sur ${day.orders} commandes, contre environ ${money(median)} ` +
      `les 4 ${weekdayOf(period.start)}s précédents` +
      (gap !== null ? ` (${pct(gap)}).` : '.') +
      (day.cancelled ? ` ${day.cancelled} commande(s) annulée(s) ce jour-là.` : ''),
    anomaliesList: (hasFocus, list) =>
      `${hasFocus ? '\n\nAutres points détectés en ce moment' : 'Ce que je détecte en ce moment'} :\n${list.join('\n')}`,
    nothingWrong: 'Je ne détecte rien d’anormal en ce moment.',
    aiNote: '\n\nLes points marqués par l’IA viennent de tests statistiques sur l’historique de votre café.',
    noSales: (p) => `Aucune vente sur ${periodText(p)}.`,
    topProducts: (p, top) =>
      `Meilleurs produits sur **${periodText(p)}** (par chiffre d'affaires) :\n` +
      top.map((x, i) => `${i + 1}. ${x.name} : ${money(x.revenue)} (${x.quantity} vendus)`).join('\n'),
    menuUnavailable: (reason) => `Analyse du menu indisponible : ${reason}`,
    menuLines: {
      loss: (items) => `• **Vendus à perte** : ${items.map((m) => `${m.name} (${money(m.unit_margin)} par vente)`).join(', ')}. Revoir le prix ou le coût en priorité.`,
      never: (items) => `• **Jamais vendus** sur 60 jours : ${items.map((m) => m.name).join(', ')}. À retirer ou à mettre en avant.`,
      dead: (items) => `• **Poids morts** (ni populaires ni rentables) : ${items.map((m) => m.name).join(', ')}.`,
      workhorses: (items) => `• **Très demandés mais peu rentables** : ${items.map((m) => m.name).join(', ')}. Une petite hausse de prix est à tester.`,
      puzzles: (items) => `• **Rentables mais peu commandés** : ${items.map((m) => m.name).join(', ')}. À faire suggérer par les serveurs.`,
    },
    menuIntro: 'Mes recommandations pour le menu :\n',
    menuBalanced: 'Votre menu est équilibré : rien d’urgent à changer.',
    product: ({ product, p, quantity, revenue, evolution, prev, info, pairs }) =>
      `**${product}** sur ${periodText(p)} : ${quantity} vendus pour ${money(revenue)}` +
      (evolution !== null ? ` (${pct(evolution)} par rapport à ${prev.label})` : '') +
      '.' +
      (info ? ` Marge unitaire : ${money(info.unit_margin)}. Classe : **${info.label}**. ${info.note || info.action}` : '') +
      (pairs.length ? ` Souvent pris avec : ${pairs.map((x) => `${x.then_name} (${Math.round(x.confidence_pct)} %)`).join(', ')}.` : ''),
    noStaff: (server, p) => `Aucune commande${server ? ` pour ${server}` : ''} sur ${periodText(p)}.`,
    staff: (p, rows, flagged) =>
      `Équipe sur **${periodText(p)}** :\n` +
      rows
        .map((r) => `• ${r.name} : ${r.orders} commandes, ${money(r.revenue)} encaissés, ${r.cancelled} annulation(s) (${Math.round((r.cancelled / r.orders) * 100)} %)`)
        .join('\n') +
      (flagged.length ? `\n\n⚠ ${flagged.map(alert).join(' ')}` : ''),
    noReviews: (p) => `Aucun avis sur ${periodText(p)}.`,
    reviews: (p, n, avg, negatives) =>
      `Sur **${periodText(p)}** : ${n} avis, note moyenne **${num(avg)} / 5**.` +
      (negatives.length
        ? ` Derniers avis négatifs : ${negatives.map((r) => `« ${r.comment || 'sans commentaire'} » (${r.rating}/5, ${dayLabel(r.day)})`).join(' · ')}.`
        : ' Aucun avis négatif sur la période.'),
    noPeak: 'Pas encore assez de ventes pour connaître les heures de pointe.',
    peak: (peak, calm) =>
      `Sur 30 jours, vos heures les plus chargées sont **${peak.map((h) => `${h.hour}h`).join(', ')}** ` +
      `(${peak.map((h) => `${h.orders} commandes`).join(', ')}). Les plus calmes : ${calm.map((h) => `${h.hour}h`).join(' et ')}. ` +
      `Renforcez l'équipe aux heures de pointe, et testez une offre aux heures calmes.`,
    basketsUnavailable: (reason) => `Analyse des paniers indisponible : ${reason}`,
    noPairs: (product) =>
      product
        ? `Je ne trouve pas d'association nette pour ${product} : ses clients ne prennent pas un autre produit plus souvent que le hasard.`
        : 'Je ne trouve pas encore d’association nette entre les produits.',
    upsell: (product, pairs) =>
      (product ? `Avec **${product}**, proposez :\n` : 'Associations à proposer à la caisse :\n') +
      pairs
        .map((x) => `• ${x.if_name} → ${x.then_name} : ${Math.round(x.confidence_pct)} % des clients le prennent déjà (× ${num(x.lift)} par rapport au hasard)`)
        .join('\n') +
      '\nCes suggestions apparaissent automatiquement à la caisse.',
    help:
      'Je réponds à vos questions sur votre café, à partir de vos vraies ventes. Par exemple :\n' +
      '• « Combien j’ai vendu hier ? »\n• « Prévision pour samedi »\n• « Pourquoi mercredi était faible ? »\n' +
      '• « Que dois-je retirer du menu ? »\n• « Qui annule le plus ? »\n• « Que proposer avec le lablabi ? »\n' +
      'Vous pouvez écrire en français, en derja ou en anglais.',
    unknown:
      "Je n'ai pas compris votre question, ou elle sort de ce que je sais faire. Je réponds sur les ventes, " +
      'les prévisions, le menu, l’équipe, les avis et les heures de pointe de votre café.',
    waking:
      "Le service IA est en train de démarrer (il se met en veille quand il n'est pas utilisé). Réessayez dans une trentaine de secondes.",
    links: {
      dashboard: 'Voir le tableau de bord',
      alerts: 'Voir les alertes',
      menu: "Voir l'analyse du menu",
      staff: 'Voir le personnel',
      reviews: 'Voir les avis',
    },
    follow: {
      forecastTomorrow: 'Prévision pour demain',
      topProducts: 'Quels sont les meilleurs produits ?',
      forecastWeek: 'Prévision de la semaine',
      peakHours: 'Quelles sont les heures de pointe ?',
      lastWeek: 'Combien j’ai vendu la semaine dernière ?',
      whoCancels: 'Qui annule le plus ?',
      menu: 'Que dois-je retirer du menu ?',
      upsellLablabi: 'Que proposer avec le lablabi ?',
      upsellWith: (product) => `Que proposer avec ${product} ?`,
      anomalies: 'Y a-t-il des anomalies ?',
      soldToday: 'Combien j’ai vendu aujourd’hui ?',
      soldYesterday: 'Combien j’ai vendu hier ?',
      help: 'Aide',
    },
  };

  if (!ar) return { ...fr, money, alert, dayLabel, periodText };

  return {
    ...fr,
    intents: {
      sales: 'المبيعات',
      forecast: 'التوقّع',
      anomalies: 'حاجات موش عادية',
      top_products: 'أحسن السلع',
      menu: 'تحليل المنيو',
      product: 'سلعة',
      staff: 'الفريق',
      reviews: 'آراء الحرفاء',
      peak_hours: 'ساعات الذروة',
      upsell: 'اقتراحات البيع',
      help: 'معاونة',
      unknown: 'ما فهمتش',
    },
    previousDay: (day) => `${weekdayOf(day)} اللي قبلو`,
    previousPeriod: 'الفترة اللي قبلها',
    sales: ({ p, now, before, prev, evolution, top, partial }) =>
      `**${periodText(p)}** : دخل ${money(now.revenue)} في ${now.orders} كوموند` +
      (now.orders ? `، معدّل التيكي ${money(now.revenue / now.orders)}` : '') +
      (evolution !== null ? `، يعني **${pct(evolution)}** مقارنة بـ${prev.label} (${money(before.revenue)}).` : '.') +
      (top.length ? ` أكثر سلع تباعت : ${top.map((x) => `${name(x.name)} (${x.quantity})`).join('، ')}.` : '') +
      (now.cancelled ? ` ${now.cancelled} كوموند ملغية.` : '') +
      (partial ? ' النهار مازال ما كملش.' : ''),
    facts: {
      revenue: 'المدخول',
      paidOrders: 'كوموندات مخلّصة',
      quantity: 'الكمية',
      unitMargin: 'ربح الواحدة',
      aiAlerts: 'تنبيهات الذكاء',
      rules: 'قواعد الخدمة',
      reviews: 'الآراء',
      avgRating: 'معدّل التقييم',
      orders: (n) => `${n} كوموند`,
      staffRow: (r) => `${r.orders} كوموند · ${r.cancelled} ملغية`,
      classes: { star: 'النجوم', workhorse: 'الخيول الخدّامة', puzzle: 'اللغز', dead_weight: 'الحمل الميّت' },
    },
    forecastOutOfRange: (last) =>
      `نتوقّع كان للـ7 أيام الجاية (حتى ${dayLabel(last)}). اسأل مثلاً « شنوة التوقّع غدوة » ولا « التوقّع متاع الجمعة ».`,
    forecastMethod: (f) =>
      f.source === 'ia'
        ? `موديل الذكاء الاصطناعي (غلطة ${num(f.validation.wmape_model)} % في 4 جمعات، والقاعدة البسيطة ${num(f.validation.wmape_rule)} %)`
        : f.source === 'regle-validee'
          ? `القاعدة البسيطة، طلعت أدق من الموديل للقهوة متاعك (${num(f.validation.wmape_rule)} % غلطة مقابل ${num(f.validation.wmape_model)} %)`
          : 'معدّل آخر 4 أيام كيف كيف في الجمعة',
    forecast: ({ p, total, selected, method, last, truncated }) =>
      `التوقّع لـ**${periodText(p)}**${truncated ? ` (التوقّع موجود حتى ${dayLabel(last)})` : ''} : تقريب **${money(total)}**.` +
      (selected.length > 1 ? ` بالتفصيل : ${selected.map((d) => `${dayLabel(d.date)} ${money(d.value)}`).join(' · ')}.` : '') +
      ` الطريقة : ${method}.`,
    dayFocus: ({ period, day, median, gap }) =>
      `**${periodText(period)}** : ${money(day.revenue)} في ${day.orders} كوموند، والعادة تقريب ${money(median)} ` +
      `في آخر 4 ${weekdayOf(period.start)}` +
      (gap !== null ? ` (${pct(gap)}).` : '.') +
      (day.cancelled ? ` ${day.cancelled} كوموند ملغية في النهار هذاك.` : ''),
    anomaliesList: (hasFocus, list) =>
      `${hasFocus ? '\n\nحاجات أخرى لقيتها توّا' : 'هاذا شنوة لقيت توّا'} :\n${list.join('\n')}`,
    nothingWrong: 'ما لقيت حتى حاجة موش عادية توّا.',
    aiNote: '\n\nالحاجات اللي عليها « ذكاء » جاية من حسابات إحصائية على تاريخ القهوة متاعك.',
    noSales: (p) => `حتى بيعة في ${periodText(p)}.`,
    topProducts: (p, top) =>
      `أحسن السلع في **${periodText(p)}** (حسب المدخول) :\n` +
      top.map((x, i) => `${i + 1}. ${name(x.name)} : ${money(x.revenue)} (${x.quantity} تباعو)`).join('\n'),
    menuUnavailable: (reason) => `تحليل المنيو موش متاح : ${reason}`,
    menuLines: {
      loss: (items) => `• **تتباع بالخسارة** : ${items.map((m) => `${name(m.name)} (${money(m.unit_margin)} في البيعة)`).join('، ')}. راجع السوم ولا الكلفة قبل كل شي.`,
      never: (items) => `• **ما تباعت حتى مرة** في 60 يوم : ${items.map((m) => name(m.name)).join('، ')}. نحّيها ولا برّزها.`,
      dead: (items) => `• **حمل ميّت** (لا تتباع لا تربّح) : ${items.map((m) => name(m.name)).join('، ')}.`,
      workhorses: (items) => `• **مطلوبة برشا أما تربّح شوية** : ${items.map((m) => name(m.name)).join('، ')}. جرّب تزيد شوية في السوم.`,
      puzzles: (items) => `• **تربّح أما قليل اللي يطلبها** : ${items.map((m) => name(m.name)).join('، ')}. خلّي السرفورة يقترحوها.`,
    },
    menuIntro: 'النصايح متاعي للمنيو :\n',
    menuBalanced: 'المنيو متاعك متوازن : ما فما حتى حاجة مستعجلة.',
    product: ({ product, p, quantity, revenue, evolution, prev, info, pairs }) =>
      `**${name(product)}** في ${periodText(p)} : تباع ${quantity} بـ${money(revenue)}` +
      (evolution !== null ? ` (${pct(evolution)} مقارنة بـ${prev.label})` : '') +
      '.' +
      (info ? ` ربح الواحدة : ${money(info.unit_margin)}. الصنف : **${CLASS_AR[info.class] || info.label}**.` : '') +
      (pairs.length ? ` ديما ياخذوها مع : ${pairs.map((x) => `${name(x.then_name)} (${Math.round(x.confidence_pct)} %)`).join('، ')}.` : ''),
    noStaff: (server, p) => `حتى كوموند${server ? ` لـ${name(server)}` : ''} في ${periodText(p)}.`,
    staff: (p, rows, flagged) =>
      `الفريق في **${periodText(p)}** :\n` +
      rows
        .map((r) => `• ${name(r.name)} : ${r.orders} كوموند، دخّل ${money(r.revenue)}، ${r.cancelled} ملغية (${iso(`${Math.round((r.cancelled / r.orders) * 100)} %`)})`)
        .join('\n') +
      (flagged.length ? `\n\n⚠ ${flagged.map(alert).join(' ')}` : ''),
    noReviews: (p) => `حتى رأي في ${periodText(p)}.`,
    reviews: (p, n, avg, negatives) =>
      `في **${periodText(p)}** : ${n} رأي، معدّل التقييم **${num(avg)} / 5**.` +
      (negatives.length
        ? ` آخر الآراء السلبية : ${negatives.map((r) => `« ${r.comment || 'بلا تعليق'} » (${r.rating}/5، ${dayLabel(r.day)})`).join(' · ')}.`
        : ' حتى رأي سلبي في الفترة هذي.'),
    noPeak: 'مازالت المبيعات ما تكفيش باش نعرفو ساعات الذروة.',
    peak: (peak, calm) =>
      `في 30 يوم، أكثر وقت فيه الخدمة هو **${peak.map((h) => `${h.hour}:00`).join('، ')}** ` +
      `(${peak.map((h) => `${h.orders} كوموند`).join('، ')}). أهدى وقت : ${calm.map((h) => `${h.hour}:00`).join(' و')}. ` +
      'زيد سرفورة في وقت الذروة، وجرّب عرض في الوقت الهادي.',
    basketsUnavailable: (reason) => `تحليل الكوموندات موش متاح : ${reason}`,
    noPairs: (product) =>
      product
        ? `ما لقيتش علاقة واضحة لـ${name(product)} : الحرفاء متاعها ما ياخذوش سلعة أخرى أكثر من الصدفة.`
        : 'مازلت ما لقيتش علاقة واضحة بين السلع.',
    upsell: (product, pairs) =>
      (product ? `مع **${name(product)}**، اقترح :\n` : 'سلع تنجم تقترحها في الكاسة :\n') +
      pairs
        .map((x) => `• ${name(x.if_name)} ← ${name(x.then_name)} : ${Math.round(x.confidence_pct)} % من الحرفاء ياخذوها ديجا (× ${num(x.lift)} أكثر من الصدفة)`)
        .join('\n') +
      '\nالاقتراحات هاذم يطلعو وحدهم في الكاسة.',
    help:
      'نجاوبك على القهوة متاعك من المبيعات الحقيقية. مثلاً :\n' +
      '• « قدّاش بعت البارح؟ »\n• « شنوة التوقّع نهار السبت؟ »\n• « علاش الإربعاء كان ضعيف؟ »\n' +
      '• « شنوة نْنحّي من المنيو؟ »\n• « شكون يلغي برشا؟ »\n• « شنوة نقترح مع اللبلابي؟ »\n' +
      'تنجم تكتب بالدارجة (بالعربي ولا بالحروف اللاتينية)، بالفرنسي ولا بالإنقليزي.',
    unknown:
      'ما فهمتش السؤال، ولا هو برّا الحاجات اللي نعرف نعملها. نجاوب على المبيعات، التوقّعات، المنيو، ' +
      'الفريق، آراء الحرفاء وساعات الذروة متاع القهوة متاعك.',
    waking: 'خدمة الذكاء الاصطناعي قاعدة تفيق (ترقد كي ما يستعملهاش حد). عاود بعد ثلاثين ثانية.',
    links: {
      dashboard: 'شوف لوحة القيادة',
      alerts: 'شوف التنبيهات',
      menu: 'شوف تحليل المنيو',
      staff: 'شوف الخدّامة',
      reviews: 'شوف الآراء',
    },
    follow: {
      forecastTomorrow: 'شنوة التوقّع غدوة؟',
      topProducts: 'شنوة أحسن السلع؟',
      forecastWeek: 'التوقّع متاع الجمعة الجاية',
      peakHours: 'وقتاش ساعات الذروة؟',
      lastWeek: 'قدّاش بعت الجمعة اللي فاتت؟',
      whoCancels: 'شكون يلغي برشا؟',
      menu: 'شنوة نْنحّي من المنيو؟',
      upsellLablabi: 'شنوة نقترح مع اللبلابي؟',
      upsellWith: (product) => `شنوة نقترح مع ${product}؟`,
      anomalies: 'فما حاجة موش عادية؟',
      soldToday: 'قدّاش بعت اليوم؟',
      soldYesterday: 'قدّاش بعت البارح؟',
      help: 'معاونة',
    },
    money,
    alert,
    dayLabel,
    periodText,
  };
}

const cache = {};
const texts = (lang) => (cache[lang === 'ar' ? 'ar' : 'fr'] ||= make(lang === 'ar' ? 'ar' : 'fr'));

module.exports = { texts, DAY_MS };
