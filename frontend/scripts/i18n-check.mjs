// Liste les textes passés à t('...') qui n'ont pas encore de traduction en derja.
import fs from 'node:fs';
import path from 'node:path';
import ar from '../src/i18n/ar.js';
import { FIELDS } from '../src/features/import/tillParser.js';
import { CATEGORIES, POSITIONS, STATUS_LABELS } from '../src/utils/format.js';

const files = [];
const walk = (dir) =>
  fs.readdirSync(dir, { withFileTypes: true }).forEach((e) => {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) walk(p);
    else if (/\.(jsx?|mjs)$/.test(e.name) && !e.name.endsWith('.test.js') && !p.includes('/i18n/')) files.push(p);
  });
walk(new URL('../src', import.meta.url).pathname);

const missing = new Map();
const re = /\bt\(\s*(['"`])((?:\\.|(?!\1).)*)\1/g;
for (const f of files) {
  const src = fs.readFileSync(f, 'utf8');
  for (const m of src.matchAll(re)) {
    const key = m[2].replace(/\\'/g, "'").replace(/\\"/g, '"');
    if (m[1] === '`' && key.includes('${')) continue;
    if (!(key in ar)) missing.set(key, path.relative(process.cwd(), f));
  }
}
// Textes passés à t() par variable (catégories, statuts, champs de l'import...).
const dynamic = [...FIELDS.map((f) => f.label), ...CATEGORIES, ...POSITIONS, ...Object.values(STATUS_LABELS), 'Tous'];
for (const key of dynamic) if (!(key in ar)) missing.set(key, '(valeur dynamique)');

for (const [k, f] of missing) console.log(`${f}: ${k}`);
console.log(`${missing.size} texte(s) sans traduction`);
process.exitCode = missing.size ? 1 : 0;
