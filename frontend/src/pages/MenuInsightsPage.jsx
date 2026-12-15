import { Star, Wrench, HelpCircle, Archive, ShoppingBasket, RefreshCw } from 'lucide-react';
import useFetch from '../hooks/useFetch';
import Loader from '../components/Loader';
import Message from '../components/Message';
import { formatDT } from '../utils/format';

// Les 4 classes de la méthode Kasavana et Smith, dans l'ordre d'affichage de la matrice :
// en haut les produits populaires, à gauche les produits rentables.
const QUADRANTS = [
  { code: 'star', title: 'Stars', subtitle: 'Populaires et rentables', icon: Star, tone: 'quad-star' },
  { code: 'workhorse', title: 'Chevaux de labour', subtitle: 'Populaires, peu rentables', icon: Wrench, tone: 'quad-workhorse' },
  { code: 'puzzle', title: 'Énigmes', subtitle: 'Rentables, peu commandés', icon: HelpCircle, tone: 'quad-puzzle' },
  { code: 'dead_weight', title: 'Poids morts', subtitle: 'Ni populaires ni rentables', icon: Archive, tone: 'quad-dead' },
];

export default function MenuInsightsPage() {
  const { data, loading, error, refetch } = useFetch('/stats/menu');

  if (loading && !data) return <Loader text="Analyse du menu en cours..." />;
  if (error) return <Message variant="error">{error}</Message>;

  return (
    <div>
      <div className="page-header">
        <div>
          <h1>Analyse du menu</h1>
          <p className="muted">
            {data.available
              ? `${data.orders_analyzed} commandes payées analysées sur les ${data.periodDays} derniers jours`
              : `Période : ${data.periodDays} derniers jours`}
          </p>
        </div>
        <button className="btn btn-light" onClick={refetch} disabled={loading}>
          <RefreshCw size={16} className={loading ? 'spin' : ''} /> Actualiser
        </button>
      </div>

      {!data.available ? (
        <Message variant="warning">{data.message}</Message>
      ) : (
        <>
          <p className="muted intro">
            Chaque produit est comparé aux autres produits de sa catégorie : popularité (part des ventes) et marge
            unitaire (prix moins coût de revient). Méthode Kasavana et Smith.
          </p>

          {/* Matrice 2 × 2 : une carte par classe */}
          <div className="menu-matrix">
            {QUADRANTS.map(({ code, title, subtitle, icon: Icon, tone }) => {
              const items = data.menu.filter((m) => m.class === code);
              return (
                <section key={code} className={`tile quad ${tone}`}>
                  <div className="tile-head">
                    <div className="title-with-icon">
                      <span className="icon-circle">
                        <Icon size={18} />
                      </span>
                      <div>
                        <h2>
                          {title} <span className="count-inline">{items.length}</span>
                        </h2>
                        <p className="tile-sub">{subtitle}</p>
                      </div>
                    </div>
                  </div>
                  {items.length > 0 && <p className="quad-action">{items[0].action}</p>}
                  {items.length === 0 ? (
                    <p className="tile-sub">Aucun produit dans cette classe.</p>
                  ) : (
                    <ul className="quad-list">
                      {items.map((m) => (
                        <li key={m.product_id}>
                          <div className="grow">
                            <strong>{m.name}</strong>
                            <div className="tile-sub">
                              {m.category} · {m.quantity} vendus ({m.sales_share_pct} %{' '}
                              {m.group === 'Menu entier' ? 'du menu' : 'de sa catégorie'})
                            </div>
                            {m.note && <div className="quad-note">{m.note}</div>}
                          </div>
                          <div className="quad-figures">
                            <span className={m.unit_margin <= 0 ? 'negative' : ''}>
                              marge {formatDT(m.unit_margin)}
                            </span>
                            <span className="tile-sub">total {formatDT(m.total_margin)}</span>
                          </div>
                        </li>
                      ))}
                    </ul>
                  )}
                </section>
              );
            })}
          </div>

          {/* Produits achetés ensemble */}
          <section className="tile baskets">
            <div className="tile-head">
              <div className="title-with-icon">
                <span className="icon-circle">
                  <ShoppingBasket size={18} />
                </span>
                <div>
                  <h2>Produits achetés ensemble</h2>
                  <p className="tile-sub">
                    Utilisés pour les suggestions à la caisse. Le « lift » indique combien de fois plus souvent que le
                    hasard les deux produits sont commandés ensemble.
                  </p>
                </div>
              </div>
            </div>
            {data.baskets.pairs.length === 0 ? (
              <p className="tile-sub">Aucune association nette détectée : les paniers ressemblent au hasard.</p>
            ) : (
              <ul className="pair-list">
                {data.baskets.pairs.map((p) => (
                  <li key={`${p.if_product_id}-${p.then_product_id}`}>
                    <div className="grow">
                      <strong>{p.if_name}</strong> <span className="muted">→ proposer</span>{' '}
                      <strong>{p.then_name}</strong>
                      <div className="tile-sub">
                        {Math.round(p.confidence_pct)} % des commandes avec « {p.if_name} » contiennent aussi «{' '}
                        {p.then_name} » · {p.orders_together} commandes
                      </div>
                    </div>
                    <div className="lift">
                      <span className="lift-value">× {p.lift.toFixed(1)}</span>
                      <span className="lift-bar">
                        <span style={{ width: `${Math.min(p.lift / 3, 1) * 100}%` }} />
                      </span>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </>
      )}
    </div>
  );
}
