// Petit graphique en barres, sans bibliothèque : chaque barre est une <div>
// dont la hauteur est proportionnelle à la valeur.
export default function BarChart({ data, labelKey, valueKey, format = (v) => v, height = 160 }) {
  if (!data || data.length === 0) return <p className="muted">Pas encore de données.</p>;
  const max = Math.max(...data.map((d) => d[valueKey]), 1);

  return (
    <div className="bar-chart" style={{ height }}>
      {data.map((d) => (
        <div className="bar-col" key={d[labelKey]} title={`${d[labelKey]} : ${format(d[valueKey])}`}>
          <div className="bar-value">{format(d[valueKey])}</div>
          <div className="bar" style={{ height: `${(d[valueKey] / max) * 100}%` }} />
          <div className="bar-label">{d[labelKey]}</div>
        </div>
      ))}
    </div>
  );
}
