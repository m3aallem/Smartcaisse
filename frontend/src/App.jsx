import { useEffect } from 'react';
import { useSelector } from 'react-redux';
import { Routes, Route, useLocation } from 'react-router-dom';
import api from './api/axios';
import Navbar from './components/Navbar';
import ProtectedRoute from './components/ProtectedRoute';
import LoginPage from './pages/LoginPage';
import RegisterPage from './pages/RegisterPage';
import HomeRedirect from './pages/HomeRedirect';
import PosPage from './pages/PosPage';
import OrdersPage from './pages/OrdersPage';
import DashboardPage from './pages/DashboardPage';
import ProductsPage from './pages/ProductsPage';
import UsersPage from './pages/UsersPage';
import ReviewsPage from './pages/ReviewsPage';
import ProfilePage from './pages/ProfilePage';
import PublicReviewPage from './pages/PublicReviewPage';
import NotFoundPage from './pages/NotFoundPage';

export default function App() {
  const token = useSelector((state) => state.auth.user?.token);
  const location = useLocation();
  const isPublicReview = location.pathname.startsWith('/donner-avis');

  // Gestion de session : au démarrage (ou si le jeton change), on vérifie qu'il est encore valide.
  // S'il a expiré, l'API répond 401 et l'intercepteur Axios déconnecte l'utilisateur.
  useEffect(() => {
    if (token) api.get('/auth/me').catch(() => {});
  }, [token]);

  return (
    <>
      {!isPublicReview && <Navbar />}
      <main className="container">
        <Routes>
          {/* Routes publiques */}
          <Route path="/login" element={<LoginPage />} />
          <Route path="/register" element={<RegisterPage />} />
          <Route path="/donner-avis/:orderId" element={<PublicReviewPage />} />

          {/* Routes privées : tout utilisateur connecté */}
          <Route element={<ProtectedRoute />}>
            <Route path="/" element={<HomeRedirect />} />
            <Route path="/caisse" element={<PosPage />} />
            <Route path="/commandes" element={<OrdersPage />} />
            <Route path="/profil" element={<ProfilePage />} />
          </Route>

          {/* Routes privées : admin seulement */}
          <Route element={<ProtectedRoute roles={['admin']} />}>
            <Route path="/dashboard" element={<DashboardPage />} />
            <Route path="/produits" element={<ProductsPage />} />
            <Route path="/personnel" element={<UsersPage />} />
            <Route path="/avis" element={<ReviewsPage />} />
          </Route>

          <Route path="*" element={<NotFoundPage />} />
        </Routes>
      </main>
    </>
  );
}
