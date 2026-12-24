// scripts/send-comunicazione-test.js — invio di PROVA di una comunicazione con immagine, a un solo indirizzo fisso.
// Uso (GitHub Actions "Test comunicazione con immagine"): node scripts/send-comunicazione-test.js "<oggetto>" "<url immagine>" "<testo alternativo>"
// Stesso HTML che la Control Room manda agli iscritti (api/_lib/communication-html.js), via Resend dal mittente di sempre.
// Destinatario scritto qui e non configurabile: nessuna lista, nessun iscritto.
'use strict';
const { buildImageEmail, fill } = require('../api/_lib/communication-html');

const TEST_TO = 'info@valoreatteso.com';
const FROM = 'Valore Atteso <info@valoreatteso.com>';

(async () => {
  const resendKey = process.env.RESEND_KEY, brevoKey = process.env.BREVO_KEY;
  if (!resendKey && !brevoKey) throw new Error('RESEND_KEY e BREVO_KEY mancanti');
  const [subject, imageUrl, imageAlt] = process.argv.slice(2);
  if (!subject || !imageUrl) throw new Error('Uso: send-comunicazione-test.js "<oggetto>" "<url immagine>" "<testo alternativo>"');
  // L'immagine deve già essere online: si controlla prima di inviare.
  const head = await fetch(imageUrl, { method: 'HEAD' });
  if (!head.ok) throw new Error(`Immagine non raggiungibile (${head.status}): ${imageUrl}`);
  const m = buildImageEmail({ subject, imageUrl, imageAlt, test: true });
  const html = fill(m.html, TEST_TO), text = fill(m.text, TEST_TO), subj = '[TEST] ' + subject;
  const info = `immagine ${imageUrl} (${head.headers.get('content-length') || '?'} byte)`;
  // Come in produzione: Resend. Se la chiave del segreto GitHub non è valida (401), ripiego su Brevo, come il test delle edizioni.
  if (resendKey) {
    const r = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: 'Bearer ' + resendKey, 'Content-Type': 'application/json' },
      body: JSON.stringify({ from: FROM, to: TEST_TO, subject: subj, html, text }),
    });
    const body = await r.text();
    if (r.ok) { console.log(`Inviata con Resend a ${TEST_TO}: "${subj}" · ${info} · ${body.slice(0, 100)}`); return; }
    console.warn(`Resend ${r.status}: ${body.slice(0, 200)}`);
    if (!brevoKey) throw new Error('Resend ha rifiutato l\'invio e BREVO_KEY non c\'è');
  }
  const r2 = await fetch('https://api.brevo.com/v3/smtp/email', {
    method: 'POST',
    headers: { 'api-key': brevoKey, 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify({ sender: { name: 'Valore Atteso', email: 'info@valoreatteso.com' }, to: [{ email: TEST_TO }], subject: subj, htmlContent: html, textContent: text, tags: ['test-comunicazione'] }),
  });
  const body2 = await r2.text();
  if (!r2.ok) throw new Error(`Brevo ${r2.status}: ${body2.slice(0, 300)}`);
  console.log(`Inviata con Brevo (ripiego) a ${TEST_TO}: "${subj}" · ${info} · ${body2.slice(0, 100)}`);
})().catch(e => { console.error(e.message); process.exit(1); });
