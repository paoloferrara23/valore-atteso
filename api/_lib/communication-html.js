// api/_lib/communication-html.js — Email di comunicazione con immagine (auguri, annunci grafici).
// Funzioni pure, nessuna dipendenza: le usano api/_lib/send-utils.js (Control Room → Comunicazioni) e
// scripts/send-comunicazione-test.js (invio di prova a info@).
// L'immagine deve stare sul sito (https://www.valoreatteso.com/...): niente immagini di terzi.
'use strict';

const SITE = 'https://www.valoreatteso.com';
const esc = s => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

// Solo immagini ospitate dal sito, con percorso semplice (lettere, cifre, - _ . /) e estensione di immagine.
function imageUrlOk(url) {
  return typeof url === 'string' && /^https:\/\/www\.valoreatteso\.com\/[A-Za-z0-9\-_./]+\.(png|jpe?g|gif|webp)$/i.test(url) && !url.includes('..');
}

// opts: { subject, imageUrl, imageAlt, body, linkUrl, test }. `{{EMAIL}}` va sostituito per destinatario (come nelle edizioni).
function buildImageEmail(opts) {
  const { subject, imageUrl, imageAlt, body, test } = opts;
  if (!imageUrlOk(imageUrl)) throw new Error('image_url non valido: serve un indirizzo https://www.valoreatteso.com/... che finisce in .png, .jpg, .gif o .webp');
  const link = SITE + '/?utm_source=email&utm_medium=comunicazione&utm_campaign=auguri';
  const alt = String(imageAlt || subject || 'Valore Atteso').trim();
  const text = body ? `<tr><td style="padding:22px 28px 6px;font-family:Georgia,serif;font-size:16px;line-height:1.7;color:#2B2824;white-space:pre-wrap">${esc(body)}</td></tr>` : '';
  const html = `<!DOCTYPE html><html lang="it"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1.0"><meta name="color-scheme" content="light"><title>${esc(subject)}</title></head>
<body style="margin:0;padding:0;background:#E7DFD2;">
<div style="display:none;max-height:0;overflow:hidden;opacity:0;color:transparent">${esc(alt)}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:#E7DFD2;"><tr><td align="center" style="padding:24px 12px;">
<table role="presentation" width="600" cellpadding="0" cellspacing="0" border="0" style="width:600px;max-width:100%;background:#F3EFE6;">
<tr><td style="padding:0;line-height:0;font-size:0;"><a href="${link}" style="text-decoration:none;"><img src="${imageUrl}" width="600" alt="${esc(alt)}" style="display:block;width:100%;max-width:600px;height:auto;border:0;"></a></td></tr>
${text}
<tr><td style="padding:22px 28px 26px;font-family:'Courier New',monospace;font-size:11px;line-height:1.8;color:#6B665E;text-align:center;">
${test ? 'TEST EMAIL, non inviata agli iscritti.<br>' : ''}Hai ricevuto questa email perché sei iscritto a Valore Atteso.<br>
Per cancellarti <a href="${SITE}/cancella?email={{EMAIL}}" style="color:#4F545F;">clicca qui</a>. Scrivici a <a href="mailto:info@valoreatteso.com" style="color:#4F545F;">info@valoreatteso.com</a>.<br>
<a href="${SITE}/privacy" style="color:#4F545F;">Informativa privacy</a>
</td></tr>
</table></td></tr></table>
</body></html>`;
  const plain = `${alt}\n\n${body ? body + '\n\n' : ''}${SITE}\n\n${test ? 'TEST EMAIL, non inviata agli iscritti.\n' : ''}Hai ricevuto questa email perché sei iscritto a Valore Atteso.\nPer cancellarti: ${SITE}/cancella?email={{EMAIL}}\nInformativa privacy: ${SITE}/privacy\n`;
  return { html, text: plain };
}

// Sostituisce {{EMAIL}} con l'indirizzo del destinatario (codificato nei link).
const fill = (s, email) => String(s).split('{{EMAIL}}').join(encodeURIComponent(email));

module.exports = { buildImageEmail, imageUrlOk, fill, SITE };
