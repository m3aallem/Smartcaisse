import { useState } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { NavLink, useNavigate } from 'react-router-dom';
import {
  LayoutDashboard,
  ShoppingCart,
  Receipt,
  UtensilsCrossed,
  Users,
  Star,
  UserRound,
  LogOut,
  Sun,
  Moon,
  Menu,
  ChartPie,
  Bot,
  X,
  Upload,
} from 'lucide-react';
import { logout } from '../features/auth/authSlice';
import { toggleTheme } from '../features/ui/uiSlice';
import { useT } from '../i18n';
import LangSwitch from './LangSwitch';

// Liens du menu. "adminOnly" : affiché seulement pour le rôle admin (affichage conditionnel).
const LINKS = [
  { to: '/dashboard', label: 'Tableau de bord', icon: LayoutDashboard, adminOnly: true },
  { to: '/assistant', label: 'Assistant', icon: Bot, adminOnly: true },
  { to: '/caisse', label: 'Caisse', icon: ShoppingCart },
  { to: '/commandes', label: 'Commandes', icon: Receipt },
  { to: '/produits', label: 'Produits', icon: UtensilsCrossed, adminOnly: true },
  { to: '/analyse-menu', label: 'Analyse du menu', icon: ChartPie, adminOnly: true },
  { to: '/personnel', label: 'Personnel', icon: Users, adminOnly: true },
  { to: '/avis', label: 'Avis clients', icon: Star, adminOnly: true },
  { to: '/importer', label: 'Importer la caisse', icon: Upload, adminOnly: true },
  { to: '/profil', label: 'Mon profil', icon: UserRound },
];

// Initiales pour l'avatar : "Mehdi Gérant" -> "MG".
const initials = (name = '') =>
  name
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0].toUpperCase())
    .join('');

export default function Sidebar() {
  const user = useSelector((state) => state.auth.user);
  const theme = useSelector((state) => state.ui.theme);
  const t = useT();
  const cartCount = useSelector((state) => state.cart.items.reduce((n, i) => n + i.quantity, 0));
  const dispatch = useDispatch();
  const navigate = useNavigate();
  const [open, setOpen] = useState(false); // menu ouvert sur mobile
  const isAdmin = user.role === 'admin';

  const handleLogout = () => {
    dispatch(logout());
    navigate('/login');
  };

  return (
    <>
      {/* Barre du haut, visible seulement sur mobile */}
      <div className="mobile-bar">
        <span className="brand">
          Smart<span>Caisse</span>
        </span>
        <button className="icon-btn" onClick={() => setOpen(true)} aria-label={t('Ouvrir le menu')}>
          <Menu size={20} />
        </button>
      </div>

      <aside className={open ? 'sidebar open' : 'sidebar'}>
        <div className="sidebar-top">
          <span className="brand">
            <span className="brand-mark" aria-hidden="true" />
            Smart<span>Caisse</span>
          </span>
          <button className="icon-btn only-mobile" onClick={() => setOpen(false)} aria-label={t('Fermer le menu')}>
            <X size={20} />
          </button>
        </div>

        <div className="sidebar-user">
          <div className="avatar">{initials(user.name)}</div>
          <div className="sidebar-user-name">{user.name}</div>
          <div className="role-chip">{isAdmin ? t('Admin') : t('Serveur')}</div>
        </div>

        <nav className="side-nav">
          {LINKS.filter((link) => isAdmin || !link.adminOnly).map(({ to, label, icon: Icon }) => (
            <NavLink key={to} to={to} onClick={() => setOpen(false)}>
              <Icon size={18} />
              <span className="grow">{t(label)}</span>
              {to === '/caisse' && cartCount > 0 && <span className="badge">{cartCount}</span>}
            </NavLink>
          ))}
        </nav>

        <div className="sidebar-bottom">
          <LangSwitch />
          <button className="side-action" onClick={handleLogout}>
            <LogOut size={18} /> {t('Déconnexion')}
          </button>
          {/* Interrupteur de thème : l'état est dans le store Redux (slice "ui") */}
          <button
            className="theme-switch"
            onClick={() => dispatch(toggleTheme())}
            role="switch"
            aria-checked={theme === 'dark'}
            aria-label={t('Thème sombre')}
          >
            <span>{t('Clair')}</span>
            <span className={theme === 'dark' ? 'switch-track on' : 'switch-track'}>
              <span className="switch-thumb">{theme === 'dark' ? <Moon size={12} /> : <Sun size={12} />}</span>
            </span>
            <span>{t('Sombre')}</span>
          </button>
        </div>
      </aside>

      {/* Fond sombre derrière le menu ouvert sur mobile */}
      {open && <div className="backdrop" onClick={() => setOpen(false)} />}
    </>
  );
}
