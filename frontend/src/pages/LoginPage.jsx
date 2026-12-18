import { useState, useEffect } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { login, clearError } from '../features/auth/authSlice';
import Message from '../components/Message';
import LangSwitch from '../components/LangSwitch';
import { useT } from '../i18n';

export default function LoginPage() {
  const [form, setForm] = useState({ email: '', password: '' });
  const { user, loading, error } = useSelector((state) => state.auth);
  const dispatch = useDispatch();
  const navigate = useNavigate();
  const location = useLocation();
  const t = useT();

  // Dès que l'utilisateur est connecté, on le redirige (vers la page demandée avant, sinon l'accueil).
  useEffect(() => {
    if (user) navigate(location.state?.from || '/', { replace: true });
  }, [user, navigate, location.state]);

  // Nettoyage : on efface l'erreur en quittant la page.
  useEffect(() => () => dispatch(clearError()), [dispatch]);

  const handleChange = (e) => setForm({ ...form, [e.target.name]: e.target.value });

  const handleSubmit = (e) => {
    e.preventDefault();
    dispatch(login(form));
  };

  return (
    <div className="auth-page">
      <form className="card form auth-card" onSubmit={handleSubmit}>
        <LangSwitch className="auth-lang" />
        <span className="brand">
          <span className="brand-mark" aria-hidden="true" />
          Smart<span>Caisse</span>
        </span>
        <h1>{t('Connexion')}</h1>
        <p className="muted">{t('Gardez votre caisse. Nous la rendons intelligente.')}</p>
        <Message variant="error">{error}</Message>
        <label>
          {t('Email')}
          <input name="email" type="email" value={form.email} onChange={handleChange} required autoFocus />
        </label>
        <label>
          {t('Mot de passe')}
          <input name="password" type="password" value={form.password} onChange={handleChange} required />
        </label>
        <button className="btn btn-block" type="submit" disabled={loading}>
          {loading ? t('Connexion...') : t('Se connecter')}
        </button>
        <p className="muted center">
          {t('Pas de compte ?')} <Link to="/register">{t('Créer un compte')}</Link>
        </p>
      </form>
    </div>
  );
}
