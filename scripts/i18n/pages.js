// Mappa delle pagine italiane e delle loro versioni inglesi sotto /en/.
// Un solo posto per gli indirizzi: lo usano build-en.js (traduzione e link), il generatore delle edizioni,
// il sitemap e i controlli (qa-en.js).
'use strict';

const SITE = 'https://www.valoreatteso.com';

// file italiano (radice del repository) -> pagina inglese
const PAGES = [
  { it: 'index.html',            itUrl: '/',                   en: 'en/index.html',            enUrl: '/en/',               dict: 'index' },
  { it: 'about.html',            itUrl: '/about',              en: 'en/about.html',            enUrl: '/en/about',          dict: 'about' },
  { it: 'sponsor.html',          itUrl: '/sponsor',            en: 'en/sponsor.html',          enUrl: '/en/sponsor',        dict: 'sponsor' },
  { it: 'iscriviti.html',        itUrl: '/iscriviti',          en: 'en/subscribe.html',        enUrl: '/en/subscribe',      dict: 'iscriviti', noindex: true },
  { it: 'come-lavoriamo.html',   itUrl: '/come-lavoriamo',     en: 'en/how-we-work.html',      enUrl: '/en/how-we-work',    dict: 'come-lavoriamo' },
  { it: 'archivio.html',         itUrl: '/archivio',           en: 'en/archive.html',          enUrl: '/en/archive',        dict: 'archivio' },
  { it: 'glossario.html',        itUrl: '/glossario',          en: 'en/glossary.html',         enUrl: '/en/glossary',       dict: 'glossario' },
  { it: 'confronto.html',        itUrl: '/confronto',          en: 'en/compare.html',          enUrl: '/en/compare',        dict: 'confronto' },
  { it: 'club-intelligence.html',itUrl: '/club-intelligence',  en: 'en/club-intelligence.html',enUrl: '/en/club-intelligence', dict: 'club-intelligence' },
  { it: 'bilanci.html',          itUrl: '/bilanci',            en: 'en/financials.html',       enUrl: '/en/financials',     dict: 'bilanci', generated: true },
  { it: 'privacy.html',          itUrl: '/privacy',            en: 'en/privacy.html',          enUrl: '/en/privacy',        dict: 'privacy' },
  { it: 'cookie-policy.html',    itUrl: '/cookie-policy',      en: 'en/cookie-policy.html',    enUrl: '/en/cookie-policy',  dict: 'cookie-policy' },
  { it: 'disclaimer.html',       itUrl: '/disclaimer',         en: 'en/disclaimer.html',       enUrl: '/en/disclaimer',     dict: 'disclaimer' },
];

// Le pagine bilanci/<club> e edizione-N hanno indirizzi regolari.
const clubEn = slug => ({ it: 'bilanci/' + slug + '.html', itUrl: '/bilanci/' + slug, en: 'en/financials/' + slug + '.html', enUrl: '/en/financials/' + slug, dict: 'bilanci-club' });
const editionEn = num => {
  const n = parseInt(num, 10);
  return { it: 'edizione-' + n + '.html', itUrl: '/edizione-' + n, en: 'en/edition-' + n + '.html', enUrl: '/en/edition-' + n, dict: 'edizione' };
};

// Indirizzo italiano (con eventuale #ancora o ?query) -> indirizzo inglese, se la pagina ha una versione.
// `has` = insieme degli indirizzi inglesi che esistono davvero (le edizioni tradotte, i club).
function enHref(href, has) {
  const m = /^([^#?]*)([?#].*)?$/.exec(href);
  const p = m[1].replace(/\/$/, '') || '/', rest = m[2] || '';
  if (p === '/') return '/en/' + rest;
  const hit = PAGES.find(x => x.itUrl === p);
  if (hit) return hit.enUrl + rest;
  let r;
  if ((r = /^\/bilanci\/([a-z0-9-]+)$/.exec(p))) { const u = '/en/financials/' + r[1]; return (!has || has.has(u)) ? u + rest : href; }
  if ((r = /^\/edizione-0*(\d+)$/.exec(p))) { const u = '/en/edition-' + parseInt(r[1], 10); return (!has || has.has(u)) ? u + rest : href; }
  return href;
}

module.exports = { SITE, PAGES, clubEn, editionEn, enHref };
