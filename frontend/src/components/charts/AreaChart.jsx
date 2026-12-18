import { useId } from 'react';
import { useT } from '../../i18n';

// Courbe avec zone hachurée sous la ligne. Le dernier point est mis en évidence.
// Le SVG s'étire pour remplir la carte (preserveAspectRatio="none") ; le point final est
// donc une <span> positionnée en %, pour rester bien rond.
// data : [{ label, value }]
export default function AreaChart({ data, format = (v) => v, height = 130 }) {
  const id = useId(); // identifiant unique pour le motif SVG (plusieurs graphiques possibles)
  const t = useT();
  const width = 320;
  const pad = 10;
  if (!data || data.length < 2) return <p className="muted">{t('Pas encore de données.')}</p>;

  const max = Math.max(...data.map((d) => d.value), 1);
  const x = (i) => pad + (i * (width - 2 * pad)) / (data.length - 1);
  const y = (v) => height - pad - (v / max) * (height - 2 * pad);

  const line = data.map((d, i) => `${i === 0 ? 'M' : 'L'}${x(i)},${y(d.value)}`).join(' ');
  const area = `${line} L${x(data.length - 1)},${height} L${x(0)},${height} Z`;

  return (
    <div className="area-chart">
      <div className="area-plot">
      <svg
        viewBox={`0 0 ${width} ${height}`}
        preserveAspectRatio="none"
        role="img"
        aria-label={t("Évolution du chiffre d'affaires")}
      >
        <defs>
          <pattern id={`stripes-${id}`} width="6" height="6" patternUnits="userSpaceOnUse">
            <line x1="1" y1="0" x2="1" y2="6" className="stripe" />
          </pattern>
        </defs>
        <path d={area} fill={`url(#stripes-${id})`} />
        <path d={line} className="area-line" fill="none" vectorEffect="non-scaling-stroke" />
      </svg>
      {data.map((d, i) => (
        <span
          key={d.label}
          className={i === data.length - 1 ? 'area-point last' : 'area-point'}
          style={{ left: `${(x(i) / width) * 100}%`, top: `${(y(d.value) / height) * 100}%` }}
          title={`${d.label} : ${format(d.value)}`}
        />
      ))}
      </div>
      <div className="area-labels">
        {data.map((d) => (
          <span key={d.label}>{d.label}</span>
        ))}
      </div>
    </div>
  );
}
