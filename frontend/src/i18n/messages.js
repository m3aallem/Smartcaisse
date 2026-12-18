// Messages calculés par le serveur (alertes, prévision) rédigés dans la langue du gérant.
// Le serveur envoie, en plus du texte français, les valeurs brutes ("params") :
// en derja, on rédige le message ici ; sans params (ancienne version de l'API), on garde le français.
import { formatDT, weekday, isolate } from '../utils/format';

const pct = (x) => isolate(`${Math.round(Math.abs(x) * 100)} %`);
const signedPct = (x) => isolate(`${x >= 0 ? '+' : '−'}${Math.round(Math.abs(x) * 100)} %`);
const dm = (iso) => isolate(`${iso.slice(8, 10)}/${iso.slice(5, 7)}`);
const dt = (v) => formatDT(Math.round(v));

const CONTEXT_AR = {
  ramadan: 'رمضان',
  fin_ramadan: 'آخر رمضان والعيد',
  vacances: 'عطلة المدارس',
  saison: 'تبدّل الموسم السياحي',
  ferie: 'نهار عطلة رسمية',
};

const AR = {
  annulations: (p) =>
    `${isolate(p.server)} : ${p.cancelled} كوموند ملغية من ${p.orders} في ${p.days} ${p.days > 10 ? 'يوم' : 'أيام'} (${pct(p.rate)})` +
    (p.peer_rate !== undefined ? `، والبقية من الفريق ${pct(p.peer_rate)} برك.` : '.') +
    (p.p_value !== undefined
      ? ` الاحتمال إنها صدفة: ${p.p_value < 0.001 ? 'أقل من 1 على 1000' : `تقريب ${(p.p_value * 100).toFixed(1)} %`}.`
      : ''),
  fermeture: (p) =>
    `${weekday(p.date)} ${dm(p.date)} : ما تباع شي (ولا تقريب)، والعادة تقريب ${dt(p.expected)}. سكّرتو، ولا الكاسة طاحت؟`,
  journee: (p) =>
    `${weekday(p.date)} ${dm(p.date)} : ${dt(p.actual)} في عوض تقريب ${dt(p.expected)} (${signedPct(p.gap)})، ` +
    `${p.gap < 0 ? 'أقل' : 'أكثر'} برشا من العادة متاع القهوة.`,
  rythme: (p) => {
    let hint;
    if (p.context) hint = `الفترة فيها ${CONTEXT_AR[p.context] || p.context} : تنجم تكون حكاية الروزنامة.`;
    else if (p.gap < 0) hint = 'حتى مناسبة في الروزنامة ما تفسّرها : منافس، خدمة في الطريق، عطب، الطقس؟';
    else hint = 'حتى مناسبة في الروزنامة ما تفسّرها : حرفاء جدد؟ حضّر السلعة والخدّامة.';
    const merged = p.merged ? ` (فيها ${p.merged} نهار غير عادي في نفس الاتجاه.)` : '';
    return `آخر 7 أيام : ${dt(p.actual)} في عوض تقريب ${dt(p.expected)} كيف الجمعات اللي قبل (${signedPct(p.gap)}). ${hint}${merged}`;
  },
  produit: (p) =>
    `« ${isolate(p.product)} » : تطلب ${p.observed} مرة في ${p.days} ${p.days > 10 ? 'يوم' : 'أيام'}، والعادة تقريب ${p.expected} ` +
    `(${signedPct(p.observed / p.expected - 1)}). كمّل الستوك؟ الجودة؟ السوم؟`,
  avis: (p) => `${p.count} رأي سلبي (نجمتين ولا أقل) هالجمعة. شوفهم في أقرب وقت.`,
  activite: (p) => `الخدمة خفيفة : ${dt(p.actual)} مدخول في عوض ${dt(p.expected)} متوقّعين اليوم.`,
  marge: (p) => `الربح صفر ولا خسارة في « ${isolate(p.product)} » : السوم ${formatDT(p.price)}، الكلفة ${formatDT(p.cost)}.`,
  menu: (p) =>
    `ما تباع شي في 30 يوم : ${p.products.map(isolate).join('، ')}${p.more ? ` و${p.more} أخرين` : ''}. تنحّيهم ولا تبرزهم؟`,
};

export function alertText(alert, lang) {
  if (lang === 'ar' && alert.params && AR[alert.type]) {
    try {
      return AR[alert.type](alert.params);
    } catch {
      return alert.message;
    }
  }
  return alert.message;
}

// Phrase sous la prévision des 7 jours : quelle méthode a été retenue et pourquoi.
export function forecastText(forecast, lang) {
  if (lang !== 'ar') return forecast.message;
  const v = forecast.validation;
  switch (forecast.source) {
    case 'ia':
      return `اخترنا موديل الذكاء الاصطناعي على ${forecast.historyDays} يوم تاريخ (غلطة ${v.wmape_model} % للموديل و${v.wmape_rule} % للقاعدة، في آخر ${v.weeks} جمعات).`;
    case 'regle-validee':
      return `اخترنا القاعدة البسيطة : كانت أدق في آخر ${v.weeks} جمعات (${v.wmape_model} % غلطة للموديل و${v.wmape_rule} % للقاعدة).`;
    case 'historique-court':
      return `${forecast.historyDays} يوم تاريخ برك : نستعملو القاعدة البسيطة (الموديل يبدا من 84 يوم).`;
    default:
      return 'معدّل آخر 4 أيام كيف كيف في الجمعة (خدمة الذكاء الاصطناعي مش متاحة).';
  }
}
