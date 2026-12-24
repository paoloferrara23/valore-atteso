// scripts/send-comunicazione-test.js — invio di PROVA di una comunicazione con immagine, a un solo indirizzo fisso.
// Uso (GitHub Actions "Test comunicazione con immagine"): node scripts/send-comunicazione-test.js "<oggetto>" "<url immagine>" "<testo alternativo>"
// Stesso HTML che la Control Room manda agli iscritti (api/_lib/communication-html.js), via Resend dal mittente di sempre.
// Destinatario scritto qui e non configurabile: nessuna lista, nessun iscritto.
'use strict';
const { buildImageEmail, fill } = require('../api/_lib/communication-html');

const TEST_TO = 'info@valoreatteso.com';
const FROM = 'Valore Atteso <info@valoreatteso.com>';

(async () => {
  const key = process.env.RESEND_KEY;
  if (!key) throw new Error('RESEND_KEY mancante');
  const [subject, imageUrl, imageAlt] = process.argv.slice(2);
  if (!subject || !imageUrl) throw new Error('Uso: send-comunicazione-test.js "<oggetto>" "<url immagine>" "<testo alternativo>"');
  // L'immagine deve già essere online: si controlla prima di inviare.
  const head = await fetch(imageUrl, { method: 'HEAD' });
  if (!head.ok) throw new Error(`Immagine non raggiungibile (${head.status}): ${imageUrl}`);
  const m = buildImageEmail({ subject, imageUrl, imageAlt, test: true });
  const r = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: 'Bearer ' + key, 'Content-Type': 'application/json' },
    body: JSON.stringify({ from: FROM, to: TEST_TO, subject: '[TEST] ' + subject, html: fill(m.html, TEST_TO), text: fill(m.text, TEST_TO) }),
  });
  const body = await r.text();
  if (!r.ok) throw new Error(`Resend ${r.status}: ${body.slice(0, 300)}`);
  console.log(`Inviata a ${TEST_TO}: "[TEST] ${subject}" · immagine ${imageUrl} (${head.headers.get('content-length') || '?'} byte) · Resend ${body.slice(0, 100)}`);
})().catch(e => { console.error(e.message); process.exit(1); });
