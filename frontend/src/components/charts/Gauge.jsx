import { useId } from 'react';

// Jauge en demi-cercle : la partie pleine représente value / max, le reste est hachuré.
export default function Gauge({ value, max, children }) {
  const id = useId();
  const ratio = value ? Math.min(value / max, 1) : 0;
  const r = 80;
  const cx = 100;
  const cy = 95;
  const arc = `M${cx - r},${cy} A${r},${r} 0 0 1 ${cx + r},${cy}`;
  // Position du point au bout de la partie pleine (angle de 180° à 0°).
  const angle = Math.PI * (1 - ratio);
  const dotX = cx + r * Math.cos(angle);
  const dotY = cy - r * Math.sin(angle);

  return (
    <div className="gauge">
      <svg viewBox="0 0 200 110" role="img" aria-label={`${value ?? 0} sur ${max}`}>
        <defs>
          <pattern id={`hatch-${id}`} width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
            <line x1="0" y1="0" x2="0" y2="6" className="stripe" />
          </pattern>
        </defs>
        <path d={arc} stroke={`url(#hatch-${id})`} strokeWidth="22" fill="none" />
        {/* pathLength=100 : la longueur du trait est exprimée en pourcentage */}
        <path
          d={arc}
          pathLength="100"
          strokeDasharray={`${ratio * 100} 100`}
          className="gauge-fill"
          strokeWidth="22"
          strokeLinecap="round"
          fill="none"
        />
        {ratio > 0 && <circle cx={dotX} cy={dotY} r="5" className="gauge-dot" />}
      </svg>
      <div className="gauge-center">{children}</div>
    </div>
  );
}
