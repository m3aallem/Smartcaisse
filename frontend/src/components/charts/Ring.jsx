// Anneau (donut) : chaque segment occupe une part proportionnelle à sa valeur.
// segments : [{ label, value, className }]
export default function Ring({ segments, children, size = 150 }) {
  const total = segments.reduce((sum, s) => sum + s.value, 0);
  // Position de départ de chaque segment (en % du cercle) = somme des segments précédents.
  const starts = segments.map((_, i) =>
    total ? (segments.slice(0, i).reduce((sum, s) => sum + s.value, 0) / total) * 100 : 0
  );

  return (
    <div className="ring" style={{ width: size, height: size }}>
      <svg viewBox="0 0 42 42" role="img" aria-label={segments.map((s) => `${s.label} : ${s.value}`).join(', ')}>
        <circle cx="21" cy="21" r="15.915" className="ring-track" fill="none" strokeWidth="5" />
        {total > 0 &&
          segments.map((s, i) => {
            const part = (s.value / total) * 100;
            return (
              <circle
                key={s.label}
                cx="21"
                cy="21"
                r="15.915" // rayon choisi pour que le périmètre vaille 100
                fill="none"
                strokeWidth="5"
                className={s.className}
                strokeDasharray={`${part} ${100 - part}`}
                strokeDashoffset={25 - starts[i]} // 25 : on commence en haut du cercle
              />
            );
          })}
      </svg>
      <div className="ring-center">{children}</div>
    </div>
  );
}
