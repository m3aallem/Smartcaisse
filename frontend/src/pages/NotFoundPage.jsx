import { Link } from 'react-router-dom';
import { useT } from '../i18n';

export default function NotFoundPage() {
  const t = useT();
  return (
    <div className="center">
      <h1>{t('Page introuvable')}</h1>
      <Link to="/">{t("Retour à l'accueil")}</Link>
    </div>
  );
}
