import {
  RefreshCw,
  TrendingUp,
  TrendingDown,
  Sparkles,
  ArrowUpRight,
  Star,
  Clock,
  Receipt,
  Trophy,
  BrainCircuit,
} from 'lucide-react';
import { Link } from 'react-router-dom';
import useFetch from '../hooks/useFetch';
import Loader from '../components/Loader';
import Message from '../components/Message';
import BarChart from '../components/charts/BarChart';
import AreaChart from '../components/charts/AreaChart';
import Gauge from '../components/charts/Gauge';
import Ring from '../components/charts/Ring';
import ForecastBars from '../components/charts/ForecastBars';
import { formatDT, weekday } from '../utils/format';
import { useT } from '../i18n';
import { alertText, forecastText } from '../i18n/messages';

const ALERT_TITLES = {
  journee: 'Journée inhabituelle',
  rythme: 'Changement de rythme',
  fermeture: 'Fermeture',
  produit: 'Produit en chute',
  annulations: 'Annulations',
  avis: 'Avis clients',
  activite: 'Activité',
  marge: 'Marge',
  menu: 'Menu',
};
const SOURCE_LABELS = {
  ia: 'IA',
  'regle-validee': 'Règle vérifiée',
  'historique-court': 'Historique court',
  regle: 'Règle',
};
const round = (n) => Math.round(n).toLocaleString('fr-FR');

// Tableau de bord du gérant : indicateurs, prévisions et alertes calculés par l'API.
export default function DashboardPage() {
  const { data, loading, error, refetch } = useFetch('/stats/dashboard');
  const t = useT();

  if (loading && !data) return <Loader text={t('Chargement...')} />;
  if (error) return <Message variant="error">{error}</Message>;

  const { today, forecast, last7Days, topProducts, salesByHour, rating, alerts, generatedAt } = data;

  // Écart entre le chiffre d'affaires du jour et la prévision du jour.
  const gap = forecast.today ? ((today.revenue - forecast.today) / forecast.today) * 100 : null;
  const progress = forecast.today ? Math.min(today.revenue / forecast.today, 1) : 0;
  const tallest = Math.max(today.revenue, forecast.today || 0, 1);
  const weekTotal = last7Days.reduce((sum, d) => sum + d.revenue, 0);
  const paid = today.orders;
  const cancelled = today.cancelled;
  const cancelRate = paid + cancelled ? Math.round((cancelled / (paid + cancelled)) * 100) : 0;
  const peak = salesByHour.reduce((best, h) => (h.orders > (best?.orders ?? -1) ? h : best), null);
  const isAi = forecast.source === 'ia';
  // Caisse importée : aucune vente aujourd'hui car le dernier export date d'hier ou d'avant.
  const tunisDay = (d) => new Date(d).toLocaleDateString('fr-FR', { timeZone: 'Africa/Tunis' });
  const staleData = today.orders === 0 && Boolean(data.lastSaleAt) && tunisDay(data.lastSaleAt) !== tunisDay(generatedAt);
  const weekForecast = (forecast.next7 || []).reduce((sum, d) => sum + (d.value || 0), 0);
  const updatedAt = new Date(generatedAt).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });

  return (
    <div className="dashboard">
      <div className="page-header">
        <div>
          <h1>{t('Tableau de bord')}</h1>
          <p className="muted">{t('Mis à jour à {time}', { time: updatedAt })}</p>
        </div>
        <button className="btn btn-light" onClick={refetch} disabled={loading}>
          <RefreshCw size={16} className={loading ? 'spin' : ''} /> {t('Actualiser')}
        </button>
      </div>

      <div className="dash-grid">
        {/* 1. Ventes du jour : carte sombre avec comparaison prévu / encaissé */}
        <section className="tile tile-dark span-7">
          <div className="tile-head">
            <div>
              <h2>{t('Ventes du jour')}</h2>
              <p className="tile-sub">{t('Encaissé comparé à la prévision')}</p>
            </div>
            <span className="chip-outline">{t("Aujourd'hui")}</span>
          </div>
          <div className="hero-body">
            <div className="hero-figure">
              <span className="tile-sub">
                {t("Chiffre d'affaires")}
                {gap !== null && !staleData && (
                  <span className={gap >= 0 ? 'trend up' : 'trend down'}>
                    {gap >= 0 ? <TrendingUp size={13} /> : <TrendingDown size={13} />}
                    {gap >= 0 ? '+' : ''}
                    {Math.round(gap)} %
                  </span>
                )}
              </span>
              <strong className="big-number">{formatDT(today.revenue)}</strong>
              <span className="tile-sub">
                {staleData
                  ? t('Dernière vente enregistrée le {date}. Caisse importée ? Ajoutez son dernier export.', {
                      date: tunisDay(data.lastSaleAt),
                    })
                  : t('{n} commandes payées · panier moyen {avg}', {
                      n: today.orders,
                      avg: formatDT(today.averageTicket),
                    })}
              </span>
            </div>
            <div className="duo-bars">
              <div className="duo-col">
                <span className="duo-label">{t('Prévu')}</span>
                <div className="duo-track">
                  <div className="duo-fill" style={{ height: `${((forecast.today || 0) / tallest) * 100}%` }} />
                </div>
                <span className="duo-value">{round(forecast.today || 0)}</span>
              </div>
              <div className="duo-col">
                <span className="duo-label">{t('Encaissé')}</span>
                <div className="duo-track">
                  <div className="duo-fill" style={{ height: `${(today.revenue / tallest) * 100}%` }} />
                </div>
                <span className="duo-value">{round(today.revenue)}</span>
              </div>
            </div>
          </div>
        </section>

        {/* 2. Prévision : carte d'accent avec barre de progression */}
        <section className="tile tile-accent span-5">
          <div className="tile-head">
            <h2>{t('Prévision demain')}</h2>
            {/* Badge : la prévision vient-elle du modèle IA ou de la règle de secours ? */}
            <span className={isAi ? 'source-badge ai' : 'source-badge'} title={forecastText(forecast, t.lang)}>
              {t(SOURCE_LABELS[forecast.source] || 'Règle')}
            </span>
          </div>
          <strong className="big-number">{forecast.tomorrow !== null ? formatDT(forecast.tomorrow) : '—'}</strong>
          <p className="tile-sub">
            {isAi ? t('Modèle LightGBM : tendance, calendrier tunisien') : t('Moyenne des 4 mêmes jours de la semaine')}
          </p>
          {forecast.validation && (
            <p className="tile-sub">
              {t('Erreur sur 4 semaines : IA {ai} % · règle {rule} %', {
                ai: forecast.validation.wmape_model,
                rule: forecast.validation.wmape_rule,
              })}
            </p>
          )}
          <div className="progress-block">
            <div className="progress-text">
              <span>{t('Objectif du jour atteint')}</span>
              <strong>{Math.round(progress * 100)} %</strong>
            </div>
            <div className="progress">
              <div className="progress-fill" style={{ width: `${progress * 100}%` }} />
              <span className="progress-dot" style={{ left: `${progress * 100}%` }} />
            </div>
          </div>
        </section>

        {/* 3. Commandes du jour : anneau payées / annulées */}
        <section className="tile span-4">
          <div className="tile-head">
            <h2>{t('Commandes du jour')}</h2>
            <Receipt size={18} className="muted" />
          </div>
          <div className="ring-row">
            <Ring
              size={150}
              segments={[
                { label: t('Payées'), value: paid, className: 'seg-main' },
                { label: t('Annulées'), value: cancelled, className: 'seg-alt' },
              ]}
            >
              <strong>{paid + cancelled}</strong>
              <span className="muted small">{t('commandes')}</span>
            </Ring>
          </div>
          <ul className="legend">
            <li>
              <span className="dot seg-main-bg" /> {t('Payées')} <strong>{paid}</strong>
            </li>
            <li>
              <span className="dot seg-alt-bg" /> {t('Annulées')} <strong>{cancelled} ({cancelRate} %)</strong>
            </li>
          </ul>
        </section>

        {/* 4. Satisfaction : jauge sur 5 */}
        <section className="tile span-4">
          <div className="tile-head">
            <h2>{t('Satisfaction clients')}</h2>
            <Star size={18} className="muted" />
          </div>
          <div className="tile-inner tile-accent-soft">
            <Gauge value={rating.average} max={5}>
              <strong className="mid-number">{rating.average ?? '—'}</strong>
              <span className="small">{t('sur 5')}</span>
            </Gauge>
            <p className="tile-sub center">{t('{n} avis sur 30 jours', { n: rating.count })}</p>
          </div>
        </section>

        {/* 5. Heures de pointe */}
        <section className="tile span-4">
          <div className="tile-head">
            <h2>{t('Heures de pointe')}</h2>
            <Clock size={18} className="muted" />
          </div>
          <p className="tile-sub">
            {peak ? t('Pic à {h}h · commandes sur 30 jours', { h: peak.hour }) : t('Commandes sur 30 jours')}
          </p>
          <BarChart
            data={salesByHour.map((h) => ({ ...h, label: `${h.hour}` }))}
            labelKey="label"
            valueKey="orders"
            height={150}
          />
        </section>

        {/* 6. Alertes : frise verticale */}
        <section className="tile span-5">
          <div className="tile-head">
            <div className="title-with-icon">
              <span className="icon-circle">
                <Sparkles size={18} />
              </span>
              <h2>{t('Alertes intelligentes')}</h2>
            </div>
            <span className="count-chip">{alerts.length}</span>
          </div>
          {alerts.length === 0 ? (
            <p className="muted">{t('Aucune anomalie détectée.')}</p>
          ) : (
            <ol className="timeline">
              {alerts.map((a, index) => (
                <li key={index} className={`timeline-item level-${a.level}`}>
                  <span className="timeline-dot" />
                  <strong>
                    {t(ALERT_TITLES[a.type] || 'Alerte')}
                    {a.source === 'ia' && (
                      <span className="ai-chip" title={t('Détecté par le service IA avec un test statistique')}>
                        {t('IA')}
                      </span>
                    )}
                  </strong>
                  <p>{alertText(a, t.lang)}</p>
                </li>
              ))}
            </ol>
          )}
        </section>

        {/* 7. Chiffre d'affaires sur 7 jours : carte lavande avec courbe */}
        <section className="tile tile-alt span-7">
          <div className="tile-head">
            <div>
              <h2>{t("Chiffre d'affaires, 7 jours")}</h2>
              <strong className="big-number">{formatDT(weekTotal)}</strong>
            </div>
            <ArrowUpRight size={20} />
          </div>
          <AreaChart
            data={last7Days.map((d) => ({ label: weekday(d.date, true), value: d.revenue }))}
            format={formatDT}
            height={140}
          />
        </section>

        {/* 8. Prévision des 7 prochains jours : IA comparée à la règle */}
        <section className="tile span-12">
          <div className="tile-head">
            <div className="title-with-icon">
              <span className="icon-circle">
                <BrainCircuit size={18} />
              </span>
              <div>
                <h2>{t('Prévision des 7 prochains jours')}</h2>
                <p className="tile-sub">{forecastText(forecast, t.lang)}</p>
              </div>
            </div>
            <div className="fc-total">
              <span className="tile-sub">{t('Total prévu')}</span>
              <strong>{formatDT(weekForecast)}</strong>
            </div>
          </div>
          <ForecastBars data={forecast.next7} format={formatDT} showRule={isAi} />
          {isAi && (
            <p className="tile-sub fc-legend">
              <span className="fc-legend-bar" /> {t('Prévision IA')}
              <span className="fc-legend-rule" /> {t('Ancienne règle (moyenne des 4 mêmes jours)')}
            </p>
          )}
        </section>

        {/* 9. Meilleurs produits */}
        <section className="tile span-12">
          <div className="tile-head">
            <div className="title-with-icon">
              <span className="icon-circle">
                <Trophy size={18} />
              </span>
              <h2>{t('Top 5 des produits, 30 jours')}</h2>
            </div>
          </div>
          <ul className="rank-list">
            {topProducts.map((p, index) => (
              <li key={p._id}>
                <span className="rank">{index + 1}</span>
                <div className="grow">
                  <strong>{p.name}</strong>
                  <div className="muted small">
                    {t(p.category)} · {t('{n} vendus', { n: p.quantity })}
                  </div>
                </div>
                <div className="rank-figure">
                  <strong>{formatDT(p.revenue)}</strong>
                  {p.margin === null ? (
                    <Link to="/produits" className="muted small">
                      {t('coût à renseigner')}
                    </Link>
                  ) : (
                    <span className={p.margin < 0 ? 'margin-chip negative' : 'margin-chip'}>
                      {t('marge {v}', { v: formatDT(p.margin) })}
                    </span>
                  )}
                </div>
              </li>
            ))}
          </ul>
        </section>
      </div>
    </div>
  );
}
