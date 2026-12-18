import { useState } from 'react';
import { CATEGORIES } from '../utils/format';
import { useT } from '../i18n';

const EMPTY = { name: '', category: CATEGORIES[0], price: '', cost: '', available: true };

// Formulaire contrôlé : chaque champ est lié au state "form" (value + onChange).
// Réutilisé pour la création (initial = null) et la modification (initial = produit).
// Le parent lui donne une "key" différente par produit : React recrée alors le composant,
// et le state repart de la valeur initiale ci-dessous.
export default function ProductForm({ initial, onSubmit, onCancel, submitting }) {
  const [form, setForm] = useState(() => (initial ? { ...EMPTY, ...initial } : EMPTY));
  const t = useT();

  const handleChange = (e) => {
    const { name, value, type, checked } = e.target;
    setForm((prev) => ({ ...prev, [name]: type === 'checkbox' ? checked : value }));
  };

  const handleSubmit = (e) => {
    e.preventDefault(); // empêche le rechargement de la page
    onSubmit({ ...form, price: Number(form.price), cost: Number(form.cost || 0) });
  };

  return (
    <form className="card form" onSubmit={handleSubmit}>
      <h3>{initial ? t('Modifier le produit') : t('Nouveau produit')}</h3>
      <label>
        {t('Nom')}
        <input name="name" value={form.name} onChange={handleChange} required />
      </label>
      <label>
        {t('Catégorie')}
        <select name="category" value={form.category} onChange={handleChange}>
          {CATEGORIES.map((c) => (
            <option key={c} value={c}>
              {t(c)}
            </option>
          ))}
        </select>
      </label>
      <div className="form-row">
        <label>
          {t('Prix de vente (DT)')}
          <input name="price" type="number" step="0.001" min="0" value={form.price} onChange={handleChange} required />
        </label>
        <label>
          {t('Coût de revient (DT)')}
          <input name="cost" type="number" step="0.001" min="0" value={form.cost} onChange={handleChange} />
        </label>
      </div>
      <label className="checkbox">
        <input name="available" type="checkbox" checked={form.available} onChange={handleChange} />
        {t('Disponible à la vente')}
      </label>
      <div className="form-actions">
        <button className="btn" type="submit" disabled={submitting}>
          {submitting ? t('Enregistrement...') : t('Enregistrer')}
        </button>
        {initial && (
          <button className="btn btn-light" type="button" onClick={onCancel}>
            {t('Annuler')}
          </button>
        )}
      </div>
    </form>
  );
}
