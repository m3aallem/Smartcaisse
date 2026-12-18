import api, { getErrorMessage } from '../api/axios';
import useFetch from '../hooks/useFetch';
import Loader from '../components/Loader';
import Message from '../components/Message';
import { formatDateTime } from '../utils/format';
import { useT } from '../i18n';

const stars = (n) => '★'.repeat(n) + '☆'.repeat(5 - n);

export default function ReviewsPage() {
  const { data: reviews, loading, error, refetch, setData } = useFetch('/reviews');
  const t = useT();

  const remove = async (id) => {
    if (!window.confirm(t('Supprimer cet avis ?'))) return;
    try {
      await api.delete(`/reviews/${id}`);
      setData((prev) => prev.filter((r) => r._id !== id)); // mise à jour locale, sans recharger
    } catch (err) {
      window.alert(getErrorMessage(err));
      refetch();
    }
  };

  return (
    <div>
      <h1>{t('Avis clients')}</h1>
      <Message variant="error">{error}</Message>
      {loading ? (
        <Loader />
      ) : reviews?.length === 0 ? (
        <p className="muted">{t('Aucun avis pour le moment.')}</p>
      ) : (
        <div className="reviews">
          {reviews?.map((r) => (
            <article key={r._id} className={`card review ${r.rating <= 2 ? 'review-bad' : ''}`}>
              <div className="review-head">
                <span className="stars">{stars(r.rating)}</span>
                <span className="muted small">{formatDateTime(r.createdAt)}</span>
              </div>
              <p>{r.comment || <em className="muted">{t('Sans commentaire')}</em>}</p>
              <div className="muted small">
                {r.customerName ? `${r.customerName} · ` : ''}
                {t('Table {n} · Serveur : {name}', { n: r.order?.tableNumber ?? '?', name: r.order?.server?.name ?? '—' })}
              </div>
              <button className="link-danger small" onClick={() => remove(r._id)}>{t('Supprimer')}</button>
            </article>
          ))}
        </div>
      )}
    </div>
  );
}
