#!/usr/bin/env node
/* IndexNow: avvisa i motori di ricerca (Bing, Yandex...) quando una pagina nuova o aggiornata va online.
 *
 * Non blocca mai nulla: lo usano i workflow GitHub (edition-pages dopo il commit delle pagine generate,
 * indexnow su ogni push a main che tocca edizioni o bilanci, e lancio manuale con elenco di indirizzi).
 * Il file di verifica è <chiave>.txt nella radice del sito (solo la chiave); la chiave è pubblica per costruzione.
 *
 * Uso:
 *   node scripts/indexnow.js --urls /edizione-31,/bilanci            indirizzi (percorsi o URL completi)
 *   node scripts/indexnow.js --changed <da>..<a> [--wait-commit SHA] pagine cambiate tra due commit
 *   opzioni: --dry (non invia, stampa)  --no-verify (non controlla il file chiave online)
 *
 * Variabili: INDEXNOW_KEY (altrimenti si legge dal file <32 esadecimali>.txt in radice).
 */
'use strict';
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

const ROOT = path.join(__dirname, '..');
const HOST = 'www.valoreatteso.com';
const SITE = 'https://' + HOST;
const ENDPOINT = 'https://api.indexnow.org/indexnow';

// Chiave: variabile d'ambiente o file <chiave>.txt in radice il cui contenuto è la chiave stessa.
function findKey() {
  const env = (process.env.INDEXNOW_KEY || '').trim();
  const files = fs.readdirSync(ROOT).filter(f => /^[0-9a-f]{32}\.txt$/.test(f) && fs.readFileSync(path.join(ROOT, f), 'utf8').trim() === f.slice(0, -4));
  if (env) {
    if (!/^[0-9a-f]{32}$/.test(env)) throw new Error('INDEXNOW_KEY non valida (servono 32 caratteri esadecimali)');
    return env;
  }
  if (files.length !== 1) throw new Error('chiave IndexNow non trovata: serve INDEXNOW_KEY o un solo file <chiave>.txt in radice');
  return files[0].slice(0, -4);
}

// File generati → indirizzi pubblici (stesse regole di scripts/generate-*.js e vercel.json: cleanUrls).
function urlsFromFiles(files) {
  const out = [];
  for (const f of files) {
    let m;
    if ((m = /^edizione-(\d+)\.html$/.exec(f))) out.push('/edizione-' + parseInt(m[1], 10));
    else if ((m = /^en\/edition-(\d+)\.html$/.exec(f))) out.push('/en/edition-' + parseInt(m[1], 10));
    else if (f === 'bilanci.html') out.push('/bilanci');
    else if ((m = /^bilanci\/([a-z0-9-]+)\.html$/.exec(f))) out.push('/bilanci/' + m[1]);
    else if (f === 'en/financials.html') out.push('/en/financials');
    else if ((m = /^en\/financials\/([a-z0-9-]+)\.html$/.exec(f))) out.push('/en/financials/' + m[1]);
  }
  return [...new Set(out)];
}

// Un cambiamento vale solo se non è la sola data (le pagine dei bilanci riscrivono ogni giorno dateModified).
function significantChange(diffText) {
  const norm = l => l.slice(1).replace(/\d{4}-\d{2}-\d{2}(T[\d:.]+Z?)?/g, 'D').replace(/\d{1,2} (gennaio|febbraio|marzo|aprile|maggio|giugno|luglio|agosto|settembre|ottobre|novembre|dicembre) \d{4}/gi, 'D').trim();
  const del = [], add = [];
  for (const l of String(diffText).split('\n')) {
    if (l.startsWith('+++') || l.startsWith('---')) continue;
    if (l.startsWith('-')) del.push(norm(l)); else if (l.startsWith('+')) add.push(norm(l));
  }
  if (del.length !== add.length) return true;
  return del.sort().join('\n') !== add.sort().join('\n');
}

function toUrl(u) {
  u = String(u).trim();
  if (!u) return null;
  if (u.startsWith('/')) return SITE + u;
  if (u.startsWith(SITE + '/') || u === SITE) return u;
  throw new Error('indirizzo fuori da ' + HOST + ': ' + u);
}

function git(args) { return execFileSync('git', args, { cwd: ROOT, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 }); }

function changedUrls(range) {
  const files = git(['diff', '--name-only', '--diff-filter=AM', range]).split('\n').filter(Boolean);
  const keep = files.filter(f => urlsFromFiles([f]).length && significantChange(git(['diff', '-U0', range, '--', f])));
  return urlsFromFiles(keep);
}

// Aspetta che Vercel abbia pubblicato il commit (stato "success" del commit su GitHub). Ritorna 'ok' | 'fallito' | 'tempo'.
async function waitDeploy(sha, maxMs) {
  const repo = process.env.GITHUB_REPOSITORY, token = process.env.GITHUB_TOKEN;
  if (!repo || !token) return 'tempo';
  const t0 = Date.now();
  while (Date.now() - t0 < maxMs) {
    const r = await fetch(`https://api.github.com/repos/${repo}/commits/${sha}/status`, { headers: { Authorization: 'Bearer ' + token, Accept: 'application/vnd.github+json' } });
    if (r.ok) {
      const j = await r.json();
      const v = (j.statuses || []).find(s => /vercel/i.test(s.context));
      if (v && v.state === 'success') return 'ok';
      if (v && (v.state === 'failure' || v.state === 'error')) return 'fallito';
    }
    await new Promise(res => setTimeout(res, 20000));
  }
  return 'tempo';
}

async function submit(urls, key, opts) {
  const body = { host: HOST, key, keyLocation: `${SITE}/${key}.txt`, urlList: urls };
  if (opts.dry) { console.log('[indexnow] prova a vuoto:', JSON.stringify({ ...body, key: '***' }, null, 1)); return { status: 0 }; }
  const r = await fetch(ENDPOINT, { method: 'POST', headers: { 'Content-Type': 'application/json; charset=utf-8' }, body: JSON.stringify(body) });
  const txt = (await r.text()).slice(0, 300);
  console.log(`[indexnow] POST ${ENDPOINT} → ${r.status} (${urls.length} indirizzi)${txt ? ' ' + txt : ''}`);
  if (r.status !== 200 && r.status !== 202) throw new Error('IndexNow ha risposto ' + r.status);
  return { status: r.status };
}

async function main() {
  const args = process.argv.slice(2);
  const opt = k => { const i = args.indexOf('--' + k); return i >= 0 ? args[i + 1] : ''; };
  const flag = k => args.includes('--' + k);
  const key = findKey();
  let urls = [];
  if (opt('urls')) urls = opt('urls').split(',').map(toUrl).filter(Boolean);
  else if (opt('changed')) urls = changedUrls(opt('changed')).map(toUrl);
  else throw new Error('Uso: --urls <elenco> oppure --changed <da>..<a>');
  urls = [...new Set(urls)].slice(0, 10000);
  if (!urls.length) { console.log('[indexnow] nessuna pagina da segnalare.'); return; }
  console.log('[indexnow] pagine:', urls.join(' '));

  if (opt('wait-commit')) {
    const st = await waitDeploy(opt('wait-commit'), 12 * 60 * 1000);
    console.log('[indexnow] stato del deploy Vercel:', st);
    if (st === 'fallito') { console.log('[indexnow] deploy fallito: non invio nulla.'); return; }
  }
  if (!flag('no-verify') && !flag('dry')) {
    const r = await fetch(`${SITE}/${key}.txt`);
    const t = (await r.text()).trim();
    if (!(r.ok && t === key)) throw new Error(`il file chiave ${SITE}/${key}.txt non è raggiungibile o non coincide (stato ${r.status})`);
    console.log('[indexnow] file chiave online: ok');
  }
  await submit(urls, key, { dry: flag('dry') });
}

if (require.main === module) main().catch(e => { console.error('[indexnow] ' + e.message); process.exit(1); });
module.exports = { findKey, urlsFromFiles, significantChange, toUrl };
