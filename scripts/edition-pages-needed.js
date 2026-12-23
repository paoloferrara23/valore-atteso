// scripts/edition-pages-needed.js
// Controllo leggero per il workflow edition-pages, usato dal cron ogni 30 minuti:
// serve rigenerare solo se un'edizione pubblicata non ha ancora la sua pagina /edizione-N
// o non compare in /archivio, o se il testo dell'edizione è cambiato dopo l'ultima generazione. Scrive run=true|false in $GITHUB_OUTPUT (e lo stampa).
// Rete di sicurezza per quando l'avvio dalla Control Room (token GitHub) non funziona.
const fs = require('fs');
const path = require('path');
const { fetchEditions, slug, seoMeta, esc, enSlug, localizedEdition } = require('./generate-edition-pages.js');
const { contentHash } = require('../api/_lib/content-hash');

const ROOT = path.join(__dirname, '..');

async function needed() {
  const editions = (await fetchEditions()).filter(e => e && e.num && e.title);
  if (!editions.length) return { run: false, why: 'nessuna edizione pubblicata' };
  const missing = editions.filter(e => !fs.existsSync(path.join(ROOT, slug(e.num) + '.html')));
  if (missing.length) return { run: true, why: 'pagina mancante: ' + missing.map(e => '#' + e.num).join(', ') };
  // Il testo è cambiato dopo l'ultima generazione? Ogni pagina porta l'impronta del testo da cui è nata.
  const stale = editions.filter(e => {
    const html = fs.readFileSync(path.join(ROOT, slug(e.num) + '.html'), 'utf8');
    const m = html.match(/<meta name="va-content-hash" content="([0-9a-f]+)"/);
    return !m || m[1] !== contentHash(e);
  }).concat(editions.filter(e => {
    // Titolo e descrizione SEO cambiati dopo l'ultima generazione: la pagina deve avere i valori attuali.
    const html = fs.readFileSync(path.join(ROOT, slug(e.num) + '.html'), 'utf8');
    const seo = seoMeta(e);
    return !html.includes('<title>' + esc(seo.title) + '</title>') || !html.includes('<meta name="description" content="' + esc(seo.description) + '">');
  }));
  if (stale.length) return { run: true, why: 'testo cambiato: ' + stale.map(e => '#' + e.num).join(', ') };
  // Versione inglese: ogni edizione tradotta ha la sua pagina in en/, fatta sul testo inglese attuale.
  const enStale = editions.map(localizedEdition).filter(Boolean).filter(e => {
    const f = path.join(ROOT, 'en', enSlug(e.num) + '.html');
    if (!fs.existsSync(f)) return true;
    const m = fs.readFileSync(f, 'utf8').match(/<meta name="va-content-hash" content="([0-9a-f]+)"/);
    return !m || m[1] !== contentHash(e);
  });
  if (enStale.length) return { run: true, why: 'pagine inglesi da aggiornare: ' + enStale.map(e => '#' + e.num).join(', ') };
  const latest = editions.reduce((a, b) => (parseInt(b.num, 10) > parseInt(a.num, 10) ? b : a));
  let archivio = '';
  try { archivio = fs.readFileSync(path.join(ROOT, 'archivio.html'), 'utf8'); } catch (_) {}
  if (!archivio.includes('/' + slug(latest.num))) return { run: true, why: 'archivio senza #' + latest.num };
  return { run: false, why: 'pagine e archivio già aggiornati' };
}

needed().then(r => {
  console.log('[edition-pages-needed] ' + r.run + ' — ' + r.why);
  if (process.env.GITHUB_OUTPUT) fs.appendFileSync(process.env.GITHUB_OUTPUT, 'run=' + r.run + '\n');
}).catch(e => {
  // Se il controllo non riesce, meglio rigenerare (idempotente) che restare fermi.
  console.error('[edition-pages-needed] controllo fallito, si rigenera:', e.message);
  if (process.env.GITHUB_OUTPUT) fs.appendFileSync(process.env.GITHUB_OUTPUT, 'run=true\n');
});
