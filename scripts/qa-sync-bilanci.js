// scripts/qa-sync-bilanci.js — QA della sincronizzazione foglio → Supabase, senza rete e senza chiavi.
// Uso: node scripts/qa-sync-bilanci.js
'use strict';
const assert = require('assert');
const s = require('./sync-bilanci.js');

const HD = ['id_riga', 'club', 'esercizio', 'data_chiusura', 'voce', 'codice_voce', 'valore', 'unita', 'valuta', 'perimetro', 'principi_contabili', 'documento_origine', 'id_documento', 'url', 'pagina_documento', 'data_prima_lettura', 'lettore_1', 'valore_seconda_lettura', 'data_seconda_lettura', 'lettore_2', 'stato_verifica', 'motivo_non_disponibile', 'note_principi_contabili', 'note', 'valore_euro', 'definizione'];
function riga(over) {
  const base = { id_riga: 'HEL-2024-25-RIC_TOT', club: 'Hellas Verona', esercizio: '2024/25', data_chiusura: '30/06/2025', voce: 'Ricavi totali', codice_voce: 'RIC_TOT', valore: 101593404, unita: 'euro', valuta: 'EUR', perimetro: 'separato', principi_contabili: 'OIC', documento_origine: 'HellasVerona_2024-25_BilancioEsercizio_SEP.pdf', id_documento: 'VER-2024-25-BILANCIOESERCIZIO-SEP', url: 'https://example.org/b.pdf', pagina_documento: 7, data_prima_lettura: '22/11/2026 13:03', lettore_1: 'pdftotext', valore_seconda_lettura: 101593404, data_seconda_lettura: '22/11/2026 13:03', lettore_2: 'PyMuPDF', stato_verifica: 'verificato', motivo_non_disponibile: '', note_principi_contabili: '', note: '', valore_euro: 101593404, definizione: 'Totale' };
  const o = Object.assign(base, over || {});
  return HD.map((h) => (o[h] === undefined ? '' : o[h]));
}
const FH = ['id_documento', 'club', 'esercizio', 'data_chiusura', 'tipo_documento', 'perimetro', 'principi_contabili', 'societa_emittente', 'fonte', 'url', 'nome_file_drive', 'link_drive', 'stato_approvazione', 'note', 'nota_pubblica'];
const FONTI = [FH, ['VER-2024-25-BILANCIOESERCIZIO-SEP', 'Hellas Verona', '2024/25', '30/06/2025', 'BilancioEsercizio', 'separato', 'OIC', 'Hellas Verona FC', 'sito del club', 'https://example.org/b.pdf', 'f.pdf', 'https://drive.example/f', 'pubblicato', '']];

let n = 0;
const ok = (name, fn) => { try { fn(); n++; console.log('ok   ' + name); } catch (e) { console.error('FAIL ' + name + ': ' + e.message); process.exitCode = 1; } };

ok('righe valide: numeri, date e ora italiana', () => {
  const p = s.buildPlan([HD, riga()], FONTI);
  assert.deepStrictEqual(p.errors, []);
  assert.strictEqual(p.voci[0].valore, 101593404);
  assert.strictEqual(p.voci[0].data_chiusura, '2025-06-30');
  assert.strictEqual(p.voci[0].data_prima_lettura, '2026-11-22 13:03:00 Europe/Rome');
  assert.strictEqual(p.voci[0].pagina_documento, '7');
  assert.strictEqual(p.voci[0].motivo_non_disponibile, null);
  assert.strictEqual(p.documenti[0].data_chiusura, '2025-06-30');
});

ok('numeri negativi e decimali', () => {
  assert.strictEqual(s.parseNum(-34252).value, -34252);
  assert.strictEqual(s.parseNum('-33,11').value, -33.11);
  assert.strictEqual(s.parseNum('12.5').value, 12.5);
  assert.strictEqual(s.parseNum('').value, null);
  assert.ok(s.parseNum('1.234,56').error, 'formato con migliaia: ambiguo, va rifiutato');
});

ok('colonne mancanti: errore chiaro', () => {
  assert.throws(() => s.buildPlan([HD.filter((h) => h !== 'stato_verifica'), riga()], FONTI), /colonne mancanti: stato_verifica/);
});

ok('stato non valido, id mancante e duplicati bloccano la copia', () => {
  const p = s.buildPlan([HD, riga({ stato_verifica: 'forse' }), riga({ id_riga: '' }), riga({ id_riga: 'A' }), riga({ id_riga: 'A' })], FONTI);
  assert.ok(p.errors.some((e) => e.includes('stato_verifica non valido')));
  assert.ok(p.errors.some((e) => e.includes('id_riga mancante')));
  assert.ok(p.errors.some((e) => e.includes('duplicati')));
});

ok('verificato con letture diverse o senza pagina: avviso, non errore', () => {
  const p = s.buildPlan([HD, riga({ valore_seconda_lettura: 5 }), riga({ id_riga: 'B', pagina_documento: '' })], FONTI);
  assert.deepStrictEqual(p.errors, []);
  assert.ok(p.warnings.some((w) => w.includes('le due letture differiscono')));
  assert.ok(p.warnings.some((w) => w.includes('senza documento o pagina')));
});

ok('non disponibile senza valore: nessun avviso', () => {
  const p = s.buildPlan([HD, riga({ stato_verifica: 'non disponibile', valore: '', valore_seconda_lettura: '', valore_euro: '', motivo_non_disponibile: 'non esposto' })], FONTI);
  assert.deepStrictEqual(p.errors.concat(p.warnings), []);
  assert.strictEqual(p.voci[0].valore, null);
});

ok('stati reali del foglio: «superato – decisione» e «calcolato VA»', () => {
  const p = s.buildPlan([HD, riga({ id_riga: 'S', stato_verifica: 'superato – decisione 19/11' }), riga({ id_riga: 'C', stato_verifica: 'calcolato VA', valore_seconda_lettura: '' })], FONTI);
  assert.deepStrictEqual(p.errors.concat(p.warnings), []);
  assert.strictEqual(p.voci[0].stato_verifica, 'superato');
  assert.strictEqual(p.voci[0].stato_dettaglio, 'superato – decisione 19/11');
  assert.strictEqual(p.voci[1].stato_verifica, 'calcolato VA');
  assert.strictEqual(p.voci[1].stato_dettaglio, null);
});

ok('decimali con virgola come nel foglio', () => {
  const p = s.buildPlan([HD, riga({ id_riga: 'D', valore: '8,52', valore_seconda_lettura: '8,52' }), riga({ id_riga: 'E', valore: '-34252,00', valore_seconda_lettura: -34252 })], FONTI);
  assert.deepStrictEqual(p.errors.concat(p.warnings), []);
  assert.strictEqual(p.voci[0].valore, 8.52);
  assert.strictEqual(p.voci[1].valore, -34252);
});

ok('Fonti: il catalogo finisce alla prima riga vuota, i blocchi sotto sono ignorati', () => {
  const extra = [[], ['DEFINIZIONI DELLE VOCI (dalla scheda «Voci e definizioni»)'], ['codice_voce', 'voce', 'definizione_va'], ['RIC_TOT', 'Ricavi totali', 'Totale A)']];
  const p = s.buildPlan([HD, riga()], FONTI.concat(extra));
  assert.deepStrictEqual(p.errors, []);
  assert.strictEqual(p.documenti.length, 1);
});

ok('righe vuote ignorate', () => {
  const p = s.buildPlan([HD, riga(), HD.map(() => '')], FONTI);
  assert.strictEqual(p.voci.length, 1);
});

ok('cancellazioni: freno contro una scheda svuotata', () => {
  const existing = Array.from({ length: 100 }, (_, i) => 'R' + i);
  assert.strictEqual(s.planDeletes(existing, existing.slice(0, 95), false).blocked, false); // 5 su 100: ok
  assert.strictEqual(s.planDeletes(existing, existing.slice(0, 50), false).blocked, true);  // 50 su 100: bloccato
  assert.strictEqual(s.planDeletes(existing, [], false).blocked, true);
  assert.strictEqual(s.planDeletes(existing, existing.slice(0, 50), true).blocked, false);   // forzato
  assert.strictEqual(s.planDeletes([], ['A'], false).toDelete.length, 0);
});

console.log(process.exitCode ? '\nQA SYNC: FALLITA' : '\nQA SYNC: ' + n + ' controlli superati');
