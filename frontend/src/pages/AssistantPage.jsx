import { useEffect, useRef, useState } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { Link } from 'react-router-dom';
import { Bot, Send, Trash2, ArrowRight } from 'lucide-react';
import { askAssistant, clearConversation } from '../features/assistant/assistantSlice';
import RichText from '../components/RichText';

const EXAMPLES = [
  'Combien j’ai vendu hier ?',
  'Prévision pour samedi',
  'Pourquoi mercredi était faible ?',
  'Que dois-je retirer du menu ?',
  'Qui annule le plus ?',
  '9addech bi3t el jem3a ?',
];

export default function AssistantPage() {
  const { messages, loading } = useSelector((state) => state.assistant);
  const [question, setQuestion] = useState('');
  const dispatch = useDispatch();
  const endRef = useRef(null); // repère en bas de la conversation, pour y faire défiler

  // À chaque nouveau message, on fait défiler la conversation jusqu'en bas.
  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [messages.length, loading]);

  const send = (text, intent) => {
    const clean = text.trim();
    if (!clean || loading) return;
    dispatch(askAssistant({ question: clean, intent }));
    if (!intent) setQuestion('');
  };

  const handleSubmit = (e) => {
    e.preventDefault();
    send(question);
  };

  return (
    <div className="assistant">
      <div className="page-header">
        <div className="title-with-icon">
          <span className="icon-circle">
            <Bot size={20} />
          </span>
          <div>
            <h1>Assistant</h1>
            <p className="muted">Posez vos questions en français, en derja ou en anglais. Réponses calculées sur vos vraies ventes.</p>
          </div>
        </div>
        {messages.length > 0 && (
          <button className="btn btn-light" onClick={() => dispatch(clearConversation())}>
            <Trash2 size={16} /> Effacer
          </button>
        )}
      </div>

      <div className="chat card">
        {messages.length === 0 && (
          <div className="chat-empty">
            <p>Bonjour ! Je peux vous renseigner sur vos ventes, vos prévisions, votre menu, votre équipe et vos clients.</p>
            <div className="chips">
              {EXAMPLES.map((e) => (
                <button key={e} className="chip" onClick={() => send(e)}>
                  {e}
                </button>
              ))}
            </div>
          </div>
        )}

        {messages.map((m) =>
          m.role === 'user' ? (
            <div key={m.id} className="bubble user">
              {m.text}
            </div>
          ) : (
            <div key={m.id} className={m.error ? 'bubble bot error' : 'bubble bot'}>
              <RichText text={m.answer} />

              {m.facts?.length > 0 && (
                <div className="facts">
                  {m.facts.map((f) => (
                    <span key={f.label} className="fact">
                      <span className="fact-label">{f.label}</span>
                      <strong>{f.value}</strong>
                    </span>
                  ))}
                </div>
              )}

              {m.links?.length > 0 && (
                <div className="chips">
                  {m.links.map((l) => (
                    <Link key={l.to} to={l.to} className="chip chip-link">
                      {l.label} <ArrowRight size={14} />
                    </Link>
                  ))}
                </div>
              )}

              {m.intent && (
                <div className="understood">
                  <span>
                    {m.corrected ? 'Corrigé : ' : 'J’ai compris : '}
                    <strong>{m.intentLabel}</strong>
                    {m.confidence !== null && m.confidence !== undefined && ` (${Math.round(m.confidence * 100)} %)`}
                  </span>
                  {/* Le modèle peut se tromper : le gérant corrige en un clic. */}
                  {m.alternatives?.map((a) => (
                    <button key={a.intent} className="chip chip-small" onClick={() => send(m.question, a.intent)}>
                      Plutôt : {a.label}
                    </button>
                  ))}
                </div>
              )}

              {m.followUps?.length > 0 && (
                <div className="chips">
                  {m.followUps.map((f) => (
                    <button key={f} className="chip" onClick={() => send(f)}>
                      {f}
                    </button>
                  ))}
                </div>
              )}
            </div>
          )
        )}

        {loading && <div className="bubble bot typing">L’assistant calcule la réponse…</div>}
        <div ref={endRef} />
      </div>

      <form className="chat-input" onSubmit={handleSubmit}>
        <input
          value={question}
          onChange={(e) => setQuestion(e.target.value)}
          placeholder="Ex : combien j’ai vendu hier ?"
          maxLength={500}
          aria-label="Votre question"
        />
        <button className="btn btn-accent" type="submit" disabled={!question.trim() || loading} aria-label="Envoyer">
          <Send size={18} />
        </button>
      </form>
    </div>
  );
}
