import { useState } from 'react';
import { useSelector } from 'react-redux';
import api, { getErrorMessage } from '../api/axios';
import useFetch from '../hooks/useFetch';
import Loader from '../components/Loader';
import Message from '../components/Message';
import { formatDT, formatDateTime, STATUS_LABELS } from '../utils/format';

export default function OrdersPage() {
  const [status, setStatus] = useState('en_cours');
  const { data: orders, loading, error, refetch } = useFetch(`/orders${status ? `?status=${status}` : ''}`);
  const [cancelId, setCancelId] = useState(null);
  const [reason, setReason] = useState('');
  const [feedback, setFeedback] = useState(null);
  const isAdmin = useSelector((state) => state.auth.user?.role === 'admin');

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

  const pay = (id) => run(() => api.put(`/orders/${id}/status`, { status: 'payee' }), 'Commande encaissée');

  const confirmCancel = (e) => {
    e.preventDefault();
    run(() => api.put(`/orders/${cancelId}/status`, { status: 'annulee', cancelReason: reason }), 'Commande annulée');
    setCancelId(null);
    setReason('');
  };

  const remove = (id) => {
    if (window.confirm('Supprimer définitivement cette commande ?')) {
      run(() => api.delete(`/orders/${id}`), 'Commande supprimée');
    }
  };

  const copyReviewLink = async (id) => {
    const link = `${window.location.origin}/donner-avis/${id}`;
    try {
      await navigator.clipboard.writeText(link);
      setFeedback({ variant: 'info', text: `Lien d'avis copié : ${link}` });
    } catch {
      setFeedback({ variant: 'info', text: `Lien d'avis : ${link}` });
    }
  };

  return (
    <div>
      <div className="page-header">
        <h1>Commandes</h1>
        <select value={status} onChange={(e) => setStatus(e.target.value)}>
          <option value="en_cours">En cours</option>
          <option value="payee">Payées</option>
          <option value="annulee">Annulées</option>
          <option value="">Toutes</option>
        </select>
      </div>

      <Message variant={feedback?.variant} onClose={() => setFeedback(null)}>
        {feedback?.text}
      </Message>
      <Message variant="error">{error}</Message>

      {cancelId && (
        <form className="card form inline-form" onSubmit={confirmCancel}>
          <label className="grow">
            Motif d'annulation
            <input value={reason} onChange={(e) => setReason(e.target.value)} required autoFocus />
          </label>
          <button className="btn btn-danger" type="submit">Confirmer</button>
          <button className="btn btn-light" type="button" onClick={() => setCancelId(null)}>Retour</button>
        </form>
      )}

      {loading ? (
        <Loader />
      ) : orders?.length === 0 ? (
        <p className="muted">Aucune commande.</p>
      ) : (
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Date</th>
                <th>Table</th>
                {isAdmin && <th>Serveur</th>}
                <th>Produits</th>
                <th>Total</th>
                <th>Statut</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {orders?.map((o) => (
                <tr key={o._id}>
                  <td>{formatDateTime(o.createdAt)}</td>
                  <td>{o.tableNumber}</td>
                  {isAdmin && <td>{o.server?.name}</td>}
                  <td>
                    {o.items.map((i) => `${i.quantity} × ${i.product?.name || 'Produit supprimé'}`).join(', ')}
                  </td>
                  <td>{formatDT(o.total)}</td>
                  <td>
                    <span className={`pill pill-${o.status}`}>{STATUS_LABELS[o.status]}</span>
                    {o.cancelReason && <div className="muted small">{o.cancelReason}</div>}
                  </td>
                  <td className="actions">
                    {o.status === 'en_cours' && (
                      <>
                        <button className="btn btn-small" onClick={() => pay(o._id)}>Encaisser</button>
                        <button className="btn btn-small btn-light" onClick={() => setCancelId(o._id)}>Annuler</button>
                      </>
                    )}
                    {o.status === 'payee' && (
                      <button className="btn btn-small btn-light" onClick={() => copyReviewLink(o._id)}>Lien avis</button>
                    )}
                    {isAdmin && (
                      <button className="btn btn-small btn-danger" onClick={() => remove(o._id)}>Supprimer</button>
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
