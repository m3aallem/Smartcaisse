import { useSelector } from 'react-redux';
import { Navigate, Outlet, useLocation } from 'react-router-dom';

// Garde de route : affiche les pages enfants (<Outlet />) seulement si l'utilisateur est connecté
// et, si "roles" est fourni, s'il a l'un de ces rôles.
export default function ProtectedRoute({ roles }) {
  const user = useSelector((state) => state.auth.user);
  const location = useLocation();

  if (!user) {
    // On mémorise la page demandée pour y revenir après la connexion.
    return <Navigate to="/login" replace state={{ from: location.pathname }} />;
  }
  if (roles && !roles.includes(user.role)) {
    return <Navigate to="/" replace />;
  }
  return <Outlet />;
}
