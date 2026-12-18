import { useState } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import api, { getErrorMessage } from '../api/axios';
import useFetch from '../hooks/useFetch';
import useSuggestions from '../hooks/useSuggestions';
import { Lightbulb, Plus } from 'lucide-react';
import { addItem, decrementItem, removeItem, setTable, clearCart, selectCartTotal } from '../features/cart/cartSlice';
import Loader from '../components/Loader';
import Message from '../components/Message';
import { CATEGORIES, formatDT } from '../utils/format';
import { useT } from '../i18n';

// Écran de caisse : le serveur choisit les produits, la table, puis envoie la commande.
export default function PosPage() {
  const { data: products, loading, error } = useFetch('/products?available=true');
  const [category, setCategory] = useState('Tous');
  const [sending, setSending] = useState(false);
  const [feedback, setFeedback] = useState(null);
  const { items, tableNumber } = useSelector((state) => state.cart);
  const total = useSelector(selectCartTotal);
  const dispatch = useDispatch();
  const suggestions = useSuggestions(items);
  const t = useT();

  const visible = (products || []).filter((p) => category === 'Tous' || p.category === category);

  const sendOrder = async () => {
    setSending(true);
    setFeedback(null);
    try {
      const payload = {
        tableNumber: Number(tableNumber),
        items: items.map((i) => ({ product: i.product._id, quantity: i.quantity })),
      };
      const { data } = await api.post('/orders', payload);
      dispatch(clearCart());
      setFeedback({ variant: 'success', text: t('Commande envoyée : table {table}, {total}', { table: data.tableNumber, total: formatDT(data.total) }) });
    } catch (err) {
      setFeedback({ variant: 'error', text: getErrorMessage(err) });
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="pos">
      <section>
        <h1>{t('Caisse')}</h1>
        <div className="tabs">
          {['Tous', ...CATEGORIES].map((c) => (
            <button key={c} className={c === category ? 'tab active' : 'tab'} onClick={() => setCategory(c)}>
              {t(c)}
            </button>
          ))}
        </div>
        {loading && <Loader text={t('Chargement...')} />}
        <Message variant="error">{error}</Message>
        <div className="product-grid">
          {visible.map((p) => (
            <button key={p._id} className="product-tile" onClick={() => dispatch(addItem(p))}>
              <span className="product-name">{p.name}</span>
              <span className="product-price">{formatDT(p.price)}</span>
            </button>
          ))}
        </div>
      </section>

      <aside className="card cart">
        <h2>{t('Commande')}</h2>
        <label>
          {t('Numéro de table')}
          <input
            type="number"
            min="1"
            value={tableNumber}
            onChange={(e) => dispatch(setTable(e.target.value))}
            placeholder={t('Ex : 4')}
          />
        </label>

        {items.length === 0 ? (
          <p className="muted">{t("Touchez un produit pour l'ajouter.")}</p>
        ) : (
          <ul className="cart-lines">
            {items.map((i) => (
              <li key={i.product._id}>
                <span className="grow">{i.product.name}</span>
                <button className="qty" onClick={() => dispatch(decrementItem(i.product._id))}>−</button>
                <span className="qty-value">{i.quantity}</span>
                <button className="qty" onClick={() => dispatch(addItem(i.product))}>+</button>
                <span className="line-total">{formatDT(i.quantity * i.product.price)}</span>
                <button className="link-danger" onClick={() => dispatch(removeItem(i.product._id))} aria-label={t('Retirer')}>
                  ×
                </button>
              </li>
            ))}
          </ul>
        )}

        {/* Suggestions IA : produits souvent pris avec ceux du panier */}
        {suggestions.length > 0 && (
          <div className="suggestions">
            <span className="suggestions-title">
              <Lightbulb size={15} /> {t('Souvent pris avec')}
            </span>
            {suggestions.map((s) => (
              <button key={s._id} className="suggestion" onClick={() => dispatch(addItem(s))} title={
                  s.becauseName
                    ? t('{pct} % des clients qui prennent « {name} » le prennent aussi', {
                        pct: Math.round(s.confidencePct),
                        name: s.becauseName,
                      })
                    : s.reason
                }
              >
                <Plus size={14} />
                <span className="grow">{s.name}</span>
                <span className="suggestion-price">{formatDT(s.price)}</span>
              </button>
            ))}
          </div>
        )}

        <div className="cart-total">
          <span>{t('Total')}</span>
          <strong>{formatDT(total)}</strong>
        </div>
        <Message variant={feedback?.variant} onClose={() => setFeedback(null)}>
          {feedback?.text}
        </Message>
        <button className="btn btn-block" disabled={!items.length || !tableNumber || sending} onClick={sendOrder}>
          {sending ? t('Envoi...') : t('Envoyer la commande')}
        </button>
        {items.length > 0 && (
          <button className="btn btn-light btn-block" onClick={() => dispatch(clearCart())}>
            {t('Vider')}
          </button>
        )}
      </aside>
    </div>
  );
}
