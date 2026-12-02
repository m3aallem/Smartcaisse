// Formatage des montants en dinars tunisiens (3 décimales = millimes).
export const formatDT = (value) =>
  `${Number(value || 0).toLocaleString('fr-TN', { minimumFractionDigits: 3, maximumFractionDigits: 3 })} DT`;

export const formatDateTime = (date) =>
  date ? new Date(date).toLocaleString('fr-FR', { dateStyle: 'short', timeStyle: 'short' }) : '—';

export const STATUS_LABELS = { en_cours: 'En cours', payee: 'Payée', annulee: 'Annulée' };

export const CATEGORIES = ['Boissons chaudes', 'Boissons froides', 'Plats', 'Desserts', 'Snacks'];
export const POSITIONS = ['Gérant', 'Serveur', 'Barista', 'Cuisinier', 'Caissier'];
