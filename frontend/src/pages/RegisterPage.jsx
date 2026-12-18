import { useState, useEffect } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { Link, useNavigate } from 'react-router-dom';
import { register, clearError } from '../features/auth/authSlice';
import Message from '../components/Message';
import LangSwitch from '../components/LangSwitch';
import { useT } from '../i18n';

export default function RegisterPage() {
  const [form, setForm] = useState({ name: '', email: '', password: '', confirm: '' });
  const [localError, setLocalError] = useState(null);
  const { user, loading, error } = useSelector((state) => state.auth);
  const dispatch = useDispatch();
  const navigate = useNavigate();
  const t = useT();

  useEffect(() => {
    if (user) navigate('/', { replace: true });
  }, [user, navigate]);

  useEffect(() => () => dispatch(clearError()), [dispatch]);

  const handleChange = (e) => setForm({ ...form, [e.target.name]: e.target.value });

  const handleSubmit = (e) => {
    e.preventDefault();
    // Validation côté client avant d'appeler l'API.
    if (form.password !== form.confirm) return setLocalError(t('Les mots de passe ne correspondent pas'));
    setLocalError(null);
    const { name, email, password } = form;
    dispatch(register({ name, email, password }));
  };

  return (
    <div className="auth-page">
      <form className="card form auth-card" onSubmit={handleSubmit}>
        <LangSwitch className="auth-lang" />
        <span className="brand">
          <span className="brand-mark" aria-hidden="true" />
          Smart<span>Caisse</span>
        </span>
        <h1>{t('Créer un compte')}</h1>
        <p className="muted">{t('Le premier compte créé devient administrateur (gérant).')}</p>
        <Message variant="error">{localError || error}</Message>
        <label>
          {t('Nom complet')}
          <input name="name" value={form.name} onChange={handleChange} required autoFocus />
        </label>
        <label>
          {t('Email')}
          <input name="email" type="email" value={form.email} onChange={handleChange} required />
        </label>
        <label>
          {t('Mot de passe (6 caractères minimum)')}
          <input name="password" type="password" minLength={6} value={form.password} onChange={handleChange} required />
        </label>
        <label>
          {t('Confirmer le mot de passe')}
          <input name="confirm" type="password" value={form.confirm} onChange={handleChange} required />
        </label>
        <button className="btn btn-block" type="submit" disabled={loading}>
          {loading ? t('Création...') : t("S'inscrire")}
        </button>
        <p className="muted center">
          {t('Déjà inscrit ?')} <Link to="/login">{t('Se connecter')}</Link>
        </p>
      </form>
    </div>
  );
}
