import { useState } from 'react';
import { Pencil, Trash2 } from 'lucide-react';
import api, { getErrorMessage } from '../api/axios';
import useFetch from '../hooks/useFetch';
import ProductForm from '../components/ProductForm';
import Loader from '../components/Loader';
import Message from '../components/Message';
import { formatDT } from '../utils/format';
import { useT } from '../i18n';

export default function ProductsPage() {
  const { data: products, loading, error, refetch } = useFetch('/products');
  const [editing, setEditing] = useState(null); // produit en cours de modification, ou null
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState(null);
  const t = useT();

  const save = async (form) => {
    setSubmitting(true);
    setFeedback(null);
    try {
      if (editing) await api.put(`/products/${editing._id}`, form);
      else await api.post('/products', form);
      setFeedback({ variant: 'success', text: editing ? t('Produit modifié') : t('Produit ajouté') });
      setEditing(null);
      refetch();
    } catch (err) {
      setFeedback({ variant: 'error', text: getErrorMessage(err) });
    } finally {
      setSubmitting(false);
    }
  };

  const remove = async (p) => {
    if (!window.confirm(t('Supprimer « {name} » ?', { name: p.name }))) return;
    try {
      await api.delete(`/products/${p._id}`);
      refetch();
    } catch (err) {
      setFeedback({ variant: 'error', text: getErrorMessage(err) });
    }
  };

  return (
    <div>
      <h1>{t('Produits du menu')}</h1>
      <Message variant={feedback?.variant} onClose={() => setFeedback(null)}>
        {feedback?.text}
      </Message>
      <div className="two-cols wide-left">
        <section>
          {loading && <Loader text={t('Chargement...')} />}
          <Message variant="error">{error}</Message>
          {products && (
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>{t('Nom')}</th>
                    <th>{t('Catégorie')}</th>
                    <th>{t('Prix')}</th>
                    <th>{t('Coût')}</th>
                    <th>{t('Marge')}</th>
                    <th>{t('Statut')}</th>
                    <th>{t('Actions')}</th>
                  </tr>
                </thead>
                <tbody>
                  {products.map((p) => (
                    <tr key={p._id}>
                      <td>{p.name}</td>
                      <td>{t(p.category)}</td>
                      <td>{formatDT(p.price)}</td>
                      <td>{p.cost > 0 ? formatDT(p.cost) : <span className="muted">{t('à renseigner')}</span>}</td>
                      <td className={p.cost > 0 && p.price - p.cost <= 0 ? 'negative' : ''}>
                        {p.cost > 0 ? formatDT(p.price - p.cost) : '—'}
                      </td>
                      <td>{p.available ? t('Disponible') : t('Indisponible')}</td>
                      <td className="actions">
                        <button className="icon-btn" onClick={() => setEditing(p)} title={t('Modifier')} aria-label={`${t('Modifier')} ${p.name}`}>
                          <Pencil size={16} />
                        </button>
                        <button
                          className="icon-btn icon-btn-danger"
                          onClick={() => remove(p)}
                          title={t('Supprimer')}
                          aria-label={`${t('Supprimer')} ${p.name}`}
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
