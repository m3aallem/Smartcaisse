import { useDispatch, useSelector } from 'react-redux';
import { NavLink, useNavigate } from 'react-router-dom';
import { logout } from '../features/auth/authSlice';

export default function Navbar() {
  const user = useSelector((state) => state.auth.user);
  const cartCount = useSelector((state) => state.cart.items.reduce((n, i) => n + i.quantity, 0));
  const dispatch = useDispatch();
  const navigate = useNavigate();
  const isAdmin = user?.role === 'admin';

  const handleLogout = () => {
    dispatch(logout());
    navigate('/login');
  };

  return (
    <header className="navbar">
      <NavLink to="/" className="brand">
        Smart<span>Caisse</span>
      </NavLink>

      {/* Affichage conditionnel : les liens dépendent de la connexion et du rôle */}
      {user && (
        <nav className="nav-links">
          {isAdmin && <NavLink to="/dashboard">Tableau de bord</NavLink>}
          <NavLink to="/caisse">
            Caisse{cartCount > 0 && <span className="badge">{cartCount}</span>}
          </NavLink>
          <NavLink to="/commandes">Commandes</NavLink>
          {isAdmin && <NavLink to="/produits">Produits</NavLink>}
          {isAdmin && <NavLink to="/personnel">Personnel</NavLink>}
          {isAdmin && <NavLink to="/avis">Avis</NavLink>}
          <NavLink to="/profil">Profil</NavLink>
        </nav>
      )}

      <div className="nav-user">
        {user ? (
          <>
            <span className="muted">
              {user.name} · {isAdmin ? 'Admin' : 'Serveur'}
            </span>
            <button className="btn btn-light" onClick={handleLogout}>
              Déconnexion
            </button>
          </>
        ) : (
          <NavLink to="/login">Connexion</NavLink>
        )}
      </div>
    </header>
  );
}
