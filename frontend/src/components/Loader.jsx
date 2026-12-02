export default function Loader({ text = 'Chargement...' }) {
  return (
    <div className="loader" role="status">
      <span className="spinner" /> {text}
    </div>
  );
}
