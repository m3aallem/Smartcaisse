// Formatage des montants, dates et libellés, en français ou en derja.
// La langue courante est fixée par App.jsx (setFormatLang) dès le rendu.

let lang = (() => {
  try {
    return localStorage.getItem('smartcaisse_lang') === 'ar' ? 'ar' : 'fr';
  } catch {
    return 'fr';
  }
})();

export const setFormatLang = (l) => {
  lang = l === 'ar' ? 'ar' : 'fr';
};
export const getFormatLang = () => lang;

// Dinars tunisiens (3 décimales = millimes). Chiffres latins dans les deux langues, comme sur les tickets.
// \u00a0 = espace insécable : le montant et "DT" restent sur la même ligne.
// En derja, le montant est « isolé » (caractères Unicode FSI/PDI) : dans une phrase arabe,
// les chiffres et l'unité restent groupés au lieu d'être réordonnés par l'algorithme bidirectionnel.
export const isolate = (text) => (lang === 'ar' ? `\u2068${text}\u2069` : String(text));

export const formatDT = (value) => {
  const n = Number(value || 0).toLocaleString('fr-TN', { minimumFractionDigits: 3, maximumFractionDigits: 3 });
  return lang === 'ar' ? isolate(`${n}\u00a0د.ت`) : `${n}\u00a0DT`;
};

export const formatNumber = (value) => Number(value || 0).toLocaleString('fr-FR');

export const formatDateTime = (date) =>
  date ? new Date(date).toLocaleString('fr-FR', { dateStyle: 'short', timeStyle: 'short' }) : '—';

const WEEKDAYS = {
  fr: ['Dimanche', 'Lundi', 'Mardi', 'Mercredi', 'Jeudi', 'Vendredi', 'Samedi'],
  ar: ['الأحد', 'الإثنين', 'الثلاثاء', 'الإربعاء', 'الخميس', 'الجمعة', 'السبت'],
};
const WEEKDAYS_SHORT = {
  fr: ['Dim.', 'Lun.', 'Mar.', 'Mer.', 'Jeu.', 'Ven.', 'Sam.'],
  ar: WEEKDAYS.ar,
};

// Jour de la semaine d'une date "AAAA-MM-JJ" (ou d'un objet Date) : "Lundi" / "الإثنين".
export const weekday = (date, short = false) => {
  const d = typeof date === 'string' ? new Date(`${date.slice(0, 10)}T12:00:00Z`) : date;
  return (short ? WEEKDAYS_SHORT : WEEKDAYS)[lang][d.getUTCDay()];
};

export const STATUS_LABELS = { en_cours: 'En cours', payee: 'Payée', annulee: 'Annulée' };

export const CATEGORIES = ['Boissons chaudes', 'Boissons froides', 'Plats', 'Desserts', 'Snacks'];
export const POSITIONS = ['Gérant', 'Serveur', 'Barista', 'Cuisinier', 'Caissier'];
