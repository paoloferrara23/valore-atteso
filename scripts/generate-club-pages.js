#!/usr/bin/env node
/* Pagine statiche dei bilanci per club: /bilanci (bilanci.html) e /bilanci/<slug> (bilanci/<slug>.html).
 *
 * Perché: Club Intelligence disegna i numeri con JavaScript, quindi chi legge l'HTML senza eseguirlo
 * (motori di ricerca, assistenti AI) vede una pagina vuota. Queste pagine mettono gli stessi numeri
 * pubblici in HTML semplice, con fonte, perimetro e dati strutturati schema.org (Dataset, FAQPage).
 *
 * Dati: solo le tabelle pubbliche `clubs` e `club_financials` con `verified = true`, lette con la chiave
 * PUBBLICA (SUPABASE_KEY), come fa già Club Intelligence dal browser. Mai la chiave di servizio, mai
 * bilanci_voci / bilanci_documenti (livello riservato del server MCP). Un valore assente resta «n/d».
 *
 * Scrive anche, tra marcatori, il blocco «va:bilanci» in llms.txt e in club-intelligence.html
 * (link testuali e Dataset JSON-LD). Il sitemap le include da sé (generate-edition-pages.js legge bilanci/).
 *
 * Uso:  node scripts/generate-club-pages.js                  (SUPABASE_URL + SUPABASE_KEY)
 *       node scripts/generate-club-pages.js --from=dati.json  ({clubs:[...], fins:[...]} per prove locali)
 */
'use strict';
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const { translateHtml } = require('./i18n/translate-html');
const { decorateIt, decorateEn } = require('./i18n/decorate');
const { loadDict } = require('./i18n/dict');
const SITE = 'https://www.valoreatteso.com';
const OUT_DIR = path.join(ROOT, 'bilanci');
const OUT_DIR_EN = path.join(ROOT, 'en', 'financials');

// Lingua della pagina in costruzione: si generano prima le pagine italiane, poi quelle inglesi con gli stessi dati.
let EN = false;
const T = (it, en) => (EN ? en : it);

// ---------- dati ----------

async function loadData() {
  const from = process.argv.find(a => a.startsWith('--from='));
  if (from) return JSON.parse(fs.readFileSync(from.slice(7), 'utf8'));
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_KEY; // chiave pubblica: di proposito non la chiave di servizio
  if (!url || !key) throw new Error('Servono SUPABASE_URL e SUPABASE_KEY (chiave pubblica).');
  const get = async q => {
    const r = await fetch(url.replace(/\/$/, '') + '/rest/v1/' + q, { headers: { apikey: key, Authorization: 'Bearer ' + key } });
    if (!r.ok) throw new Error('Supabase ' + r.status + ' su ' + q.split('?')[0]);
    return r.json();
  };
  const cols = 'club_id,season,league,verified,revenue_total,revenue_broadcast,revenue_commercial,revenue_matchday,' +
    'player_trading_income,wages,amortization,ebitda,net_result,net_debt,equity,squad_cost_ratio,source,source_date,updated_at,perimetro:pnl->>perimetro';
  const [clubs, fins] = await Promise.all([
    get('clubs?select=id,slug,name,full_name,league,owner,stadium,capacity,founded,sort_order&order=sort_order.asc'),
    get('club_financials?select=' + cols + '&verified=eq.true&order=season.desc'),
  ]);
  return { clubs, fins };
}

// ---------- formati ----------

function esc(s) {
  return String(s == null ? '' : s)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}
const num = v => (v == null || v === '' || isNaN(Number(v))) ? null : Number(v);
function fmt(v, dec) {
  const n = num(v);
  if (n == null) return 'n/d';
  // Le cifre come sono in banca dati (fino a 2 decimali), mai arrotondate a una cifra diversa dal documento.
  return n.toLocaleString(EN ? 'en-GB' : 'it-IT', { minimumFractionDigits: dec == null ? 1 : dec, maximumFractionDigits: dec == null ? 2 : dec });
}
const mln = v => num(v) == null ? 'n/d' : (EN ? (num(v) < 0 ? '-€' + fmt(-num(v)) : '€' + fmt(v)) + ' million' : fmt(v) + ' milioni di euro');
const seasonLabel = s => String(s || '').replace('-', '/');
function isoDate(s) { const m = /^(\d{4}-\d{2}-\d{2})/.exec(String(s || '')); return m ? m[1] : null; }
function dateIt(s) {
  const d = isoDate(s); if (!d) return null;
  const mesi = EN
    ? ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']
    : ['gennaio', 'febbraio', 'marzo', 'aprile', 'maggio', 'giugno', 'luglio', 'agosto', 'settembre', 'ottobre', 'novembre', 'dicembre'];
  const [y, m, g] = d.split('-').map(Number);
  return g + ' ' + mesi[m - 1] + ' ' + y;
}
// Perimetro come lo legge la scheda di Club Intelligence: pnl.perimetro, poi «perimetro: X» nella fonte.
// In più: «consolidato» nel nome del documento, «d'esercizio» = bilancio separato della società.
function perimetro(f) {
  if (f.perimetro) return String(f.perimetro).toLowerCase();
  const src = String(f.source || '');
  const m = /perimetro:\s*([a-zà]+)/i.exec(src);
  if (m) return m[1].toLowerCase();
  if (/consolidat/i.test(src)) return 'consolidato';
  if (/d['’]\s?esercizio/i.test(src)) return 'separato';
  return null;
}
// Personale / ricavi: il valore della banca dati se c'è, altrimenti calcolato come fa Club Intelligence.
function wageRatio(f) {
  if (num(f.squad_cost_ratio) != null) return { v: num(f.squad_cost_ratio), calc: false };
  if (num(f.wages) != null && num(f.revenue_total)) return { v: Math.round(num(f.wages) / num(f.revenue_total) * 1000) / 10, calc: true };
  return null;
}
const jsonLd = obj => '<script type="application/ld+json">' + JSON.stringify(obj).replace(/</g, '\\u003c') + '</script>';

const ROWS_EN = {
  revenue_total: 'Total revenue', revenue_broadcast: 'of which TV and media rights', revenue_commercial: 'of which commercial and sponsorship',
  revenue_matchday: 'of which matchday', player_trading_income: 'Income from player sales', wages: 'Personnel costs', amortization: 'Amortisation',
  ebitda: 'EBITDA (gross operating margin)', net_result: 'Net result', net_debt: 'Net debt (negative = net cash)', equity: 'Shareholders\' equity',
};
const perLabel = p => (EN ? ({ consolidato: 'consolidated', separato: 'separate' }[p] || p) : p);
const ROWS = [
  ['revenue_total', 'Ricavi totali'],
  ['revenue_broadcast', 'di cui diritti TV e media'],
  ['revenue_commercial', 'di cui commerciali e sponsor'],
  ['revenue_matchday', 'di cui stadio (matchday)'],
  ['player_trading_income', 'Proventi da cessione calciatori'],
  ['wages', 'Costo del personale'],
  ['amortization', 'Ammortamenti'],
  ['ebitda', 'EBITDA (margine operativo lordo)'],
  ['net_result', 'Risultato netto'],
  ['net_debt', 'Debito netto (negativo = cassa netta)'],
  ['equity', 'Patrimonio netto'],
];

// ---------- parti comuni ----------

const ORG = { '@type': 'Organization', name: 'Valore Atteso', url: SITE + '/', email: 'info@valoreatteso.com', logo: SITE + '/icon-512x512.png' };

// Campi richiesti da Google per i Dataset annidati (hasPart) negli indici. Volutamente SENZA "license":
// i dati non sono concessi in riuso libero.
const datasetDesc = () => T('Dataset di Valore Atteso sulla finanza dei club di Serie A: ricavi, costi, debiti, mercato e sostenibilità economica, aggiornato con le edizioni della newsletter.', 'Valore Atteso dataset on the finances of Serie A clubs: revenue, costs, debt, transfer market and economic sustainability, updated with the newsletter editions.');
const DATASET_CREATOR = { '@type': 'Organization', name: 'Valore Atteso', url: 'https://valoreatteso.com' };
function head({ title, description, canonical }) {
  return `<!DOCTYPE html>
<html lang="${EN ? 'en' : 'it'}">
<head>
<meta charset="UTF-8">
<link rel="preload" href="/fonts/playfair-display-800-latin.woff2" as="font" type="font/woff2" crossorigin>
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>${esc(title)}</title>
<meta name="description" content="${esc(description)}">
<link rel="canonical" href="${canonical}">
<meta property="og:type" content="website">
<meta property="og:site_name" content="Valore Atteso">
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(description)}">
<meta property="og:url" content="${canonical}">
<meta property="og:image" content="${SITE}/og.png">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta property="og:image:alt" content="${EN ? 'Valore Atteso. Football by the numbers, not the goals.' : 'Valore Atteso. Il calcio dei numeri, non dei goal.'}">
<meta property="og:locale" content="${EN ? 'en_GB' : 'it_IT'}">
<link rel="icon" href="/favicon.ico" sizes="any">
<link rel="icon" href="/favicon.svg" type="image/svg+xml">
<link rel="apple-touch-icon" href="/apple-touch-icon-180x180.png">
<link rel="stylesheet" href="/va.css">
<style>
*,*::before,*::after{box-sizing:border-box;margin:0;padding:0}
:root{--hdr-h:60px;--pad:20px}
@media(min-width:640px){:root{--hdr-h:64px;--pad:24px}}
@media(min-width:1280px){:root{--hdr-h:72px}}
body{background:var(--va-cream);color:var(--va-ink);font-family:var(--va-font-text);font-size:16px;line-height:1.6;-webkit-font-smoothing:antialiased}
a{color:inherit}
.va-hdr .nav{height:var(--hdr-h);max-width:1200px;padding:0 var(--pad);gap:16px}
.va-menu.mobile-menu{top:var(--hdr-h)}
.va-hdr .va-logo img{height:28px}
.va-hdr .nav-links{display:flex;gap:24px}
.va-hdr .nav-links>:not(.nav-cta){display:none}
.va-hdr .nav-cta{font-size:11px;padding:0 16px}
.va-hdr .ham{display:flex;flex:none}
@media(min-width:640px){.va-hdr .nav-cta{font-size:12px;padding:0 18px}}
@media(min-width:1280px){.va-hdr .va-logo img{height:34px}.va-hdr .nav-links{gap:28px}.va-hdr .nav-links>.nav-link,.va-hdr .nav-links>.nav-tool{display:inline-flex}.va-hdr .ham{display:none}}
.wrap{max-width:860px;margin:0 auto;padding:40px var(--pad) 64px}
.crumbs{font-family:var(--va-font-mono);font-size:12px;letter-spacing:.06em;margin-bottom:18px;color:var(--va-text)}
.crumbs a{color:var(--va-blue);text-underline-offset:3px}
.kicker{font-family:var(--va-font-mono);font-size:12px;font-weight:600;letter-spacing:.14em;text-transform:uppercase;color:var(--va-gold-text-light);margin-bottom:14px}
h1{font-family:var(--va-font-display);font-weight:800;font-size:clamp(30px,calc(2vw + 22px),46px);line-height:1.08;letter-spacing:-.01em;margin-bottom:18px}
h2{font-family:var(--va-font-display);font-weight:800;font-size:clamp(22px,calc(.8vw + 19px),28px);line-height:1.2;margin:36px 0 12px}
h3{font-size:17px;font-weight:700;margin:18px 0 4px}
p,li{font-size:17px;line-height:1.6;color:var(--va-text);max-width:72ch}
p{margin-bottom:12px}
ul{padding-left:20px;margin-bottom:12px}
.lead{font-size:clamp(17px,calc(.3vw + 16px),19px);padding-bottom:22px;border-bottom:1px solid var(--va-line)}
.wrap a{color:var(--va-blue);text-underline-offset:3px}
.tbl-wrap{overflow-x:auto;margin:8px 0 10px}
table{border-collapse:collapse;width:100%;font-size:15px;background:#fff}
th,td{padding:9px 12px;border-bottom:1px solid var(--va-line);text-align:right;white-space:nowrap}
th:first-child,td:first-child{text-align:left;white-space:normal}
thead th{font-family:var(--va-font-mono);font-size:12px;letter-spacing:.06em;text-transform:uppercase}
tr.sub td:first-child{padding-left:26px;color:var(--va-text)}
.note{font-size:14px;color:var(--va-text)}
.src{background:#fff;border-left:3px solid var(--va-gold-text-light);padding:12px 16px;margin:10px 0}
.src p{font-size:15px;margin-bottom:4px}
.clubs{columns:2;gap:24px}
@media(min-width:640px){.clubs{columns:3}}
.cta{margin-top:36px;padding-top:20px;border-top:1px solid var(--va-line)}
</style>
`;
}

const HEADER = `<a class="va-skip" href="#contenuto">Vai al contenuto</a>
<div class="nav-wrap va-hdr"><nav class="nav"><a class="logo va-logo" href="/"><img src="/brand/svg/orizzontale-ink.svg" alt="Valore Atteso" width="96" height="32"></a><div class="nav-links"><a class="nav-link" href="/#newsletter">Newsletter</a><a class="nav-link" href="/archivio">Archivio</a><a class="nav-tool" href="/club-intelligence" title="Strumento interattivo · i bilanci dei club, leggibili"><span class="tdot"></span>Club Intelligence</a><a class="nav-link" href="/glossario">Glossario</a><a class="nav-link" href="/#about">About</a><a class="nav-link" href="/sponsor">Sponsorizza</a><a class="nav-cta va-btn-primary" href="/#signup-top">Iscriviti gratis</a></div><button class="ham" onclick="toggleMenu()" aria-label="Menu" aria-expanded="false" aria-controls="mobile-menu"><span></span><span></span><span></span></button></nav></div>
<div class="mobile-menu va-menu" id="mobile-menu"><a href="/" onclick="closeMenu()">Home</a><a href="/#newsletter" onclick="closeMenu()">Newsletter</a><a href="/archivio" onclick="closeMenu()">Archivio</a><a class="mob-tool" href="/club-intelligence" onclick="closeMenu()"><span class="tdot"></span>Club Intelligence</a><a href="/glossario" onclick="closeMenu()">Glossario</a><a href="/sponsor" onclick="closeMenu()">Sponsorizza</a><a class="mob-cta va-btn-primary" href="/#signup-top" onclick="closeMenu()">Iscriviti gratis</a></div>
`;

const FOOTER = `<footer class="va-ftr"><div class="footer"><a class="footer-logo va-mono" href="/"><img src="/brand/svg/monogramma-ink.svg" alt="Valore Atteso" width="64" height="44" loading="lazy"></a><div class="footer-links"><a href="/archivio">Archivio</a><a href="/club-intelligence">Club Intelligence</a><a href="/bilanci">Bilanci dei club</a><a href="/glossario">Glossario</a><a href="/about">Chi siamo</a><a href="/come-lavoriamo">Come lavoriamo</a><a href="mailto:info@valoreatteso.com">Contatti</a><a href="/privacy">Privacy</a><a href="/cookie-policy">Cookie</a><a href="#" onclick="openCookieSettings()">Gestisci cookie</a><a href="/disclaimer">Disclaimer</a></div></div><div class="legal-note">Valore Atteso è una newsletter editoriale indipendente dedicata al business del calcio e dello sport. Le informazioni pubblicate hanno finalità esclusivamente informative e divulgative e non costituiscono consulenza finanziaria, legale, fiscale o di investimento. I numeri sono elaborazioni di Valore Atteso su documenti pubblici dei club: fa fede il documento originale. Marchi e denominazioni dei club appartengono ai rispettivi titolari, citati a soli fini identificativi. Valore Atteso non è affiliata, sponsorizzata né approvata da alcun club o lega. Vedi il <a href="/disclaimer" style="color:inherit;text-decoration:underline">disclaimer completo</a>.</div></footer>

<script src="/va.js"></script>
</body>
</html>
`;

const CTA = `<div class="cta">
<p><strong>Ogni martedì un bilancio, un deal e una metrica.</strong> La newsletter di Valore Atteso è gratuita: <a href="/#signup-top">iscriviti</a>.</p>
<p class="note">Per sviluppatori e agenti AI: gli stessi dati sono disponibili dal <a href="/mcp">server MCP di Valore Atteso</a>, con il dettaglio delle voci, il documento e la pagina di ogni valore.</p>
</div>`;

// ---------- pagina club ----------

function clubPage(club, fins, others, today) {
  const f = fins[0]; // stagione più recente con bilancio verificato
  const s = seasonLabel(f.season);
  const per = perimetro(f);
  const perTxt = per ? T('bilancio ' + per, perLabel(per) + ' accounts') : T('perimetro non indicato', 'perimeter not stated');
  const name = club.name;
  const full = club.full_name || club.name;
  const url = EN ? `${SITE}/en/financials/${club.slug}` : `${SITE}/bilanci/${club.slug}`;
  const wr = wageRatio(f);
  const title = T(`Bilancio ${name} ${s}: ricavi, risultato e debito | Valore Atteso`, `${name} financial statements ${s}: revenue, result and debt | Valore Atteso`);
  const descParts = EN
    ? [`${name}, ${s} accounts (${per ? perLabel(per) : 'perimeter n/a'})`, `revenue €${fmt(f.revenue_total)}M`, `net result €${fmt(f.net_result)}M`]
    : [`${name}, bilancio ${s} (${per || 'perimetro n/d'})`, `ricavi ${fmt(f.revenue_total)} mln €`, `risultato netto ${fmt(f.net_result)} mln €`];
  if (num(f.net_debt) != null) descParts.push(EN ? `net debt €${fmt(f.net_debt)}M` : `debito netto ${fmt(f.net_debt)} mln €`);
  const description = descParts.join(', ') + T('. Numeri letti dal documento ufficiale, con fonte.', '. Figures read from the official document, with source.');

  // Frasi in chiaro: le stesse cifre della tabella, citabili una per una.
  const facts = [];
  if (EN) {
    facts.push(`In the ${s} season (${perTxt}) ${esc(full)} recorded <strong>total revenue of ${mln(f.revenue_total)}</strong>.`);
    if (num(f.revenue_broadcast) != null || num(f.revenue_commercial) != null || num(f.revenue_matchday) != null)
      facts.push(`TV and media rights ${mln(f.revenue_broadcast)}, commercial revenue ${mln(f.revenue_commercial)}, matchday ${mln(f.revenue_matchday)}; income from player sales ${mln(f.player_trading_income)}.`);
    facts.push(`<strong>Personnel costs</strong> were ${mln(f.wages)}` + (wr ? `, equal to ${fmt(wr.v)}% of revenue${wr.calc ? ' (ratio calculated by Valore Atteso)' : ''}.` : '.'));
    facts.push(`EBITDA is ${mln(f.ebitda)}, amortisation ${mln(f.amortization)} and the <strong>net result ${mln(f.net_result)}</strong>` + (num(f.net_result) != null ? (num(f.net_result) < 0 ? ' (loss).' : ' (profit).') : '.'));
    if (num(f.net_debt) != null)
      facts.push(num(f.net_debt) < 0
        ? `The net financial position is positive: <strong>net cash of €${fmt(-num(f.net_debt))} million</strong>.`
        : `<strong>Net debt</strong> is ${mln(f.net_debt)}.`);
    else facts.push('Net debt is not available in the database for this season.');
    facts.push(`Shareholders' equity is ${mln(f.equity)}.`);
  } else {
  facts.push(`Nella stagione ${s} (${perTxt}) ${esc(full)} ha registrato <strong>ricavi totali per ${mln(f.revenue_total)}</strong>.`);
  if (num(f.revenue_broadcast) != null || num(f.revenue_commercial) != null || num(f.revenue_matchday) != null)
    facts.push(`Diritti TV e media ${mln(f.revenue_broadcast)}, ricavi commerciali ${mln(f.revenue_commercial)}, stadio ${mln(f.revenue_matchday)}; proventi dalla cessione di calciatori ${mln(f.player_trading_income)}.`);
  facts.push(`Il <strong>costo del personale</strong> è stato di ${mln(f.wages)}` + (wr ? `, pari al ${fmt(wr.v)}% dei ricavi${wr.calc ? ' (rapporto calcolato da Valore Atteso)' : ''}.` : '.'));
  facts.push(`L'EBITDA è di ${mln(f.ebitda)}, gli ammortamenti di ${mln(f.amortization)} e il <strong>risultato netto di ${mln(f.net_result)}</strong>` + (num(f.net_result) != null ? (num(f.net_result) < 0 ? ' (perdita).' : ' (utile).') : '.'));
  if (num(f.net_debt) != null)
    facts.push(num(f.net_debt) < 0
      ? `La posizione finanziaria netta è positiva: <strong>cassa netta per ${fmt(-num(f.net_debt))} milioni di euro</strong>.`
      : `Il <strong>debito netto</strong> è di ${mln(f.net_debt)}.`);
  else facts.push('Il debito netto non è disponibile nella banca dati per questa stagione.');
  facts.push(`Il patrimonio netto è di ${mln(f.equity)}.`);
  }

  const seasons = fins.map(x => seasonLabel(x.season));
  const table = `<div class="tbl-wrap"><table>
<caption class="note" style="caption-side:bottom;text-align:left;padding-top:6px">${T('Milioni di euro. «n/d» = dato non disponibile nel documento o non ancora verificato: non lo stimiamo.', 'Millions of euros. “n/d” = figure not available in the document or not yet verified: we do not estimate it.')}</caption>
<thead><tr><th scope="col">${T('Voce', 'Item')}</th>${fins.map(x => `<th scope="col">${esc(seasonLabel(x.season))}<br><span style="text-transform:none;letter-spacing:0">${esc(perimetro(x) ? perLabel(perimetro(x)) : 'n/d')}</span></th>`).join('')}</tr></thead>
<tbody>
${ROWS.map(([k, labelIt]) => { const label = EN ? ROWS_EN[k] : labelIt; return `<tr${labelIt.startsWith('di cui') ? ' class="sub"' : ''}><td>${esc(label)}</td>${fins.map(x => `<td>${fmt(x[k])}</td>`).join('')}</tr>`; }).join('\n')}
<tr><td>${T('Costo del personale / ricavi (%)', 'Personnel costs / revenue (%)')}</td>${fins.map(x => { const w = wageRatio(x); return `<td>${w ? fmt(w.v) + (w.calc ? '*' : '') : 'n/d'}</td>`; }).join('')}</tr>
</tbody></table></div>
<p class="note">${T('* Rapporto calcolato da Valore Atteso dividendo il costo del personale per i ricavi totali.', '* Ratio calculated by Valore Atteso by dividing personnel costs by total revenue.')}</p>`;

  const sources = fins.map(x => {
    const d = dateIt(x.source_date);
    return `<div class="src"><p><strong>${esc(seasonLabel(x.season))}:</strong> ${esc(x.source || T('documento non indicato', 'document not stated'))}</p>${d ? `<p class="note">${T('Data del documento indicata in banca dati', 'Document date recorded in the database')}: ${esc(d)}.</p>` : ''}</div>`;
  }).join('\n');

  const ctx = [];
  if (club.owner) ctx.push(`<li>${T('Proprietà', 'Ownership')}: ${esc(club.owner)}</li>`);
  if (club.stadium) ctx.push(`<li>${T('Stadio', 'Stadium')}: ${esc(club.stadium)}${num(club.capacity) ? ' (' + num(club.capacity).toLocaleString(EN ? 'en-GB' : 'it-IT') + T(' posti)', ' seats)') : ''}</li>`);
  if (num(club.founded)) ctx.push(`<li>${T('Anno di fondazione', 'Founded')}: ${num(club.founded)}</li>`);
  if (f.league || club.league) ctx.push(`<li>${T('Campionato nella stagione', 'League in the')} ${s}${T('', ' season')}: ${esc(f.league || club.league)}</li>`);

  // Domande e risposte visibili in pagina (stesse parole del FAQPage JSON-LD).
  const qa = [];
  if (EN) {
    qa.push([`How much revenue did ${name} generate in the ${s} season?`, `According to the ${perTxt} for ${s}, ${full}'s total revenue was ${mln(f.revenue_total)}. Source: ${f.source || 'the club\'s official document'}.`]);
    qa.push([`Did ${name} close the ${s} financial year with a profit or a loss?`, num(f.net_result) == null ? `The ${s} net result is not available in the database.` : `${num(f.net_result) < 0 ? 'A loss' : 'A profit'}: the net result is ${mln(f.net_result)} (${perTxt}).`]);
    qa.push([`What is ${name}'s net debt?`, num(f.net_debt) == null ? `The ${s} net debt is not available in Valore Atteso's database.` : (num(f.net_debt) < 0 ? `At the end of the ${s} season ${name} has net cash of €${fmt(-num(f.net_debt))} million (negative net debt).` : `At the end of the ${s} season ${name}'s net debt is ${mln(f.net_debt)}.`)]);
    qa.push([`How much does ${name} spend on personnel?`, `In ${s} personnel costs were ${mln(f.wages)}` + (wr ? `, ${fmt(wr.v)}% of revenue.` : '.')]);
  } else {
  qa.push([`Quanto ha fatturato ${name} nella stagione ${s}?`, `Secondo il ${perTxt} ${s}, i ricavi totali di ${full} sono stati ${mln(f.revenue_total)}. Fonte: ${f.source || 'documento ufficiale del club'}.`]);
  qa.push([`${name} ha chiuso il bilancio ${s} in utile o in perdita?`, num(f.net_result) == null ? `Il risultato netto ${s} non è disponibile nella banca dati.` : `${num(f.net_result) < 0 ? 'In perdita' : 'In utile'}: il risultato netto è di ${mln(f.net_result)} (${perTxt}).`]);
  qa.push([`Qual è il debito netto di ${name}?`, num(f.net_debt) == null ? `Il debito netto ${s} non è disponibile nella banca dati di Valore Atteso.` : (num(f.net_debt) < 0 ? `A fine stagione ${s} ${name} ha una cassa netta di ${fmt(-num(f.net_debt))} milioni di euro (debito netto negativo).` : `A fine stagione ${s} il debito netto di ${name} è di ${mln(f.net_debt)}.`)]);
  qa.push([`Quanto spende ${name} per il personale?`, `Nel ${s} il costo del personale è stato di ${mln(f.wages)}` + (wr ? `, il ${fmt(wr.v)}% dei ricavi.` : '.')]);
  }

  const base = EN ? '/en/financials/' : '/bilanci/';
  const otherLinks = others.filter(o => o.slug !== club.slug).map(o => `<li><a href="${base}${esc(o.slug)}">${T('Bilancio', 'Financial statements')} ${esc(o.name)}</a></li>`).join('');

  const dataset = {
    '@context': 'https://schema.org',
    '@type': 'Dataset',
    name: T(`Bilancio ${full}: dati principali ${seasons.join(', ')}`, `${full} financial statements: key figures ${seasons.join(', ')}`),
    description: T(`Ricavi, costo del personale, EBITDA, risultato netto, debito netto e patrimonio netto di ${full}, letti dal bilancio ufficiale (${seasons.join(', ')}). Milioni di euro.`, `Revenue, personnel costs, EBITDA, net result, net debt and shareholders' equity of ${full}, read from the official financial statements (${seasons.join(', ')}). Millions of euros.`),
    url,
    inLanguage: EN ? 'en' : 'it',
    isAccessibleForFree: true,
    creator: ORG,
    publisher: ORG,
    dateModified: today,
    keywords: EN ? [`${name} financial statements`, `${name} revenue`, `${name} debt`, 'football club financials', 'Serie A'] : [`bilancio ${name}`, `ricavi ${name}`, `debito ${name}`, 'bilanci club calcio', 'Serie A'],
    spatialCoverage: { '@type': 'Place', name: T('Italia', 'Italy') },
    temporalCoverage: fins.map(x => x.season).join(', '),
    variableMeasured: ROWS.map(r => (EN ? ROWS_EN[r[0]] : r[1])),
    citation: fins.map(x => x.source).filter(Boolean),
    about: { '@type': 'SportsTeam', name: full, sport: T('Calcio', 'Football') },
    usageInfo: SITE + '/mcp#condizioni',
  };
  const faq = {
    '@context': 'https://schema.org', '@type': 'FAQPage',
    mainEntity: qa.map(([q, a]) => ({ '@type': 'Question', name: q, acceptedAnswer: { '@type': 'Answer', text: a } })),
  };
  const crumbs = {
    '@context': 'https://schema.org', '@type': 'BreadcrumbList',
    itemListElement: [
      { '@type': 'ListItem', position: 1, name: 'Valore Atteso', item: SITE + (EN ? '/en/' : '/') },
      { '@type': 'ListItem', position: 2, name: T('Bilanci dei club', 'Club financials'), item: SITE + (EN ? '/en/financials' : '/bilanci') },
      { '@type': 'ListItem', position: 3, name: name, item: url },
    ],
  };

  return head({ title, description, canonical: url }) +
    jsonLd(dataset) + '\n' + jsonLd(faq) + '\n' + jsonLd(crumbs) + '\n</head>\n<body>\n' + HEADER + `
<main id="contenuto">
<div class="wrap">
<nav class="crumbs" aria-label="Percorso"><a href="/">Valore Atteso</a> / <a href="/bilanci">Bilanci dei club</a> / ${esc(name)}</nav>
<div class="kicker">${T('Bilancio', 'Financial statements')} ${esc(s)} · ${esc(per ? perLabel(per) : T('perimetro n/d', 'perimeter n/a'))}</div>
<h1>${EN ? `${esc(name)} financial statements ${esc(s)}: key figures` : `Bilancio ${esc(name)} ${esc(s)}: i numeri principali`}</h1>
<p class="lead">${facts.join(' ')}</p>

<h2>I conti in tabella</h2>
${table}

<h2>Fonte</h2>
${sources}
<p class="note">${T('I numeri sono elaborazioni di Valore Atteso sul documento indicato: fa fede il documento originale. ', 'The figures are Valore Atteso\'s calculations on the document indicated: the original document prevails. ')}${per === 'separato' ? T('Questo è il bilancio della sola società (separato): non va confrontato direttamente con i bilanci consolidati di altri club. ', 'These are the accounts of the company alone (separate): they should not be compared directly with the consolidated accounts of other clubs. ') : per === 'consolidato' ? T('Questo è il bilancio consolidato del gruppo: il confronto con club che pubblicano solo il bilancio separato va fatto con cautela. ', 'These are the consolidated accounts of the group: comparison with clubs that publish only separate accounts should be made with caution. ') : ''}${T('Pagina aggiornata il', 'Page updated on')} ${esc(dateIt(today))}. ${T('Se trovi un errore scrivi a', 'If you find an error, write to')} <a href="mailto:info@valoreatteso.com">info@valoreatteso.com</a>.</p>

${ctx.length ? `<h2>Il club</h2>\n<ul>${ctx.join('')}</ul>` : ''}

<h2>Domande frequenti</h2>
${qa.map(([q, a]) => `<h3>${esc(q)}</h3>\n<p>${esc(a)}</p>`).join('\n')}

<h2>Per citare questi dati</h2>
<p>${EN ? `Valore Atteso, “${esc(name)} financial statements ${esc(s)}”, calculation on the club's official document,` : `Valore Atteso, «Bilancio ${esc(name)} ${esc(s)}», elaborazione sul documento ufficiale del club,`} <a href="${url}">${url.replace('https://', '')}</a>.</p>

<h2>Altri bilanci</h2>
<ul class="clubs">${otherLinks}</ul>
<p>Confronta i club su ogni voce in <a href="/club-intelligence">Club Intelligence</a> o vedi <a href="/bilanci">tutti i bilanci</a>.</p>
${CTA}
</div>
</main>

` + FOOTER;
}

// ---------- indice /bilanci ----------

function indexPage(rows, today) {
  const url = SITE + (EN ? '/en/financials' : '/bilanci');
  const title = T('Bilanci dei club di calcio italiani: ricavi, perdite e debito | Valore Atteso', 'Italian football clubs\' financial statements: revenue, losses and debt | Valore Atteso');
  const description = T(`I bilanci ufficiali di ${rows.length} club italiani in una tabella: ricavi, costo del personale, risultato netto e debito netto, con documento di origine e perimetro.`, `The official financial statements of ${rows.length} Italian clubs in one table: revenue, personnel costs, net result and net debt, with source document and perimeter.`);
  const sorted = rows.slice().sort((a, b) => (num(b.f.revenue_total) || 0) - (num(a.f.revenue_total) || 0));
  const seasons = [...new Set(rows.map(r => seasonLabel(r.f.season)))];
  const table = `<div class="tbl-wrap"><table>
<caption class="note" style="caption-side:bottom;text-align:left;padding-top:6px">${T('Milioni di euro, ultima stagione con bilancio verificato per ogni club, ordinati per ricavi. «n/d» = non disponibile.', 'Millions of euros, latest season with verified accounts for each club, ordered by revenue. “n/d” = not available.')}</caption>
<thead><tr><th scope="col">Club</th><th scope="col">${T('Stagione', 'Season')}</th><th scope="col">${T('Perimetro', 'Perimeter')}</th><th scope="col">${T('Ricavi', 'Revenue')}</th><th scope="col">${T('Personale', 'Personnel')}</th><th scope="col">${T('Risultato netto', 'Net result')}</th><th scope="col">${T('Debito netto', 'Net debt')}</th></tr></thead>
<tbody>
${sorted.map(r => `<tr><td><a href="${EN ? '/en/financials/' : '/bilanci/'}${esc(r.club.slug)}">${esc(r.club.name)}</a></td><td>${esc(seasonLabel(r.f.season))}</td><td>${esc(perimetro(r.f) ? perLabel(perimetro(r.f)) : 'n/d')}</td><td>${fmt(r.f.revenue_total)}</td><td>${fmt(r.f.wages)}</td><td>${fmt(r.f.net_result)}</td><td>${fmt(r.f.net_debt)}</td></tr>`).join('\n')}
</tbody></table></div>`;
  const dataset = {
    '@context': 'https://schema.org', '@type': 'Dataset',
    name: T('Bilanci dei club di calcio italiani (Valore Atteso)', 'Financial statements of Italian football clubs (Valore Atteso)'),
    description: T('Voci principali dei bilanci ufficiali dei club di calcio italiani (ricavi, costo del personale, EBITDA, risultato netto, debito netto, patrimonio netto), con documento di origine e perimetro (consolidato o separato). Solo valori verificati; un dato mancante non viene stimato.', 'Main items of the official financial statements of Italian football clubs (revenue, personnel costs, EBITDA, net result, net debt, shareholders\' equity), with source document and perimeter (consolidated or separate). Verified values only; a missing figure is never estimated.'),
    url, inLanguage: EN ? 'en' : 'it', isAccessibleForFree: true, creator: ORG, publisher: ORG, dateModified: today,
    keywords: EN ? ['Serie A financial statements', 'Italian football club financials', 'football club revenue', 'football club debt', 'player trading'] : ['bilanci Serie A', 'bilanci club calcio italiani', 'ricavi club calcio', 'debito club calcio', 'player trading'],
    spatialCoverage: { '@type': 'Place', name: T('Italia', 'Italy') },
    temporalCoverage: [...new Set(rows.map(r => r.f.season))].join(', '),
    variableMeasured: ROWS.map(r => (EN ? ROWS_EN[r[0]] : r[1])),
    usageInfo: SITE + '/mcp#condizioni',
    hasPart: rows.map(r => ({ '@type': 'Dataset', name: T('Bilancio ', 'Financial statements ') + (r.club.full_name || r.club.name), description: datasetDesc(), creator: DATASET_CREATOR, url: SITE + (EN ? '/en/financials/' : '/bilanci/') + r.club.slug })),
    distribution: [{ '@type': 'DataDownload', name: 'Server MCP (Streamable HTTP)', contentUrl: SITE + '/api/mcp', encodingFormat: 'application/json' }],
  };
  return head({ title, description, canonical: url }) + jsonLd(dataset) + '\n</head>\n<body>\n' + HEADER + `
<main id="contenuto">
<div class="wrap">
<nav class="crumbs" aria-label="Percorso"><a href="/">Valore Atteso</a> / Bilanci dei club</nav>
<div class="kicker">Banca dati · ${esc(seasons.join(', '))}</div>
<h1>I bilanci dei club di calcio italiani</h1>
<p class="lead">${T(`Ricavi, costo del personale, risultato netto e debito netto di ${rows.length} club, letti dai bilanci ufficiali e controllati uno per uno. Per ogni club indichiamo il documento di origine e se il bilancio è consolidato (gruppo) o separato (sola società). Un valore che non abbiamo verificato non compare, e un dato che manca non viene stimato.`, `Revenue, personnel costs, net result and net debt of ${rows.length} clubs, read from the official financial statements and checked one by one. For each club we indicate the source document and whether the accounts are consolidated (group) or separate (the company alone). A value we have not verified does not appear, and a missing figure is never estimated.`)}</p>

<h2>La tabella</h2>
${table}
<p class="note">${T('Attenzione: consolidato e separato non sono direttamente confrontabili. Il debito netto negativo indica una cassa netta. Pagina aggiornata il', 'Note: consolidated and separate accounts are not directly comparable. Negative net debt means net cash. Page updated on')} ${esc(dateIt(today))}.</p>

<h2>Le schede per club</h2>
<ul class="clubs">${rows.map(r => `<li><a href="${EN ? '/en/financials/' : '/bilanci/'}${esc(r.club.slug)}">${T('Bilancio', 'Financial statements')} ${esc(r.club.name)}</a></li>`).join('')}</ul>
<p>Lo stesso archivio, interattivo e con i confronti tra club, è in <a href="/club-intelligence">Club Intelligence</a>. Il metodo è spiegato in <a href="/come-lavoriamo">Come lavoriamo</a>.</p>
${CTA}
</div>
</main>

` + FOOTER;
}

// ---------- blocchi tra marcatori ----------

function replaceBlock(file, start, end, content) {
  const p = path.join(ROOT, file);
  if (!fs.existsSync(p)) return false;
  const src = fs.readFileSync(p, 'utf8');
  const a = src.indexOf(start), b = src.indexOf(end);
  if (a < 0 || b < a) { console.warn(`[generate-club-pages] marcatori assenti in ${file}: blocco non scritto`); return false; }
  const out = src.slice(0, a + start.length) + '\n' + content + '\n' + src.slice(b);
  if (out !== src) fs.writeFileSync(p, out);
  return true;
}

// ---------- main ----------

async function main() {
  const { clubs, fins } = await loadData();
  const today = new Date().toISOString().slice(0, 10);
  const rows = [];
  for (const club of clubs) {
    const own = (fins || []).filter(x => x.club_id === club.id && x.verified === true && num(x.revenue_total) != null)
      .sort((a, b) => String(b.season).localeCompare(String(a.season)));
    if (!own.length) continue; // senza bilancio verificato nessuna pagina: niente pagine vuote
    rows.push({ club, fins: own, f: own[0] });
  }
  if (!rows.length) throw new Error('Nessun bilancio verificato letto: non scrivo nulla.');

  fs.mkdirSync(OUT_DIR, { recursive: true });
  fs.mkdirSync(OUT_DIR_EN, { recursive: true });
  const keep = new Set();
  const hasEn = new Set(rows.map(r => '/en/financials/' + r.club.slug).concat('/en/financials'));
  const dict = loadDict('bilanci');
  // Pagina inglese: stessi dati e frasi inglesi del generatore, testi fissi (intestazione, piè di pagina, titoli) dal dizionario.
  const toEn = (html, itUrl, enUrl) => decorateEn(translateHtml(html, dict, { has: hasEn }).html, itUrl, enUrl);
  const allClubs = rows.map(x => x.club);
  for (const r of rows) {
    const file = r.club.slug + '.html';
    keep.add(file);
    EN = false;
    const itPage = clubPage(r.club, r.fins, allClubs, today);
    fs.writeFileSync(path.join(OUT_DIR, file), decorateIt(itPage, '/bilanci/' + r.club.slug, '/en/financials/' + r.club.slug));
    EN = true;
    const enPage = clubPage(r.club, r.fins, allClubs, today);
    fs.writeFileSync(path.join(OUT_DIR_EN, file), toEn(enPage, '/bilanci/' + r.club.slug, '/en/financials/' + r.club.slug));
    EN = false;
  }
  // L'indice è bilanci.html in radice (/bilanci con cleanUrls), le schede in bilanci/ (/bilanci/<slug>); in inglese en/financials.html e en/financials/<slug>.
  EN = false;
  fs.writeFileSync(path.join(ROOT, 'bilanci.html'), decorateIt(indexPage(rows, today), '/bilanci', '/en/financials'));
  EN = true;
  fs.writeFileSync(path.join(ROOT, 'en', 'financials.html'), toEn(indexPage(rows, today), '/bilanci', '/en/financials'));
  EN = false;
  // Un club che perde il bilancio verificato perde anche la pagina.
  for (const f of fs.readdirSync(OUT_DIR)) if (f.endsWith('.html') && !keep.has(f)) fs.unlinkSync(path.join(OUT_DIR, f));
  for (const f of fs.readdirSync(OUT_DIR_EN)) if (f.endsWith('.html') && !keep.has(f)) fs.unlinkSync(path.join(OUT_DIR_EN, f));

  const llms = rows.map(r => `- [Bilancio ${r.club.name} ${seasonLabel(r.f.season)}](${SITE}/bilanci/${r.club.slug}): ricavi ${fmt(r.f.revenue_total)} mln €, risultato netto ${fmt(r.f.net_result)} mln €, ${perimetro(r.f) || 'perimetro n/d'}.`).join('\n');
  replaceBlock('llms.txt', '<!-- va:bilanci:start -->', '<!-- va:bilanci:end -->', llms);

  const ciLinks = `<p class="ci-text-links">Versione testuale dei bilanci: ${rows.map(r => `<a href="/bilanci/${esc(r.club.slug)}">${esc(r.club.name)}</a>`).join(' · ')} · <a href="/bilanci">tutti i club</a>.</p>`;
  replaceBlock('club-intelligence.html', '<!-- va:bilanci-links:start -->', '<!-- va:bilanci-links:end -->', ciLinks);
  const ciLd = jsonLd({
    '@context': 'https://schema.org', '@type': 'Dataset',
    name: 'Club Intelligence: bilanci dei club di calcio italiani',
    description: 'Strumento interattivo di Valore Atteso con i bilanci ufficiali dei club di calcio italiani: ricavi, costi, player trading, debito netto. Versione testuale per club su /bilanci.',
    url: SITE + '/club-intelligence', inLanguage: 'it', isAccessibleForFree: true, creator: ORG, publisher: ORG, dateModified: today,
    isBasedOn: SITE + '/bilanci', usageInfo: SITE + '/mcp#condizioni',
  });
  replaceBlock('club-intelligence.html', '<!-- va:bilanci-ld:start -->', '<!-- va:bilanci-ld:end -->', ciLd);

  console.log(`[generate-club-pages] ${rows.length} pagine club + indice in bilanci/ (${rows.map(r => r.club.slug).join(', ')})`);
}

if (require.main === module) main().catch(e => { console.error('[generate-club-pages]', e.message); process.exit(1); });
module.exports = { perimetro, wageRatio, fmt };
