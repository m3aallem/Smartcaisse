import { useState } from 'react';
import { Pencil, Trash2 } from 'lucide-react';
import api, { getErrorMessage } from '../api/axios';
import useFetch from '../hooks/useFetch';
import ProductForm from '../components/ProductForm';
import Loader from '../components/Loader';
import Message from '../components/Message';
import { formatDT } from '../utils/format';

export default function ProductsPage() {
  const { data: products, loading, error, refetch } = useFetch('/products');
  const [editing, setEditing] = useState(null); // produit en cours de modification, ou null
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState(null);

  const save = async (form) => {
    setSubmitting(true);
    setFeedback(null);
    try {
      if (editing) await api.put(`/products/${editing._id}`, form);
      else await api.post('/products', form);
      setFeedback({ variant: 'success', text: editing ? 'Produit modifié' : 'Produit ajouté' });
      setEditing(null);
      refetch();
    } catch (err) {
      setFeedback({ variant: 'error', text: getErrorMessage(err) });
    } finally {
      setSubmitting(false);
    }
  };

  const remove = async (p) => {
    if (!window.confirm(`Supprimer « ${p.name} » ?`)) return;
    try {
      await api.delete(`/products/${p._id}`);
      refetch();
    } catch (err) {
      setFeedback({ variant: 'error', text: getErrorMessage(err) });
    }
  };

  return (
    <div>
      <h1>Produits du menu</h1>
      <Message variant={feedback?.variant} onClose={() => setFeedback(null)}>
        {feedback?.text}
      </Message>
      <div className="two-cols wide-left">
        <section>
          {loading && <Loader />}
          <Message variant="error">{error}</Message>
          {products && (
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Nom</th>
                    <th>Catégorie</th>
                    <th>Prix</th>
                    <th>Coût</th>
                    <th>Marge</th>
                    <th>Statut</th>
                    <th>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {products.map((p) => (
                    <tr key={p._id}>
                      <td>{p.name}</td>
                      <td>{p.category}</td>
                      <td>{formatDT(p.price)}</td>
                      <td>{formatDT(p.cost)}</td>
                      <td className={p.price - p.cost <= 0 ? 'negative' : ''}>{formatDT(p.price - p.cost)}</td>
                      <td>{p.available ? 'Disponible' : 'Indisponible'}</td>
                      <td className="actions">
                        <button className="icon-btn" onClick={() => setEditing(p)} title="Modifier" aria-label={`Modifier ${p.name}`}>
                          <Pencil size={16} />
                        </button>
                        <button
                          className="icon-btn icon-btn-danger"
                          onClick={() => remove(p)}
                          title="Supprimer"
                          aria-label={`Supprimer ${p.name}`}
                        >
                          <Trash2 size={16} />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
        <ProductForm
          key={editing?._id || 'nouveau'}
          initial={editing}
          onSubmit={save}
          onCancel={() => setEditing(null)}
          submitting={submitting}
        />
      </div>
    </div>
  );
}
