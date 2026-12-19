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

function replaceBlock(src, start, end, content) {
  const a = src.indexOf(start), b = src.indexOf(end);
  if (a < 0 || b < a) throw new Error('marcatori assenti: ' + start);
  return src.slice(0, a + start.length) + '\n' + content + '\n' + src.slice(b);
}

function main() {
  const src = fs.readFileSync(FILE, 'utf8');
  const terms = readTerms(src);
  const byLetter = {};
  terms.forEach(t => { (byLetter[t.letter] = byLetter[t.letter] || []).push(t); });
  // Stesso markup di buildGlossary() (name, tag e body sono testo del repository, come in pagina).
  const html = Object.keys(byLetter).sort().map(L =>
    `<div class="letter-section" id="letter-${esc(L)}"><div class="letter-anchor">${esc(L)}</div>` +
    byLetter[L].map(t => `<div class="term"><div class="term-left"><div class="term-name">${t.name}</div><span class="term-tag ${esc(t.tag)}">${esc(t.tag)}</span></div><div class="term-body">${t.body}</div></div>`).join('') +
    '</div>').join('\n');
  const ld = {
    '@context': 'https://schema.org', '@type': 'DefinedTermSet',
    name: 'Glossario di Valore Atteso: finanza e business del calcio', url: SITE + '/glossario', inLanguage: 'it',
    publisher: { '@type': 'Organization', name: 'Valore Atteso', url: SITE + '/' },
    hasDefinedTerm: terms.map(t => ({ '@type': 'DefinedTerm', name: text(t.name), description: text(t.body), inDefinedTermSet: SITE + '/glossario' })),
  };
  let out = replaceBlock(src, '<!-- va:glossario-static:start -->', '<!-- va:glossario-static:end -->', html);
  out = replaceBlock(out, '<!-- va:glossario-ld:start -->', '<!-- va:glossario-ld:end -->',
    '<script type="application/ld+json">' + JSON.stringify(ld).replace(/</g, '\\u003c') + '</script>');
  if (out !== src) fs.writeFileSync(FILE, out);
  console.log(`[generate-glossario-static] ${terms.length} voci scritte in glossario.html`);
}

main();
