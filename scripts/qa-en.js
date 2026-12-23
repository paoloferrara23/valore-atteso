#!/usr/bin/env node
/* QA della versione inglese (/en/*).
 *  1. ogni pagina inglese ha lang="en", canonical /en/..., hreflang reciproci e selettore verso l'italiano;
 *  2. nessun testo italiano rimasto nei nodi di testo (euristica sulle parole funzione italiane);
 *  3. nessun link interno verso una pagina italiana che ha la sua versione inglese;
 *  4. le pagine italiane con versione inglese hanno hreflang e selettore verso /en/;
 *  5. le traduzioni delle edizioni non cambiano i numeri (se si passa il file delle edizioni con --editions=).
 * Uso: node scripts/qa-en.js [--editions=file.json]
 */
'use strict';
const fs = require('fs');
const path = require('path');
const { PAGES, SITE } = require('./i18n/pages');

const ROOT = path.join(__dirname, '..');
let fails = 0, oks = 0;
const t = (name, ok, extra) => { if (ok) { oks++; } else { fails++; console.log('  FAIL ' + name + (extra ? ' :: ' + extra : '')); } };

// Parole funzione italiane che in un testo inglese non compaiono (stop-word senza omografi inglesi frequenti).
const IT_WORDS = /\b(il|lo|gli|della|dello|delle|degli|nel|nella|nelle|sono|è|più|che|con|una|uno|dei|alla|alle|anche|quando|dove|questo|questa|questi|sulla|sul|ogni|tutti|tutte|oppure|cioè|perché|già|molto|nostra|nostro|tua|tuo|dal|dalla|dai)\b/i;

function textNodes(html) {
  const out = [];
  // --no-data-blocks: prima della traduzione delle edizioni i blocchi scritti dai dati (Terminale, archivio, KPI, confronto) sono ancora italiani
  if (process.argv.includes('--no-data-blocks')) html = html.replace(/<!-- va:(home-kpi|terminale|archivio|confronto):start -->[\s\S]*?<!-- va:\1:end -->/g, ' ');
  const re = /<(script|style)\b[\s\S]*?<\/\1>|<!--[\s\S]*?-->|<[^>]+>|([^<]+)/gi; let m;
  // si salta il contenuto marcato lang="it" (citazioni italiane lasciate com'erano)
  html = html.replace(/<(\w+)[^>]*\blang="it"[^>]*>[\s\S]*?<\/\1>/g, ' ');
  while ((m = re.exec(html))) if (m[2] !== undefined) { const s = m[2].replace(/\s+/g, ' ').trim(); if (s && /[A-Za-zÀ-ÿ]/.test(s)) out.push(s); }
  return out;
}
function attrTexts(html) {
  html = html.replace(/<a[^>]*\sdata-va-lang[^>]*>/g, '');
  const out = []; const re = /\s(?:alt|aria-label|placeholder|title)="([^"]*)"/g; let m;
  while ((m = re.exec(html))) out.push(m[1]);
  const re2 = /<meta[^>]+(?:name|property)="(?:description|og:title|og:description|twitter:title|twitter:description)"[^>]+content="([^"]*)"/g;
  while ((m = re2.exec(html))) out.push(m[1]);
  return out;
}

function listEnFiles() {
  const out = [];
  const walk = d => fs.readdirSync(d, { withFileTypes: true }).forEach(e => { const p = path.join(d, e.name); if (e.isDirectory()) walk(p); else if (e.name.endsWith('.html')) out.push(p); });
  if (fs.existsSync(path.join(ROOT, 'en'))) walk(path.join(ROOT, 'en'));
  return out;
}

const hasEnHref = new Set();
const files = listEnFiles();
files.forEach(f => hasEnHref.add('/' + path.relative(ROOT, f).replace(/\.html$/, '').replace(/\/index$/, '/').replace(/\\/g, '/')));

for (const f of files) {
  const rel = path.relative(ROOT, f), html = fs.readFileSync(f, 'utf8');
  const loc = '/' + rel.replace(/\.html$/, '').replace(/\/index$/, '/');
  const P = (n) => rel + ': ' + n;
  t(P('lang="en"'), /<html lang="en"/.test(html));
  const noindex = /name="robots" content="noindex/.test(html);
  if (noindex) { t(P('lang="en" (noindex)'), true); continue; }
  t(P('canonical /en'), html.includes('<link rel="canonical" href="' + SITE + loc.replace(/^\/en\/index$/, '/en/') + '">') || html.includes('<link rel="canonical" href="' + SITE + '/en/">') && loc === '/en/', (html.match(/<link rel="canonical"[^>]*>/) || [])[0]);
  t(P('hreflang it+en+x-default'), /hreflang="it"/.test(html) && /hreflang="en"/.test(html) && /hreflang="x-default"/.test(html));
  t(P('selettore verso l\'italiano'), /data-va-lang[^>]*hreflang="it"/.test(html));
  // link interni: nessun link a una pagina italiana che ha già la versione inglese
  const hrefs = [...html.matchAll(/<a\b[^>]*\shref="(\/[^"#?]*)/g)].map(m => m[1]).filter(h => !h.startsWith('/en') && !h.startsWith('//'));
  const itWithEn = new Set(PAGES.map(p => p.itUrl));
  const bad = hrefs.filter(h => (itWithEn.has(h.replace(/\/$/, '') || '/') || /^\/bilanci\/[a-z0-9-]+$/.test(h)) && !html.includes('data-va-lang href="' + h + '"'));
  t(P('link interni verso la versione inglese'), bad.length === 0, [...new Set(bad)].slice(0, 6).join(' '));
  // testi italiani rimasti
  const ALLOW = /Garante per la protezione dei dati personali/;
  // le righe delle fonti citano titoli e testate italiane (Gazzetta dello Sport, Il Sole 24 Ore, «Bilancio d'esercizio»)
  const left = textNodes(html).filter(s => !/^Sources: /.test(s)).concat(attrTexts(html)).map(s => s.replace(ALLOW, '')).filter(s => IT_WORDS.test(s) && s.length > 3).filter(s => !/^Italiano$/.test(s));
  t(P('nessun testo italiano rimasto'), left.length === 0, left.slice(0, 4).map(s => '«' + s.slice(0, 70) + '»').join(' '));
}

// Pagine italiane con versione inglese: hreflang e selettore
for (const p of PAGES.filter(p => !p.noindex && fs.existsSync(path.join(ROOT, p.en)))) {
  const html = fs.readFileSync(path.join(ROOT, p.it), 'utf8');
  t(p.it + ': hreflang verso ' + p.enUrl, html.includes('hreflang="en" href="' + SITE + p.enUrl + '"'));
  t(p.it + ': selettore verso ' + p.enUrl, new RegExp('data-va-lang href="' + p.enUrl.replace(/[/.]/g, '\\$&') + '" hreflang="en"').test(html));
}

// Edizioni tradotte: i numeri restano gli stessi
const edArg = (process.argv.find(a => a.startsWith('--editions=')) || '').slice(11);
if (edArg) {
  const nums = s => (String(s).match(/\d+(?:[.,]\d+)*/g) || []).map(x => x.replace(/[.,]/g, '')).sort().join(',');
  const body = ed => [ed.title, ed.subtitle, ed.opener].concat((ed.sections || []).map(s => [].concat(s.body || []).join(' ') + ' ' + (s.kpis || []).map(k => k.value + ' ' + k.sub).join(' '))).join(' ');
  for (const ed of JSON.parse(fs.readFileSync(edArg, 'utf8'))) {
    if (!ed.en) continue;
    t('edizione ' + ed.num + ': stessi numeri in italiano e in inglese', nums(body(ed)) === nums(body(ed.en)));
  }
}

console.log(`[qa-en] ${oks} ok, ${fails} falliti`);
process.exit(fails ? 1 : 0);
