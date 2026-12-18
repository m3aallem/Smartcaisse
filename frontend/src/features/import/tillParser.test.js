// Tests du lecteur d'exports de caisse : npm test
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  parseNumber, parseDate, parseTime, detectDateOrder, parseCsv, prepareTable, buildOrders, guessCategory, tunisToIso,
} from './tillParser.js';

test('montants tunisiens et européens', () => {
  assert.equal(parseNumber('3,500 DT'), 3.5);
  assert.equal(parseNumber('3.500'), 3.5);
  assert.equal(parseNumber('1 234,50 €'), 1234.5);
  assert.equal(parseNumber('1,234.50'), 1234.5);

  assert.equal(parseNumber('٢'), 2);
  assert.equal(parseNumber(''), null);
  assert.equal(parseNumber(7), 7);
});

test('dates : jour/mois par défaut, mois/jour détecté, ISO, Excel', () => {
  assert.equal(detectDateOrder(['01/02/2026', '25/12/2026']), 'DMY');
  assert.equal(detectDateOrder(['12/25/2026']), 'MDY');
  const d = parseDate('14/12/2026 20:15');
  assert.deepEqual([d.y, d.m, d.d, d.h, d.mi, d.hasTime], [2026, 12, 14, 20, 15, true]);
  assert.equal(parseDate('2026-12-14').d, 14);
  assert.equal(parseDate(46005).y, 2025); // nombre de jours Excel
  assert.equal(parseDate('31/02/2026'), null);
  assert.deepEqual(parseTime('8h05'), { h: 8, mi: 5 });
  assert.deepEqual(parseTime('8:05 PM'), { h: 20, mi: 5 });
  assert.deepEqual(parseTime(0.5), { h: 12, mi: 0 });
});

test('heure de Tunis convertie en UTC', () => {
  assert.equal(tunisToIso({ y: 2026, m: 12, d: 14, h: 0, mi: 30 }), '2026-12-13T23:30:00.000Z');
});

test('export tunisien : titre, séparateur ;, colonnes en français, tickets et annulation', () => {
  const csv = [
    'Rapport des ventes - Café Sousse',
    '',
    'N° Ticket;Date;Heure;Désignation;Qté;P.U;Montant;Caissier;Etat',
    '1001;14/12/2026;08:05;Café express;2;1,500;3,000;Sarra;Validé',
    '1001;14/12/2026;08:05;Croissant;1;1,200;1,200;Sarra;Validé',
    '1002;14/12/2026;08:12;Citronnade;2;3,500;7,000;Sami;Annulé',
    '1003;14/12/2026;08:20;Retour café;-1;1,500;-1,500;Sami;Validé',
  ].join('\n');
  const { headers, rows, mapping } = prepareTable(parseCsv(csv));
  assert.equal(headers[mapping.ticket], 'N° Ticket');
  assert.equal(headers[mapping.product], 'Désignation');
  assert.equal(headers[mapping.quantity], 'Qté');
  assert.equal(headers[mapping.unitPrice], 'P.U');
  assert.equal(headers[mapping.server], 'Caissier');
  assert.equal(headers[mapping.status], 'Etat');
  const { orders, stats, issues } = buildOrders(rows, mapping);
  assert.equal(orders.length, 2);
  assert.equal(orders[0].lines.length, 2);
  assert.equal(orders[0].at, '2026-12-14T07:05:00.000Z');
  assert.equal(orders[1].status, 'annulee');
  assert.equal(stats.revenue, 4.2);
  assert.deepEqual(stats.servers, ['Sarra', 'Sami']);
  assert.equal(issues.counts['Quantité nulle ou retour'], 1);
});

test('colonnes en arabe, sans ticket : regroupement par minute', () => {
  const csv = 'التاريخ,الوقت,المنتج,الكمية,السعر\n2026-12-14,09:00,قهوة,1,1.5\n2026-12-14,09:00,ماء,1,0.8\n2026-12-14,09:30,قهوة,2,1.5';
  const { rows, mapping } = prepareTable(parseCsv(csv));
  assert.notEqual(mapping.product, null);
  assert.notEqual(mapping.unitPrice, null);
  const { orders } = buildOrders(rows, mapping);
  assert.equal(orders.length, 2);
  assert.equal(orders[0].lines[0].category, 'Boissons chaudes');
});

test('montant de ligne sans prix unitaire, guillemets', () => {
  const csv = 'Date,Article,Quantité,Montant\n"01/03/2026","Jus, orange",2,"7,000"';
  const { rows, mapping } = prepareTable(parseCsv(csv));
  const { orders } = buildOrders(rows, mapping);
  assert.equal(orders[0].lines[0].name, 'Jus, orange');
  assert.equal(orders[0].lines[0].unitPrice, 3.5);
});

test('catégories devinées', () => {
  assert.equal(guessCategory('Capucin'), 'Boissons chaudes');
  assert.equal(guessCategory('Citronnade'), 'Boissons froides');
  assert.equal(guessCategory('Lablabi'), 'Plats');
  assert.equal(guessCategory('Crêpe chocolat'), 'Desserts');
  assert.equal(guessCategory('Mlawi thon'), 'Snacks');
});

test('décalage d’un historique ancien pour finir hier', () => {
  const csv = 'Date;Heure;Produit;Prix\n05/01/2021;09:00;Café;1,5\n12/01/2021;09:00;Café;1,5';
  const { rows, mapping } = prepareTable(parseCsv(csv));
  const { orders, stats } = buildOrders(rows, mapping, { shiftToRecent: true, now: '2026-12-18T10:00:00Z' });
  assert.equal(orders.at(-1).at, '2026-12-17T08:00:00.000Z');
  assert.equal(orders[0].at, '2026-12-10T08:00:00.000Z');
  assert.ok(orders[0].key.startsWith('2021-01-05')); // clé d'origine : pas de doublon si réimporté
  assert.ok(stats.shiftedDays > 2000);
});
