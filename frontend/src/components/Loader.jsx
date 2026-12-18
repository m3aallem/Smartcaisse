import { useT } from '../i18n';
export default function Loader({ text }) {
  const t = useT();
  return (
    <div className="loader" role="status">
      <span className="spinner" /> {text || t('Chargement...')}
    </div>
  );
}
