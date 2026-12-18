// Lit le fichier de la caisse dans un "worker" : un gros Excel (150 000 lignes) prend
// plusieurs secondes, la page reste utilisable pendant ce temps.
import { parseCsv, decodeText } from './tillParser.js';

self.onmessage = async ({ data: { buffer, name } }) => {
  try {
    let table;
    if (/\.(csv|txt|tsv)$/i.test(name)) {
      table = parseCsv(decodeText(buffer));
    } else {
      const XLSX = await import('xlsx');
      const wb = XLSX.read(buffer, { cellDates: true, dense: true });
      // On prend la feuille la plus remplie (certains exports ont une page de garde).
      const sheets = wb.SheetNames.map((n) =>
        XLSX.utils.sheet_to_json(wb.Sheets[n], { header: 1, raw: true, defval: null, blankrows: false })
      );
      table = sheets.sort((a, b) => b.length - a.length)[0] || [];
    }
    self.postMessage({ table });
  } catch (err) {
    self.postMessage({ error: err.message || String(err) });
  }
};
