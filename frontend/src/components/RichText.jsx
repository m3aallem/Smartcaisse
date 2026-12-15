// Affiche le texte des réponses de l'assistant : retours à la ligne, puces « • » et **gras**.
// Pas de dangerouslySetInnerHTML : le texte est découpé et rendu en éléments React,
// donc aucun code HTML ne peut être injecté par une réponse.
const renderInline = (line) =>
  line.split(/(\*\*[^*]+\*\*)/g).map((part, i) =>
    part.startsWith('**') && part.endsWith('**') ? <strong key={i}>{part.slice(2, -2)}</strong> : part
  );

export default function RichText({ text }) {
  return (
    <div className="rich-text">
      {text.split('\n').map((line, i) => {
        if (!line.trim()) return <div key={i} className="rt-space" />;
        if (line.startsWith('• ')) return <div key={i} className="rt-bullet">{renderInline(line.slice(2))}</div>;
        return <p key={i}>{renderInline(line)}</p>;
      })}
    </div>
  );
}
