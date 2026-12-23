// Selettore di lingua e hreflang sulle pagine italiane (idempotente), e il suo inverso sulle pagine inglesi.
// Il selettore è sempre un link normale (nessun cambio di lingua automatico): chi sceglie, sceglie.
'use strict';
const { SITE } = require('./pages');
const { setAlternates } = require('./translate-html');

const attr = (href, lang, label) => ` data-va-lang href="${href}" hreflang="${lang}" lang="${lang}" title="${label}" aria-label="${label}"`;

function removeSwitches(html) {
  return html
    .replace(/<a[^>]*\sdata-va-lang[^>]*>[^<]*<\/a>/g, '')
    .replace(/<span class="va-lang-pair">([\s\S]*?)<\/span>/g, '$1');
}

// to: 'en' (pagina italiana che offre l'inglese) o 'it' (pagina inglese che rimanda all'italiano)
function addSwitches(html, targetUrl, to) {
  html = removeSwitches(html);
  if (!targetUrl) return html;
  const short = to === 'en' ? 'EN' : 'IT';
  const long = to === 'en' ? 'English' : 'Italiano';
  const label = to === 'en' ? 'Read this page in English' : 'Leggi questa pagina in italiano';
  // header standard e glossario: prima del pulsante di iscrizione
  html = html.replace(/(<a class="nav-cta)/, `<a class="nav-link nav-lang"${attr(targetUrl, to, label)}>${short}</a>$1`);
  // menu mobile
  html = html.replace(/(<a class="mob-cta)/, `<a${attr(targetUrl, to, label)} onclick="closeMenu()">${long}</a>$1`);
  // pagine legali: accanto al link «torna alla home»
  html = html.replace(/(<a class="nav-back" href="[^"]*">[^<]*<\/a>)/, `<span class="va-lang-pair" style="display:inline-flex;align-items:center;gap:20px">$1<a class="nav-back"${attr(targetUrl, to, label)}>${long}</a></span>`);
  // cookie policy e disclaimer: sotto il link «torna alla homepage»
  html = html.replace(/(<p><a href="\/(?:en\/)?">[^<]*<\/a><\/p>)/, `$1\n<p><a${attr(targetUrl, to, label)}>${long}</a></p>`);
  // Club Intelligence: sotto la barra laterale
  html = html.replace(/(<div class="side-foot" id="foot"><\/div>)/, `$1\n    <a class="side-lang"${attr(targetUrl, to, label)}>${long}</a>`);
  return html;
}

// Pagina italiana: hreflang reciproci e selettore verso l'inglese.
function decorateIt(html, itUrl, enUrl) {
  html = setAlternates(html, itUrl, enUrl);
  return addSwitches(html, enUrl, 'en');
}
// Pagina inglese (già tradotta): il selettore porta all'italiano.
function decorateEn(html, itUrl, enUrl) {
  html = setAlternates(html, itUrl, enUrl);
  return addSwitches(html, itUrl, 'it');
}

module.exports = { decorateIt, decorateEn, addSwitches, removeSwitches };
