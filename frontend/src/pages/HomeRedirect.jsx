import { useSelector } from 'react-redux';
import { Navigate } from 'react-router-dom';

// Page d'accueil : chaque rôle est envoyé vers son écran principal.
export default function HomeRedirect() {
  const user = useSelector((state) => state.auth.user);
  return <Navigate to={user?.role === 'admin' ? '/dashboard' : '/caisse'} replace />;
}
