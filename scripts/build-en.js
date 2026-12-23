#!/usr/bin/env node
/* Versione inglese del sito: scrive le pagine /en/* a partire dalle pagine italiane e dai dizionari in scripts/i18n/en/.
 *
 * Le pagine italiane restano l'unica fonte del layout. Ogni testo si traduce con una voce del dizionario
 * (common.json + <pagina>.json); se una voce manca la pagina resta italiana in quel punto e qa-en.js fallisce.
 * Le pagine generate dai dati (edizioni, archivio, Terminale, bilanci) usano i testi inglesi salvati in editions.en.
 *
 * Uso: node scripts/build-en.js [--missing] [--only=<dict>]
 *   --missing  non scrive nulla: elenca i testi italiani senza traduzione
 */
'use strict';
const fs = require('fs');
const path = require('path');
const { PAGES, enHref } = require('./i18n/pages');
const { translateHtml, localizeHead } = require('./i18n/translate-html');
const { decorateIt, decorateEn, removeSwitches } = require('./i18n/decorate');

const ROOT = path.join(__dirname, '..');

const { loadDict } = require('./i18n/dict');
const hooks = require('./i18n/hooks');

// Blocchi scritti dai generatori tra marcatori <!-- va:NOME:start --> ... <!-- va:NOME:end -->.
// Si traducono a parte: i dati (titoli delle edizioni, KPI) arrivano già in inglese da editions.en.
const DATA_BLOCKS = new Set(['home-kpi', 'terminale', 'archivio', 'confronto', 'glossario-static', 'glossario-ld', 'bilanci-ld']);
const BLOCK_RE = /(<!-- va:([a-z0-9-]+):start -->)([\s\S]*?)(<!-- va:\2:end -->)/g;
function splitBlocks(html) {
  const blocks = {};
  html = html.replace(BLOCK_RE, (all, a, name, inner, b) => { blocks[name] = inner; return a + '<!--va-slot:' + name + '-->' + b; });
  return { html, blocks };
}
function joinBlocks(html, blocks) {
  return html.replace(/<!--va-slot:([a-z0-9-]+)-->/g, (all, name) => (name in blocks ? blocks[name] : ''));
}

function buildPage(page, opts = {}) {
  // Si traduce la pagina senza selettore: quello inglese lo rimette decorateEn, verso l'italiano.
  const src = removeSwitches(fs.readFileSync(path.join(ROOT, page.it), 'utf8'));
  const dict = loadDict(page.dict);
  let source = src;
  if (hooks[page.dict]) { const h = hooks[page.dict](src); source = h.src; opts = Object.assign({}, opts, { blocks: Object.assign({}, opts.blocks, h.blocks) }); }
  const sp = splitBlocks(source);
  const r = translateHtml(sp.html, dict, opts);
  // Blocchi generati: se c'è un costruttore inglese si usa quello, altrimenti si traduce il blocco italiano.
  const blocks = {};
  for (const name of Object.keys(sp.blocks)) {
    // Blocchi scritti dai dati (edizioni, KPI): costruttore inglese in opts.blocks; finché manca restano com'erano.
    const gen = (opts.blocks && opts.blocks[name]) || (DATA_BLOCKS.has(name) ? (x => x) : null);
    const genWithPage = gen && ((inner) => gen(inner, page));
    const body = genWithPage ? genWithPage(sp.blocks[name]) : sp.blocks[name];
    const t = translateHtml(body, dict, opts);
    blocks[name] = t.html;
    if (!gen) t.missing.forEach(m => { if (!r.missing.includes(m)) r.missing.push(m); });
  }
  r.html = joinBlocks(r.html, blocks);
  let html = decorateEn(localizeHead(r.html, page), page.itUrl, page.enUrl);
  if (page.noindex && !/name="robots"/.test(html)) html = html.replace('</title>', '</title>\n<meta name="robots" content="noindex">');
  return { html, missing: r.missing };
}

// Testi inglesi delle edizioni (colonna editions.en): dalle edizioni già lette dal generatore, da un file di prova
// (--editions=file.json) o da Supabase. Senza dati le pagine con blocchi generati restano con i blocchi italiani.
async function loadEditions() {
  const f = (process.argv.find(a => a.startsWith('--editions=')) || '').slice(11);
  if (f) return JSON.parse(fs.readFileSync(f, 'utf8'));
  try { return await require('./generate-edition-pages.js').fetchEditions(); }
  catch (e) { console.warn('[build-en] edizioni non lette (' + e.message + '): blocchi generati lasciati in italiano'); return null; }
}

// Scrive le pagine /en/*. `editions` = le edizioni pubblicate (con .en se tradotte); se mancano si leggono da sé.
async function run(editions) {
  const onlyMissing = process.argv.includes('--missing');
  const only = (process.argv.find(a => a.startsWith('--only=')) || '').slice(7);
  if (!editions) editions = await loadEditions();
  const eb = editions ? require('./generate-edition-pages.js').englishBlocks(editions) : null;
  // Indirizzi inglesi che esistono davvero (edizioni tradotte, pagine dei bilanci): i link italiani verso di loro diventano /en/...
  const has = new Set(eb ? eb.has : []);
  const finDir = path.join(ROOT, 'en', 'financials');
  if (fs.existsSync(finDir)) fs.readdirSync(finDir).filter(f => f.endsWith('.html')).forEach(f => has.add('/en/financials/' + f.replace(/\.html$/, '')));
  // Dati strutturati di Club Intelligence (blocco scritto da generate-club-pages.js in italiano): versione inglese.
  const ciLd = inner => inner
    .replace('"name":"Club Intelligence: bilanci dei club di calcio italiani"', '"name":"Club Intelligence: financial statements of Italian football clubs"')
    .replace(/"description":"[^"]*"/, '"description":"Interactive Valore Atteso tool with the official financial statements of Italian football clubs: revenue, costs, player trading, net debt. Text version for each club at /en/financials."')
    .replace('"url":"https://www.valoreatteso.com/club-intelligence"', '"url":"https://www.valoreatteso.com/en/club-intelligence"')
    .replace('"isBasedOn":"https://www.valoreatteso.com/bilanci"', '"isBasedOn":"https://www.valoreatteso.com/en/financials"')
    .replace('"inLanguage":"it"', '"inLanguage":"en"');
  const opts = { has, blocks: Object.assign({ 'bilanci-ld': ciLd }, eb ? eb.blocks : {}) };
  let bad = 0;
  for (const page of PAGES) {
    if (only && page.dict !== only) continue;
    if (page.generated) continue; // pagine scritte dai loro generatori (bilanci)
    if (!fs.existsSync(path.join(ROOT, page.it))) continue;
    // Pagina italiana: hreflang e selettore verso l'inglese (idempotente).
    const itFile = path.join(ROOT, page.it), itSrc = fs.readFileSync(itFile, 'utf8'), itOut = decorateIt(itSrc, page.itUrl, page.enUrl);
    if (!onlyMissing && itOut !== itSrc) fs.writeFileSync(itFile, itOut);
    const { html, missing } = buildPage(page, opts);
    if (onlyMissing) { console.log('## ' + page.it + ' (' + missing.length + ')'); missing.forEach(m => console.log(JSON.stringify(m))); bad += missing.length; continue; }
    const out = path.join(ROOT, page.en);
    fs.mkdirSync(path.dirname(out), { recursive: true });
    fs.writeFileSync(out, html);
    if (missing.length) console.warn('[build-en] ' + page.en + ': ' + missing.length + ' testi senza traduzione');
    bad += missing.length;
  }
  console.log('[build-en] ' + (onlyMissing ? 'senza traduzione: ' : 'pagine scritte, testi senza traduzione: ') + bad);
  return bad;
}

if (require.main === module) run().catch(e => { console.error('[build-en]', e.message); process.exit(1); });
module.exports = { buildPage, run };
