import { useState } from 'react';
import { useParams } from 'react-router-dom';
import api, { getErrorMessage } from '../api/axios';
import Message from '../components/Message';
import LangSwitch from '../components/LangSwitch';
import { useT } from '../i18n';

// Page publique (sans connexion) : le client note sa commande via le lien ou le QR code.
export default function PublicReviewPage() {
  const { orderId } = useParams(); // paramètre dynamique de l'URL /donner-avis/:orderId
  const [rating, setRating] = useState(0);
  const [comment, setComment] = useState('');
  const [customerName, setCustomerName] = useState('');
  const [sent, setSent] = useState(false);
  const [error, setError] = useState(null);
  const t = useT();

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!rating) return setError(t('Choisissez une note de 1 à 5'));
    try {
      await api.post('/reviews', { order: orderId, rating, comment, customerName });
      setSent(true);
    } catch (err) {
      setError(getErrorMessage(err));
    }
  };

  if (sent) {
    return (
      <div className="auth-page">
        <div className="card auth-card center">
          <h1>{t('Merci !')}</h1>
          <p>{t('Votre avis a bien été transmis au responsable.')}</p>
        </div>
      </div>
    );
  }

  return (
    <div className="auth-page">
      <form className="card form auth-card" onSubmit={handleSubmit}>
        <LangSwitch className="auth-lang" />
        <h1>{t('Comment était votre visite ?')}</h1>
        <Message variant="error">{error}</Message>
        <div className="star-picker" role="radiogroup" aria-label={t('Note')}>
          {[1, 2, 3, 4, 5].map((n) => (
            <button
              type="button"
              key={n}
              className={n <= rating ? 'star on' : 'star'}
              onClick={() => setRating(n)}
              aria-label={t('{n} sur 5', { n })}
            >
              ★
            </button>
          ))}
        </div>
        <label>
          {t('Commentaire (facultatif)')}
          <textarea rows={3} maxLength={500} value={comment} onChange={(e) => setComment(e.target.value)} />
        </label>
        <label>
          {t('Votre prénom (facultatif)')}
          <input maxLength={60} value={customerName} onChange={(e) => setCustomerName(e.target.value)} />
        </label>
        <button className="btn btn-block" type="submit">
          {t('Envoyer mon avis')}
        </button>
      </form>
    </div>
  );
}
