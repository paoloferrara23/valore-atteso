#!/usr/bin/env node
/* Glossario leggibile senza JavaScript.
 *
 * /glossario costruisce le voci nel browser da `const TERMS = [...]`: chi legge solo l'HTML (motori di ricerca,
 * assistenti AI) vedeva una pagina vuota. Questo script scrive le stesse voci, con lo stesso markup di
 * buildGlossary(), tra i marcatori va:glossario-static dentro #glossary-main, e un DefinedTermSet JSON-LD
 * tra i marcatori va:glossario-ld nel <head>. Al caricamento buildGlossary() rimuove le .letter-section e
 * le ridisegna identiche, quindi per chi usa il sito non cambia nulla. Le definizioni si modificano solo in TERMS.
 *
 * Uso: node scripts/generate-glossario-static.js
 */
'use strict';
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const FILE = path.join(__dirname, '..', 'glossario.html');
const SITE = 'https://www.valoreatteso.com';

function readTerms(src) {
  const m = /const TERMS = (\[[\s\S]*?\n\]);/.exec(src);
  if (!m) throw new Error('TERMS non trovato in glossario.html');
  return vm.runInNewContext(m[1], {}, { timeout: 1000 });
}
const esc = s => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const text = s => String(s || '').replace(/<[^>]+>/g, '').replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ').trim();

// Ancora stabile di ogni voce (id HTML): `id` esplicito, altrimenti il nome senza parentesi e accenti.
// Stessa regola di termId() nel JavaScript di glossario.html: prestito-secco, turnover, player-trading...
const termId = t => t.id || String(t.name).replace(/\(.*?\)/g, '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');

function replaceBlock(src, start, end, content) {
  const a = src.indexOf(start), b = src.indexOf(end);
  if (a < 0 || b < a) throw new Error('marcatori assenti: ' + start);
  return src.slice(0, a + start.length) + '\n' + content + '\n' + src.slice(b);
}

// Voci statiche (stesso markup di buildGlossary()) e JSON-LD. `lang` 'en' = pagina inglese: etichette dei tag e indirizzi /en/.
function renderStatic(terms, lang, tagLabels) {
  const en = lang === 'en';
  const byLetter = {};
  terms.forEach(t => { (byLetter[t.letter] = byLetter[t.letter] || []).push(t); });
  const label = t => esc((tagLabels && tagLabels[t.tag]) || t.tag);
  const html = Object.keys(byLetter).sort().map(L =>
    `<div class="letter-section" id="letter-${esc(L)}"><div class="letter-anchor">${esc(L)}</div>` +
    byLetter[L].map(t => `<div class="term" id="${esc(termId(t))}"><div class="term-left"><div class="term-name">${t.name}</div><span class="term-tag ${esc(t.tag)}">${label(t)}</span></div><div class="term-body">${t.body}</div></div>`).join('') +
    '</div>').join('\n');
  const url = SITE + (en ? '/en/glossary' : '/glossario');
  const ld = {
    '@context': 'https://schema.org', '@type': 'DefinedTermSet',
    name: en ? 'Valore Atteso glossary: finance and the business of football' : 'Glossario di Valore Atteso: finanza e business del calcio', url, inLanguage: en ? 'en' : 'it',
    publisher: { '@type': 'Organization', name: 'Valore Atteso', url: SITE + '/' },
    hasDefinedTerm: terms.map(t => ({ '@type': 'DefinedTerm', name: text(t.name), description: text(t.body), url: url + '#' + termId(t), inDefinedTermSet: url })),
  };
  return { html, ld: '<script type="application/ld+json">' + JSON.stringify(ld).replace(/</g, '\\u003c') + '</script>' };
}

function main() {
  const src = fs.readFileSync(FILE, 'utf8');
  const terms = readTerms(src);
  const r = renderStatic(terms, 'it');
  let out = replaceBlock(src, '<!-- va:glossario-static:start -->', '<!-- va:glossario-static:end -->', r.html);
  out = replaceBlock(out, '<!-- va:glossario-ld:start -->', '<!-- va:glossario-ld:end -->', r.ld);
  if (out !== src) fs.writeFileSync(FILE, out);
  console.log(`[generate-glossario-static] ${terms.length} voci scritte in glossario.html`);
}

if (require.main === module) main();
module.exports = { readTerms, renderStatic, termId };
