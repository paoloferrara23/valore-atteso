// Dizionari italiano -> inglese: common.json + <nome>.json in scripts/i18n/en/.
'use strict';
const fs = require('fs');
const path = require('path');
const DICT_DIR = path.join(__dirname, 'en');

function read(n) {
  try { return JSON.parse(fs.readFileSync(path.join(DICT_DIR, n + '.json'), 'utf8')); }
  catch (e) { if (e.code === 'ENOENT') return {}; throw e; }
}
function loadDict(name) {
  const c = read('common'), p = read(name);
  return { text: Object.assign({}, c.text, p.text), raw: Object.assign({}, c.raw, p.raw), keep: [].concat(c.keep || [], p.keep || []), patterns: [].concat(c.patterns || [], p.patterns || []), script: [].concat(c.script || [], p.script || []) };
}
module.exports = { loadDict, read };
