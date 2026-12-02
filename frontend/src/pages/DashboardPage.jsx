import useFetch from '../hooks/useFetch';
import Loader from '../components/Loader';
import Message from '../components/Message';
import StatCard from '../components/StatCard';
import BarChart from '../components/BarChart';
import { formatDT } from '../utils/format';

const LEVEL_TO_VARIANT = { danger: 'error', warning: 'warning', info: 'info' };
const shortDay = (iso) =>
  new Date(`${iso}T12:00:00`).toLocaleDateString('fr-FR', { weekday: 'short', day: 'numeric' });

// Tableau de bord du gérant : indicateurs, prévisions et alertes calculés par l'API.
export default function DashboardPage() {
  const { data, loading, error, refetch } = useFetch('/stats/dashboard');

  if (loading) return <Loader />;
  if (error) return <Message variant="error">{error}</Message>;

  const { today, forecast, last7Days, topProducts, salesByHour, rating, alerts } = data;

  return (
    <div>
      <div className="page-header">
        <h1>Tableau de bord</h1>
        <button className="btn btn-light" onClick={refetch}>Actualiser</button>
      </div>

      <div className="stats-grid">
        <StatCard
          label="Chiffre d'affaires du jour"
          value={formatDT(today.revenue)}
          hint={forecast.today !== null ? `Prévu : ${formatDT(forecast.today)}` : null}
        />
        <StatCard label="Commandes payées" value={today.orders} hint={`${today.cancelled} annulation(s)`} />
        <StatCard label="Panier moyen" value={formatDT(today.averageTicket)} />
        <StatCard
          label="Prévision demain"
          value={forecast.tomorrow !== null ? formatDT(forecast.tomorrow) : '—'}
          hint="Moyenne des 4 mêmes jours précédents"
        />
        <StatCard
          label="Note clients (30 j)"
          value={rating.average !== null ? `${rating.average} / 5` : '—'}
          hint={`${rating.count} avis`}
        />
      </div>

      <section className="card">
        <h2>Alertes intelligentes</h2>
        {alerts.length === 0 ? (
          <p className="muted">Aucune anomalie détectée.</p>
        ) : (
          alerts.map((a, index) => (
            <Message key={index} variant={LEVEL_TO_VARIANT[a.level]}>
              {a.message}
            </Message>
          ))
        )}
      </section>

      <div className="two-cols">
        <section className="card">
          <h2>Chiffre d'affaires, 7 derniers jours</h2>
          <BarChart
            data={last7Days.map((d) => ({ ...d, day: shortDay(d.date) }))}
            labelKey="day"
            valueKey="revenue"
            format={(v) => Math.round(v)}
          />
        </section>
        <section className="card">
          <h2>Heures de pointe (commandes, 30 jours)</h2>
          <BarChart data={salesByHour.map((h) => ({ ...h, label: `${h.hour}h` }))} labelKey="label" valueKey="orders" />
        </section>
      </div>

      <section className="card">
        <h2>Top 5 des produits (30 jours)</h2>
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Produit</th>
                <th>Catégorie</th>
                <th>Quantité</th>
                <th>Chiffre d'affaires</th>
                <th>Marge</th>
              </tr>
            </thead>
            <tbody>
              {topProducts.map((p) => (
                <tr key={p._id}>
                  <td>{p.name}</td>
                  <td>{p.category}</td>
                  <td>{p.quantity}</td>
                  <td>{formatDT(p.revenue)}</td>
                  <td className={p.margin < 0 ? 'negative' : ''}>{formatDT(p.margin)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
