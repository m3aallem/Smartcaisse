import { Link } from 'react-router-dom';

export default function NotFoundPage() {
  return (
    <div className="center">
      <h1>Page introuvable</h1>
      <Link to="/">Retour à l'accueil</Link>
    </div>
  );
}
