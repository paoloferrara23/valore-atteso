// Traduzione di una pagina HTML con un dizionario (italiano -> inglese).
//  - nodi di testo (spazi normalizzati) e attributi visibili (alt, title, aria-label, placeholder, content dei meta);
//  - sostituzioni «raw» di frammenti di HTML o di script (stringhe JS) quando il testo contiene tag o sta in uno <script>;
//  - date in <time datetime>, link interni verso le pagine inglesi, lang, canonical, hreflang.
// Le voci che mancano nel dizionario si restituiscono in `missing`: la pagina resta in italiano in quel punto e
// qa-en.js fallisce, così nessun testo italiano passa per sbaglio.
'use strict';
const { SITE, enHref } = require('./pages');

const norm = s => String(s).replace(/\s+/g, ' ').trim();
const HAS_LETTERS = /[A-Za-zÀ-ÿ]/;
const ATTRS = ['alt', 'title', 'aria-label', 'placeholder', 'data-label', 'data-tip'];
const META_KEYS = /^(description|og:title|og:description|og:image:alt|twitter:title|twitter:description|twitter:image:alt)$/;
const MONTHS_EN = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

function lookup(dict, s) {
  const k = norm(s);
  if (Object.prototype.hasOwnProperty.call(dict.text, k)) return dict.text[k];
  // Testi che restano come sono (nomi propri, sigle, numeri con unità): elenco `keep` del dizionario.
  if (dict.keepSet && dict.keepSet.has(k)) return k;
  // Modelli con numeri (es. «ultime 8 edizioni»): dict.patterns = [[regex, sostituzione con $1], ...]
  if (dict.patterns) for (const [re, rep] of dict.patterns) { const r = new RegExp(re); if (r.test(k)) return k.replace(r, rep); }
  return undefined;
}

function translateHtml(html, dict, opts = {}) {
  const missing = [];
  if (dict.keep && !dict.keepSet) dict.keepSet = new Set(dict.keep.map(norm));
  const miss = s => { const k = norm(s); if (HAS_LETTERS.test(k) && !missing.includes(k)) missing.push(k); };
  const has = opts.has || null;

  // 1) sostituzioni raw (più lunghe prima)
  const raw = Object.keys(dict.raw || {}).sort((a, b) => b.length - a.length);
  for (const k of raw) { if (html.includes(k)) html = html.split(k).join(dict.raw[k]); }

  // 1b) stringhe dentro gli <script> della pagina (coppie [vecchio, nuovo] in ordine), per l'interfaccia scritta in JavaScript
  if (dict.script && dict.script.length) {
    html = html.replace(/(<script(?![^>]*\bsrc=)(?![^>]*type="application\/ld\+json")[^>]*>)([\s\S]*?)(<\/script>)/gi, (all, open, body, close) => {
      for (const [from, to] of dict.script) { if (body.includes(from)) body = body.split(from).join(to); }
      return open + body + close;
    });
  }

  // 2) nodi di testo e attributi, fuori da <script> e <style>
  const re = /<(script|style)\b[\s\S]*?<\/\1>|<!--[\s\S]*?-->|<[^>]+>|[^<]+/gi;
  html = html.replace(re, tok => {
    if (tok[0] !== '<') {
      if (!HAS_LETTERS.test(tok)) return tok;
      const t = lookup(dict, tok);
      if (t === undefined) { miss(tok); return tok; }
      const lead = /^\s*/.exec(tok)[0], trail = /\s*$/.exec(tok)[0];
      return lead + t + trail;
    }
    if (/^<(script|style)\b/i.test(tok) || tok.startsWith('<!--')) return tok;
    // tag: attributi traducibili
    return tok.replace(/\s([a-zA-Z:-]+)="([^"]*)"/g, (all, name, val) => {
      const isMeta = name === 'content' && META_KEYS.test((/(?:name|property)="([^"]+)"/.exec(tok) || [])[1] || '');
      if (!ATTRS.includes(name) && !isMeta) return all;
      if (!HAS_LETTERS.test(val)) return all;
      const dec = val.replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;/g, "'");
      const t = lookup(dict, dec);
      if (t === undefined) { if (name === 'title' && /^<(?:html|link)/.test(tok)) return all; miss(dec); return all; }
      return ' ' + name + '="' + t.replace(/&/g, '&amp;').replace(/"/g, '&quot;') + '"';
    });
  });

  // 3) date: <time datetime="2026-12-01">1 dic 2026</time> -> 1 Dec 2026
  html = html.replace(/<time datetime="(\d{4})-(\d{2})-(\d{2})"([^>]*)>[^<]*<\/time>/g,
    (all, y, m, d, rest) => '<time datetime="' + y + '-' + m + '-' + d + '"' + rest + '>' + parseInt(d, 10) + ' ' + MONTHS_EN[parseInt(m, 10) - 1] + ' ' + y + '</time>');

  // 4) link interni verso le pagine inglesi
  html = html.replace(/(<a\b[^>]*?\shref=")([^"]+)(")/g, (all, a, href, c) => {
    if (!href.startsWith('/') || href.startsWith('//')) return all;
    return a + enHref(href, has) + c;
  });
  return { html, missing };
}

// lang, canonical, og:url, og:locale e hreflang di una pagina inglese.
function localizeHead(html, page) {
  const enAbs = SITE + page.enUrl, itAbs = SITE + page.itUrl;
  html = html.replace(/<html lang="it"/, '<html lang="en"');
  html = html.replace(/<link rel="canonical" href="[^"]*">/, '<link rel="canonical" href="' + enAbs + '">');
  html = html.replace(/<meta property="og:url" content="[^"]*">/, '<meta property="og:url" content="' + enAbs + '">');
  html = html.replace(/<meta property="og:locale" content="it_IT">/, '<meta property="og:locale" content="en_GB">');
  html = html.replace(/"inLanguage":"it"/g, '"inLanguage":"en"').replace(/inLanguage: 'it'/g, "inLanguage: 'en'");
  html = html.replace(/("@id":")https:\/\/www\.valoreatteso\.com[^"]*(")/g, (a, p, q) => a); // @id resta quello della pagina
  // dati strutturati: l'indirizzo della pagina stessa diventa quello inglese
  html = html.split('"url":"' + itAbs + '"').join('"url":"' + enAbs + '"');
  html = setAlternates(html, page.itUrl, page.enUrl);
  return html;
}

// <link rel="alternate" hreflang> reciproci, dopo il canonical. Idempotente.
function setAlternates(html, itUrl, enUrl) {
  html = html.replace(/\n?<link rel="alternate" hreflang="[^"]*" href="[^"]*">/g, '');
  if (!enUrl) return html;
  const tags = '\n<link rel="alternate" hreflang="it" href="' + SITE + itUrl + '">'
    + '\n<link rel="alternate" hreflang="en" href="' + SITE + enUrl + '">'
    + '\n<link rel="alternate" hreflang="x-default" href="' + SITE + itUrl + '">';
  return html.replace(/(<link rel="canonical" href="[^"]*">)/, '$1' + tags);
}

module.exports = { translateHtml, localizeHead, setAlternates, norm };
