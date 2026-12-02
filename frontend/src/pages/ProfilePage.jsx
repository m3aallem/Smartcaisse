import { useState, useEffect } from 'react';
import { useSelector } from 'react-redux';
import api, { getErrorMessage } from '../api/axios';
import Loader from '../components/Loader';
import Message from '../components/Message';
import { POSITIONS } from '../utils/format';

export default function ProfilePage() {
  const user = useSelector((state) => state.auth.user);
  const [form, setForm] = useState({ phone: '', position: 'Serveur', bio: '', hireDate: '' });
  const [loading, setLoading] = useState(true);
  const [feedback, setFeedback] = useState(null);

  // Chargement du profil au montage du composant (tableau de dépendances vide).
  useEffect(() => {
    api
      .get('/profiles/me')
      .then(({ data }) =>
        setForm({
          phone: data.phone || '',
          position: data.position || 'Serveur',
          bio: data.bio || '',
          hireDate: data.hireDate ? data.hireDate.slice(0, 10) : '',
        })
      )
      .catch((err) => {
        // 404 = profil pas encore créé : on garde le formulaire vide.
        if (err.response?.status !== 404) setFeedback({ variant: 'error', text: getErrorMessage(err) });
      })
      .finally(() => setLoading(false));
  }, []);

  const handleChange = (e) => setForm({ ...form, [e.target.name]: e.target.value });

  const handleSubmit = async (e) => {
    e.preventDefault();
    try {
      await api.put('/profiles/me', { ...form, hireDate: form.hireDate || undefined });
      setFeedback({ variant: 'success', text: 'Profil enregistré' });
    } catch (err) {
      setFeedback({ variant: 'error', text: getErrorMessage(err) });
    }
  };

  if (loading) return <Loader />;

  return (
    <div className="narrow">
      <h1>Mon profil</h1>
      <p className="muted">
        {user.name} · {user.email}
      </p>
      <form className="card form" onSubmit={handleSubmit}>
        <Message variant={feedback?.variant} onClose={() => setFeedback(null)}>
          {feedback?.text}
        </Message>
        <label>
          Téléphone
          <input name="phone" value={form.phone} onChange={handleChange} placeholder="+216 ..." />
        </label>
        <label>
          Poste
          <select name="position" value={form.position} onChange={handleChange}>
            {POSITIONS.map((p) => (
              <option key={p}>{p}</option>
            ))}
          </select>
        </label>
        <label>
          Date d'embauche
          <input name="hireDate" type="date" value={form.hireDate} onChange={handleChange} />
        </label>
        <label>
          Bio
          <textarea name="bio" rows={3} maxLength={300} value={form.bio} onChange={handleChange} />
        </label>
        <button className="btn" type="submit">Enregistrer</button>
      </form>
    </div>
  );
}
