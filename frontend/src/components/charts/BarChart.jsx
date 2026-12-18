// Graphique en barres sans bibliothèque : chaque barre est une <div> dont la hauteur
// est proportionnelle à la valeur. La plus grande valeur est mise en évidence avec une étiquette.
import { useT } from '../../i18n';

export default function BarChart({ data, labelKey, valueKey, format = (v) => v, height = 170 }) {
  const t = useT();
  if (!data || data.length === 0) return <p className="muted">{t('Pas encore de données.')}</p>;
  const max = Math.max(...data.map((d) => d[valueKey]), 1);
  // En cas d'égalité, seule la première valeur maximale porte l'étiquette.
  const peakIndex = data.findIndex((d) => d[valueKey] === max);

  return (
    <div className="bar-chart" style={{ height }}>
      {data.map((d, index) => {
        const isPeak = index === peakIndex;
        return (
          <div className="bar-col" key={d[labelKey]} title={`${d[labelKey]} : ${format(d[valueKey])}`}>
            <div className="bar-area">
              {isPeak && <span className="bar-tip">{format(d[valueKey])}</span>}
              <div className={isPeak ? 'bar peak' : 'bar'} style={{ height: `${(d[valueKey] / max) * 100}%` }} />
            </div>
            <div className="bar-label">{d[labelKey]}</div>
          </div>
        );
      })}
    </div>
  );
}
