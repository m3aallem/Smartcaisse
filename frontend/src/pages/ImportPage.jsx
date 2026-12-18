import { useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { Upload, FileSpreadsheet, CheckCircle2, Download, RotateCcw } from 'lucide-react';
import api, { getErrorMessage } from '../api/axios';
import useFetch from '../hooks/useFetch';
import Message from '../components/Message';
import Loader from '../components/Loader';
import { formatDT } from '../utils/format';
import { FIELDS, prepareTable, buildOrders, distinctValues, TEMPLATE_CSV } from '../features/import/tillParser';
import readTillFile from '../features/import/readFile';
import { useT } from '../i18n';

// Assistant d'import : le gérant dépose l'export de sa caisse (Excel ou CSV), SmartCaisse
// reconnaît les colonnes, montre un aperçu, puis envoie l'historique par paquets.

const BATCH_SIZE = 1000;

const tunisDate = (iso, withTime = false) =>
  iso
    ? new Date(iso).toLocaleString('fr-FR', {
        timeZone: 'Africa/Tunis',
        dateStyle: 'short',
        ...(withTime ? { timeStyle: 'short' } : {}),
      })
    : '—';

const downloadTemplate = () => {
  const blob = new Blob(['\uFEFF' + TEMPLATE_CSV], { type: 'text/csv;charset=utf-8' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = 'modele_import_smartcaisse.csv';
  a.click();
  URL.revokeObjectURL(a.href);
};

export default function ImportPage() {
  const [step, setStep] = useState('choose'); // choose | reading | preview | importing | done
  const [fileName, setFileName] = useState('');
  const [table, setTable] = useState(null); // { headers, rows, mapping, confidence }
  const [mapping, setMapping] = useState(null);
  const [store, setStore] = useState('');
  const [shift, setShift] = useState(false);
  const [loadedAt, setLoadedAt] = useState(0); // moment de la lecture du fichier
  const [progress, setProgress] = useState({ sent: 0, total: 0, inserted: 0, skipped: 0, products: 0, servers: 0 });
  const [error, setError] = useState(null);
  const [dragging, setDragging] = useState(false);
  const inputRef = useRef(null);
  const cancelRef = useRef(false);
  const t = useT();
  const { data: batches, loading: batchesLoading, refetch } = useFetch('/import/batches');

  // Recalculé à chaque changement de colonne : le gérant voit tout de suite l'effet.
  const result = useMemo(() => {
    if (!table || !mapping || mapping.date === null || mapping.product === null) return null;
    if (mapping.unitPrice === null && mapping.lineTotal === null) return null;
    return buildOrders(table.rows, mapping, { store: store || undefined, shiftToRecent: shift });
  }, [table, mapping, store, shift]);

  const stores = useMemo(() => (table && mapping ? distinctValues(table.rows, mapping.store) : []), [table, mapping]);

  const handleFile = async (file) => {
    if (!file) return;
    setError(null);
    if (!/\.(csv|txt|tsv|xlsx|xlsm|xls|ods)$/i.test(file.name)) {
      setError(t('Format non reconnu : choisissez un fichier Excel (.xlsx, .xls) ou CSV.'));
      return;
    }
    setFileName(file.name);
    setStep('reading');
    try {
      const raw = await readTillFile(file);
      if (raw.length < 2) throw new Error(t('Le fichier est vide ou ne contient qu’une ligne.'));
      const prepared = prepareTable(raw);
      setTable(prepared);
      setMapping(prepared.mapping);
      setStore('');
      setShift(false);
      setLoadedAt(Date.now());
      setStep('preview');
    } catch (err) {
      setError(t('Lecture impossible : {msg}', { msg: err.message }));
      setStep('choose');
    }
  };

  const setField = (key, value) => setMapping((m) => ({ ...m, [key]: value === '' ? null : Number(value) }));

  const startImport = async () => {
    const orders = result.orders;
    const batch = `imp_${new Date().toISOString().replace(/[-:.TZ]/g, '').slice(0, 14)}_${Math.random().toString(36).slice(2, 6)}`;
    cancelRef.current = false;
    setStep('importing');
    setError(null);
    const totals = { sent: 0, total: orders.length, inserted: 0, skipped: 0, products: 0, servers: 0 };
    setProgress({ ...totals });
    for (let i = 0; i < orders.length; i += BATCH_SIZE) {
      if (cancelRef.current) break;
      const chunk = orders.slice(i, i + BATCH_SIZE);
      let attempt = 0;
      for (;;) {
        try {
          const { data } = await api.post('/import/orders', { batch, orders: chunk }, { timeout: 120000 });
          totals.inserted += data.inserted;
          totals.skipped += data.skipped;
          totals.products += data.productsCreated;
          totals.servers += data.serversCreated;
          break;
        } catch (err) {
          // Réseau instable ou serveur en train de se réveiller : on réessaie (les doublons sont ignorés).
          attempt++;
          if (attempt >= 4 || err.response?.status === 400 || err.response?.status === 403) {
            setError(
              t('Import interrompu : {msg}. Relancez-le : les tickets déjà importés seront ignorés.', {
                msg: getErrorMessage(err),
              })
            );
            setProgress({ ...totals });
            setStep('preview');
            refetch();
            return;
          }
          await new Promise((r) => setTimeout(r, 2000 * attempt));
        }
      }
      totals.sent = Math.min(orders.length, i + BATCH_SIZE);
      setProgress({ ...totals });
    }
    setStep('done');
    refetch();
  };

  const undo = async (b) => {
    if (!window.confirm(t('Supprimer les {n} commandes de cet import ?', { n: b.orders }))) return;
    try {
      await api.delete(`/import/batches/${b.batch}`);
      refetch();
    } catch (err) {
      setError(getErrorMessage(err));
    }
  };

  const reset = () => {
    setStep('choose');
    setTable(null);
    setMapping(null);
    setFileName('');
    setError(null);
  };

  const stats = result?.stats;
  const missingRequired = mapping && (mapping.date === null || mapping.product === null);
  const missingPrice = mapping && mapping.unitPrice === null && mapping.lineTotal === null;
  const pct = progress.total ? Math.round((progress.sent / progress.total) * 100) : 0;

  return (
    <div className="import-page">
      <div className="page-header">
        <div>
          <h1>{t('Importer les ventes de la caisse')}</h1>
          <p className="muted">
            {t(
              'Exportez l’historique des ventes depuis votre caisse (Excel ou CSV), déposez-le ici : SmartCaisse reconnaît les colonnes et importe tout en quelques minutes.'
            )}
          </p>
        </div>
      </div>

      <Message variant="error" onClose={() => setError(null)}>
        {error}
      </Message>

      {step === 'choose' && (
        <div className="card">
          <div
            className={dragging ? 'dropzone dragging' : 'dropzone'}
            onDragOver={(e) => {
              e.preventDefault();
              setDragging(true);
            }}
            onDragLeave={() => setDragging(false)}
            onDrop={(e) => {
              e.preventDefault();
              setDragging(false);
              handleFile(e.dataTransfer.files[0]);
            }}
            onClick={() => inputRef.current?.click()}
            role="button"
            tabIndex={0}
            onKeyDown={(e) => e.key === 'Enter' && inputRef.current?.click()}
          >
            <Upload size={32} />
            <strong>{t('Déposez le fichier de la caisse ici')}</strong>
            <span className="muted">{t('ou cliquez pour le choisir — Excel (.xlsx, .xls) ou CSV')}</span>
            <input
              ref={inputRef}
              type="file"
              accept=".csv,.txt,.tsv,.xlsx,.xlsm,.xls,.ods"
              hidden
              onChange={(e) => handleFile(e.target.files[0])}
            />
          </div>
          <div className="import-help">
            <div>
              <h3>{t('Ce qu’il faut dans le fichier')}</h3>
              <p className="muted small">
                {t(
                  'Une ligne par article vendu avec au moins la date, le produit et le prix (ou le montant). Le n° de ticket, l’heure, la quantité, le serveur et le statut (annulé) améliorent l’analyse. Idéalement 12 mois d’historique.'
                )}
              </p>
            </div>
            <div>
              <h3>{t('Où le trouver')}</h3>
              <p className="muted small">
                {t(
                  'Dans la caisse : Rapports → Ventes détaillées (ou Journal des ventes) → Exporter Excel. Si la caisse n’exporte rien, remplissez notre modèle.'
                )}
              </p>
              <button className="btn btn-light btn-small" onClick={downloadTemplate}>
                <Download size={14} /> {t('Télécharger le modèle')}
              </button>
            </div>
          </div>
        </div>
      )}

      {step === 'reading' && (
        <div className="card center">
          <Loader text={t('Chargement...')} />
          <p className="muted">{t('Lecture de {name}…', { name: fileName })}</p>
        </div>
      )}

      {(step === 'preview' || step === 'importing') && table && (
        <>
          <div className="card">
            <div className="title-with-icon">
              <FileSpreadsheet size={20} />
              <h2>{fileName}</h2>
              <span className="muted small">
                {t('{n} lignes', { n: table.rows.length.toLocaleString('fr-FR') })}
                {table.headerRow > 0 && ` · ${t('en-tête trouvé ligne {n}', { n: table.headerRow + 1 })}`}
              </span>
            </div>
            <h3>{t('1. Colonnes reconnues')}</h3>
            <p className="muted small">{t('Vérifiez chaque correspondance ; corrigez-la si besoin.')}</p>
            <div className="mapping-grid">
              {FIELDS.map((f) => (
                <label key={f.key} className="mapping-row">
                  <span>
                    {t(f.label)}
                    {f.required && ' *'}
                    {mapping[f.key] !== null && table.confidence[f.key] > 0 && mapping[f.key] === table.mapping[f.key] && (
                      <CheckCircle2 size={14} className="ok-icon" aria-label={t('reconnue automatiquement')} />
                    )}
                  </span>
                  <select
                    value={mapping[f.key] ?? ''}
                    onChange={(e) => setField(f.key, e.target.value)}
                    disabled={step === 'importing'}
                  >
                    <option value="">{t('— aucune —')}</option>
                    {table.headers.map((h, i) => (
                      <option key={i} value={i}>
                        {h}
                        {table.rows[0]?.[i] !== undefined && table.rows[0]?.[i] !== null
                          ? `  (${t('ex.')} ${String(table.rows[0][i] instanceof Date ? table.rows[0][i].toLocaleString('fr-FR') : table.rows[0][i]).slice(0, 24)})`
                          : ''}
                      </option>
                    ))}
                  </select>
                </label>
              ))}
            </div>
            {stores.length > 1 && (
              <label className="mapping-row store-pick">
                <span>{t('Point de vente à importer')}</span>
                <select value={store} onChange={(e) => setStore(e.target.value)} disabled={step === 'importing'}>
                  <option value="">{t('Tous ({n})', { n: stores.length })}</option>
                  {stores.map((s) => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  ))}
                </select>
              </label>
            )}
            {missingRequired && <Message variant="warning">{t('Choisissez au moins la colonne Date et la colonne Produit.')}</Message>}
            {!missingRequired && missingPrice && (
              <Message variant="warning">{t('Choisissez la colonne du prix unitaire ou du montant de la ligne.')}</Message>
            )}
          </div>

          {stats && (
            <div className="card">
              <h3>{t('2. Aperçu')}</h3>
              <div className="facts import-facts">
                <div className="fact">
                  <span className="fact-label">{t('Tickets')}</span>
                  <strong>{stats.orders.toLocaleString('fr-FR')}</strong>
                </div>
                <div className="fact">
                  <span className="fact-label">{t('Période')}</span>
                  <strong>
                    {tunisDate(stats.from)} → {tunisDate(stats.to)}
                  </strong>
                  <span className="muted small">{t('{n} jours de ventes', { n: stats.days })}</span>
                </div>
                <div className="fact">
                  <span className="fact-label">{t('Chiffre d’affaires')}</span>
                  <strong>{formatDT(stats.revenue)}</strong>
                </div>
                <div className="fact">
                  <span className="fact-label">{t('Produits')}</span>
                  <strong>{stats.products.length}</strong>
                </div>
                <div className="fact">
                  <span className="fact-label">{t('Serveurs')}</span>
                  <strong>{stats.servers.length || '—'}</strong>
                </div>
                <div className="fact">
                  <span className="fact-label">{t('Annulés')}</span>
                  <strong>{stats.cancelled}</strong>
                </div>
              </div>

              {(shift || (stats.to && loadedAt - Date.parse(stats.to) > 30 * 86400000)) && (
                <label className="checkbox shift-option">
                  <input
                    type="checkbox"
                    checked={shift}
                    onChange={(e) => setShift(e.target.checked)}
                    disabled={step === 'importing'}
                  />
                  <span>
                    <b>{t('Historique ancien.')}</b>{' '}
                    {t('Pour un test ou une démonstration, décaler les dates afin que l’historique se termine hier')}
                    {shift && stats.shiftedDays > 0 && ` (${t('décalage de {n} jours', { n: stats.shiftedDays })})`}.{' '}
                    {t('Les fêtes ne tombent plus aux bonnes dates. À ne pas utiliser pour un vrai client.')}
                  </span>
                </label>
              )}
              {stats.days < 84 && (
                <Message variant="info">
                  {t(
                    'Moins de 12 semaines d’historique : les prévisions utiliseront la règle simple jusqu’à ce qu’il y en ait davantage. Importez une période plus longue si la caisse le permet.'
                  )}
                </Message>
              )}
              {stats.skipped > 0 && (
                <Message variant="warning">
                  {t('{n} ligne(s) ignorée(s) :', { n: stats.skipped.toLocaleString('fr-FR') })}{' '}
                  {Object.entries(result.issues.counts)
                    .map(([reason, n]) => `${t(reason)} (${n})`)
                    .join(', ')}
                  .{' '}
                  {t('Exemples : lignes {rows} du fichier.', {
                    rows: result.issues.examples.map((e) => e.row + table.headerRow + 1).join(', '),
                  })}
                </Message>
              )}

              <h4>{t('Premiers tickets')}</h4>
              <div className="table-wrap">
                <table>
                  <thead>
                    <tr>
                      <th>{t('Date')}</th>
                      <th>{t('Ticket')}</th>
                      <th>{t('Articles')}</th>
                      <th>{t('Serveur')}</th>
                      <th>{t('Total')}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {result.orders.slice(0, 5).map((o) => (
                      <tr key={o.key} className={o.status === 'annulee' ? 'muted' : undefined}>
                        <td>{tunisDate(o.at, true)}</td>
                        <td>{o.key.split('|').slice(1).join(' ')}</td>
                        <td>{o.lines.map((l) => `${l.quantity} × ${l.name}`).join(', ')}</td>
                        <td>{o.server || '—'}</td>
                        <td>
                          {formatDT(o.lines.reduce((s, l) => s + l.quantity * l.unitPrice, 0))}
                          {o.status === 'annulee' && ` (${t('annulé')})`}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <h4>{t('Produits les plus vendus (catégorie devinée, modifiable ensuite dans Produits)')}</h4>
              <div className="chips">
                {stats.products.slice(0, 12).map((p) => (
                  <span key={p.name} className="chip chip-outline">
                    {p.name} · {formatDT(p.price)} · {t(p.category)}
                  </span>
                ))}
              </div>

              <div className="form-actions">
                {step === 'preview' ? (
                  <>
                    <button className="btn btn-light" onClick={reset}>
                      {t('Changer de fichier')}
                    </button>
                    <button className="btn btn-accent" onClick={startImport} disabled={!result.orders.length}>
                      {t('Importer {n} tickets', { n: stats.orders.toLocaleString('fr-FR') })}
                    </button>
                  </>
                ) : (
                  <div className="import-progress">
                    <div className="progress-text">
                      <span>
                        {t('Import en cours… {sent} / {total}', {
                          sent: progress.sent.toLocaleString('fr-FR'),
                          total: progress.total.toLocaleString('fr-FR'),
                        })}
                      </span>
                      <span>{pct} %</span>
                    </div>
                    <div className="bar-track">
                      <div className="bar-fill" style={{ width: `${pct}%` }} />
                    </div>
                    <button className="btn btn-light btn-small" onClick={() => (cancelRef.current = true)}>
                      {t('Arrêter')}
                    </button>
                  </div>
                )}
              </div>
            </div>
          )}
        </>
      )}

      {step === 'done' && (
        <div className="card">
          <div className="title-with-icon">
            <CheckCircle2 size={22} className="ok-icon" />
            <h2>{t('Import terminé')}</h2>
          </div>
          <ul className="import-result">
            <li>
              <b>{progress.inserted.toLocaleString('fr-FR')}</b> {t('tickets importés')}
            </li>
            {progress.skipped > 0 && (
              <li>
                <b>{progress.skipped.toLocaleString('fr-FR')}</b> {t('déjà présents, ignorés')}
              </li>
            )}
            <li>
              <b>{progress.products}</b> {t('nouveaux produits ajoutés au menu — pensez à renseigner leur coût dans')}{' '}
              <Link to="/produits">{t('Produits')}</Link> {t('pour voir les marges')}
            </li>
            {progress.servers > 0 && (
              <li>
                <b>{progress.servers}</b> {t('serveurs ajoutés au')} <Link to="/personnel">{t('Personnel')}</Link>
              </li>
            )}
          </ul>
          <div className="form-actions">
            <button className="btn btn-light" onClick={reset}>
              {t('Importer un autre fichier')}
            </button>
            <Link className="btn btn-accent" to="/dashboard">
              {t('Voir le tableau de bord')}
            </Link>
          </div>
        </div>
      )}

      <div className="card">
        <h3>{t('Imports précédents')}</h3>
        {batchesLoading ? (
          <Loader text={t('Chargement...')} />
        ) : !batches?.length ? (
          <p className="muted small">{t('Aucun import pour l’instant.')}</p>
        ) : (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>{t('Import')}</th>
                  <th>{t('Période')}</th>
                  <th>{t('Tickets')}</th>
                  <th>{t('Chiffre d’affaires')}</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {batches.map((b) => (
                  <tr key={b.batch}>
                    <td>{b.batch.slice(4, 12).replace(/(\d{4})(\d{2})(\d{2})/, '$3/$2/$1')}</td>
                    <td>
                      {tunisDate(b.from)} → {tunisDate(b.to)}
                    </td>
                    <td>{b.orders.toLocaleString('fr-FR')}</td>
                    <td>{formatDT(b.revenue)}</td>
                    <td>
                      <button className="btn btn-small btn-danger" onClick={() => undo(b)}>
                        <RotateCcw size={14} /> {t('Annuler')}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
