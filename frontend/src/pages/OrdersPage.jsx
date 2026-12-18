import { useState } from 'react';
import { useSelector } from 'react-redux';
import api, { getErrorMessage } from '../api/axios';
import useFetch from '../hooks/useFetch';
import Loader from '../components/Loader';
import Message from '../components/Message';
import { formatDT, formatDateTime, STATUS_LABELS } from '../utils/format';
import { useT } from '../i18n';

export default function OrdersPage() {
  const [status, setStatus] = useState('en_cours');
  const { data: orders, loading, error, refetch } = useFetch(`/orders${status ? `?status=${status}` : ''}`);
  const [cancelId, setCancelId] = useState(null);
  const [reason, setReason] = useState('');
  const [feedback, setFeedback] = useState(null);
  const isAdmin = useSelector((state) => state.auth.user?.role === 'admin');
  const t = useT();

  // Fonction générique : exécute une action API puis recharge la liste.
  const run = async (action, successText) => {
    setFeedback(null);
    try {
      await action();
      setFeedback({ variant: 'success', text: successText });
      refetch();
    } catch (err) {
      setFeedback({ variant: 'error', text: getErrorMessage(err) });
    }
  };

  const pay = (id) => run(() => api.put(`/orders/${id}/status`, { status: 'payee' }), t('Commande encaissée'));

  const confirmCancel = (e) => {
    e.preventDefault();
    run(() => api.put(`/orders/${cancelId}/status`, { status: 'annulee', cancelReason: reason }), t('Commande annulée'));
    setCancelId(null);
    setReason('');
  };

  const remove = (id) => {
    if (window.confirm(t('Supprimer définitivement cette commande ?'))) {
      run(() => api.delete(`/orders/${id}`), t('Commande supprimée'));
    }
  };

  const copyReviewLink = async (id) => {
    const link = `${window.location.origin}/donner-avis/${id}`;
    try {
      await navigator.clipboard.writeText(link);
      setFeedback({ variant: 'info', text: t("Lien d'avis copié : {link}", { link }) });
    } catch {
      setFeedback({ variant: 'info', text: t("Lien d'avis : {link}", { link }) });
    }
  };

  return (
    <div>
      <div className="page-header">
        <h1>{t('Commandes')}</h1>
        <select value={status} onChange={(e) => setStatus(e.target.value)}>
          <option value="en_cours">{t('En cours')}</option>
          <option value="payee">{t('Payées')}</option>
          <option value="annulee">{t('Annulées')}</option>
          <option value="">{t('Toutes')}</option>
        </select>
      </div>

      <Message variant={feedback?.variant} onClose={() => setFeedback(null)}>
        {feedback?.text}
      </Message>
      <Message variant="error">{error}</Message>

      {cancelId && (
        <form className="card form inline-form" onSubmit={confirmCancel}>
          <label className="grow">
            {t("Motif d'annulation")}
            <input value={reason} onChange={(e) => setReason(e.target.value)} required autoFocus />
          </label>
          <button className="btn btn-danger" type="submit">{t('Confirmer')}</button>
          <button className="btn btn-light" type="button" onClick={() => setCancelId(null)}>{t('Retour')}</button>
        </form>
      )}

      {loading ? (
        <Loader text={t('Chargement...')} />
      ) : orders?.length === 0 ? (
        <p className="muted">{t('Aucune commande.')}</p>
      ) : (
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>{t('Date')}</th>
                <th>{t('Table')}</th>
                {isAdmin && <th>{t('Serveur')}</th>}
                <th>{t('Produits')}</th>
                <th>{t('Total')}</th>
                <th>{t('Statut')}</th>
                <th>{t('Actions')}</th>
              </tr>
            </thead>
            <tbody>
              {orders?.map((o) => (
                <tr key={o._id}>
                  <td>{formatDateTime(o.createdAt)}</td>
                  <td>{o.tableNumber}</td>
                  {isAdmin && <td>{o.server?.name}</td>}
                  <td>
                    {o.items.map((i) => `${i.quantity} × ${i.product?.name || t('Produit supprimé')}`).join(', ')}
                  </td>
                  <td>{formatDT(o.total)}</td>
                  <td>
                    <span className={`pill pill-${o.status}`}>{t(STATUS_LABELS[o.status])}</span>
                    {o.cancelReason && <div className="muted small">{o.cancelReason}</div>}
                  </td>
                  <td className="actions">
                    {o.status === 'en_cours' && (
                      <>
                        <button className="btn btn-small" onClick={() => pay(o._id)}>{t('Encaisser')}</button>
                        <button className="btn btn-small btn-light" onClick={() => setCancelId(o._id)}>{t('Annuler')}</button>
                      </>
                    )}
                    {o.status === 'payee' && (
                      <button className="btn btn-small btn-light" onClick={() => copyReviewLink(o._id)}>{t('Lien avis')}</button>
                    )}
                    {isAdmin && (
                      <button className="btn btn-small btn-danger" onClick={() => remove(o._id)}>{t('Supprimer')}</button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
