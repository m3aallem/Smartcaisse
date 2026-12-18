import { useT } from '../../i18n';
import { weekday } from '../../utils/format';

// Prévision des 7 prochains jours : une barre par jour (prévision affichée),
// et un trait horizontal pour la règle simple, afin de voir l'écart entre les deux.
// data : [{ date, value, rule }]
export default function ForecastBars({ data, format = (v) => v, showRule = true, height = 170 }) {
  const t = useT();
  if (!data || data.length === 0) return <p className="muted">{t('Pas encore de prévision.')}</p>;
  const max = Math.max(...data.flatMap((d) => [d.value || 0, d.rule || 0]), 1);
  const label = (iso, index) => (index === 0 ? t('Auj.') : weekday(iso, true));

  return (
    <div className="forecast-bars" style={{ height }}>
      {data.map((d, index) => (
        <div className="fc-col" key={d.date} title={`${d.date} : ${format(d.value)}${showRule ? ` (${t('règle')} : ${format(d.rule)})` : ''}`}>
          <span className="fc-value">{Math.round(d.value || 0)}</span>
          <div className="fc-area">
            <div className={index === 0 ? 'fc-bar today' : 'fc-bar'} style={{ height: `${((d.value || 0) / max) * 100}%` }} />
            {showRule && d.rule !== null && (
              <span className="fc-rule" style={{ bottom: `${(d.rule / max) * 100}%` }} />
            )}
          </div>
          <span className="fc-label">{label(d.date, index)}</span>
        </div>
      ))}
    </div>
  );
}
