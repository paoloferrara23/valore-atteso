// Pagine con contenuti che non sono semplici testi nel markup: si preparano prima della traduzione.
'use strict';
const fs = require('fs');
const path = require('path');
const { readTerms, renderStatic } = require('../generate-glossario-static');

// Glossario: le voci stanno in `const TERMS = [...]` (JavaScript). Le versioni inglesi stanno in
// scripts/i18n/en/glossary-terms.json, nello stesso ordine delle voci italiane (stesso numero di voci).
function glossario(src) {
  const it = readTerms(src);
  const en = JSON.parse(fs.readFileSync(path.join(__dirname, 'en', 'glossary-terms.json'), 'utf8'));
  if (en.terms.length !== it.length) throw new Error('glossario: ' + it.length + ' voci italiane, ' + en.terms.length + ' inglesi: allineare scripts/i18n/en/glossary-terms.json');
  const terms = it.map((t, i) => ({ letter: en.terms[i].name.trim()[0].toUpperCase(), name: en.terms[i].name, tag: t.tag, body: en.terms[i].body, ...(en.terms[i].id ? { id: en.terms[i].id } : {}) }))
    .sort((a, b) => a.name.toLowerCase().localeCompare(b.name.toLowerCase(), 'en'));
  const lit = 'const TERMS = ' + JSON.stringify(terms, null, 1).replace(/\u2028|\u2029/g, '') + ';\nconst TERM_TAGS = ' + JSON.stringify(en.tags) + ';';
  src = src.replace(/const TERMS = \[[\s\S]*?\n\];/, () => lit);
  const r = renderStatic(terms, 'en', en.tags);
  return { src, blocks: { 'glossario-static': () => r.html, 'glossario-ld': () => r.ld } };
}

module.exports = { glossario };
