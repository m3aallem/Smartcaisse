import { useDispatch } from 'react-redux';
import { setLang } from '../features/ui/uiSlice';
import { useT, LANGS } from '../i18n';

// Choix de la langue : français ou derja (lettres arabes, de droite à gauche).
export default function LangSwitch({ className = '' }) {
  const t = useT();
  const dispatch = useDispatch();
  return (
    <div className={`lang-switch ${className}`} role="group" aria-label={t('Langue')}>
      {LANGS.map((l) => (
        <button
          key={l.code}
          type="button"
          className={t.lang === l.code ? 'active' : ''}
          aria-pressed={t.lang === l.code}
          onClick={() => dispatch(setLang(l.code))}
          lang={l.code}
        >
          {l.label}
        </button>
      ))}
    </div>
  );
}
