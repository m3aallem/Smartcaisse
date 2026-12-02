// Message coloré réutilisable : variant = "error" | "success" | "warning" | "info".
export default function Message({ variant = 'info', children, onClose }) {
  if (!children) return null;
  return (
    <div className={`message message-${variant}`}>
      <span>{children}</span>
      {onClose && (
        <button className="message-close" onClick={onClose} aria-label="Fermer">
          ×
        </button>
      )}
    </div>
  );
}
