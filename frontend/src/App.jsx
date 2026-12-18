import { useEffect } from 'react';
import { useSelector } from 'react-redux';
import { Routes, Route, useLocation } from 'react-router-dom';
import api from './api/axios';
import { dirOf } from './i18n';
import { setFormatLang } from './utils/format';
import Sidebar from './components/Sidebar';
import ProtectedRoute from './components/ProtectedRoute';
import LoginPage from './pages/LoginPage';
import RegisterPage from './pages/RegisterPage';
import HomeRedirect from './pages/HomeRedirect';
import PosPage from './pages/PosPage';
import OrdersPage from './pages/OrdersPage';
import DashboardPage from './pages/DashboardPage';
import MenuInsightsPage from './pages/MenuInsightsPage';
import AssistantPage from './pages/AssistantPage';
import ProductsPage from './pages/ProductsPage';
import UsersPage from './pages/UsersPage';
import ImportPage from './pages/ImportPage';
import ReviewsPage from './pages/ReviewsPage';
import ProfilePage from './pages/ProfilePage';
import PublicReviewPage from './pages/PublicReviewPage';
import NotFoundPage from './pages/NotFoundPage';

export default function App() {
  const user = useSelector((state) => state.auth.user);
  const theme = useSelector((state) => state.ui.theme);
  const lang = useSelector((state) => state.ui.lang);
  setFormatLang(lang); // avant le rendu des pages : montants et jours dans la bonne langue
  const location = useLocation();
  const isPublicReview = location.pathname.startsWith('/donner-avis');
  const showSidebar = Boolean(user) && !isPublicReview;

  // Gestion de session : au démarrage (ou si le jeton change), on vérifie qu'il est encore valide.
  // S'il a expiré, l'API répond 401 et l'intercepteur Axios déconnecte l'utilisateur.
  useEffect(() => {
    if (user?.token) api.get('/auth/me').catch(() => {});
  }, [user?.token]);

  // Le thème est appliqué sur <html data-theme="...">, ce qui change les variables CSS.
  useEffect(() => {
    document.documentElement.dataset.theme = theme;
  }, [theme]);

  // Langue : <html lang="ar-TN" dir="rtl"> en derja, toute la mise en page passe de droite à gauche.
  useEffect(() => {
    document.documentElement.lang = lang === 'ar' ? 'ar-TN' : 'fr';
    document.documentElement.dir = dirOf(lang);
  }, [lang]);

  return (
    <div className={showSidebar ? 'layout' : 'layout no-sidebar'}>
      {showSidebar && <Sidebar />}
      <main className="content">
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
            <Route path="/analyse-menu" element={<MenuInsightsPage />} />
            <Route path="/assistant" element={<AssistantPage />} />
            <Route path="/personnel" element={<UsersPage />} />
            <Route path="/importer" element={<ImportPage />} />
            <Route path="/avis" element={<ReviewsPage />} />
          </Route>

          <Route path="*" element={<NotFoundPage />} />
        </Routes>
      </main>
    </div>
  );
}
