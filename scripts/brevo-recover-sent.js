#!/usr/bin/env node
// Recupera da Brevo (Transactional → Logs, via API) gli indirizzi a cui una comunicazione è già stata
// accettata, e li registra in agent_runs (agente send-communication, data.sent_emails) così che il
// prossimo invio dalla Control Room li salti e non mandi doppioni.
// Non stampa mai gli indirizzi: solo i conteggi. Uso (da workflow brevo-recupera-invii):
//   BREVO_KEY=... node scripts/brevo-recover-sent.js "<oggetto>" <AAAA-MM-GG> <true|false>
// Il terzo argomento è "salva": con false si vedono solo i conteggi, senza scrivere nulla.
'use strict';

const [subject, date, salva] = process.argv.slice(2);
if (!subject || !/^\d{4}-\d{2}-\d{2}$/.test(date || '')) {
  console.error('Uso: node scripts/brevo-recover-sent.js "<oggetto>" <AAAA-MM-GG> <true|false>');
  process.exit(2);
}
const KEY = process.env.BREVO_KEY;
if (!KEY) { console.error('BREVO_KEY mancante'); process.exit(2); }

async function events(event) {
  const out = [];
  for (let offset = 0; offset < 10000; offset += 500) {
    const url = 'https://api.brevo.com/v3/smtp/statistics/events?limit=500&offset=' + offset +
      '&startDate=' + date + '&endDate=' + date + '&event=' + event;
    const r = await fetch(url, { headers: { 'api-key': KEY, Accept: 'application/json' } });
    const txt = await r.text();
    if (!r.ok) throw new Error('Brevo ' + r.status + ' (' + event + '): ' + txt.slice(0, 200));
    const list = (JSON.parse(txt).events) || [];
    out.push(...list);
    if (list.length < 500) break;
  }
  return out;
}

(async () => {
  const conteggi = {};
  let richieste = [];
  for (const ev of ['requests', 'delivered', 'blocked', 'hardBounces', 'softBounces', 'deferred', 'invalid', 'error', 'spam']) {
    let list;
    try { list = await events(ev); } catch (e) { console.log(ev + ': non letto (' + e.message + ')'); continue; }
    const mie = list.filter(x => x.subject === subject);
    conteggi[ev] = mie.length;
    if (ev === 'requests') richieste = mie;
  }
  console.log('Oggetto: ' + subject + ' · data ' + date);
  console.log('Eventi Brevo per questa comunicazione:', JSON.stringify(conteggi));
  const inviati = [...new Set(richieste.map(x => String(x.email).trim().toLowerCase()))];
  console.log('Indirizzi distinti accettati da Brevo (requests): ' + inviati.length);

  if (salva !== 'true') { console.log('Solo lettura: nulla salvato (salva=false).'); return; }
  if (!inviati.length) { console.log('Nessun indirizzo da salvare.'); return; }
  const URL = process.env.SUPABASE_URL, SK = process.env.SUPABASE_SERVICE_KEY;
  if (!URL || !SK) { console.error('SUPABASE_URL / SUPABASE_SERVICE_KEY mancanti'); process.exit(2); }
  const r = await fetch(URL + '/rest/v1/agent_runs', {
    method: 'POST',
    headers: { apikey: SK, Authorization: 'Bearer ' + SK, 'Content-Type': 'application/json', Prefer: 'return=minimal' },
    body: JSON.stringify({
      agent: 'send-communication',
      status: 'recovered',
      summary: 'Recupero da Brevo: "' + subject.slice(0, 80) + '" già accettata per ' + inviati.length + ' indirizzi il ' + date + '.',
      data: { subject: subject.slice(0, 200), sent_emails: inviati, source: 'brevo-events', date, eventi: conteggi },
    }),
  });
  if (!r.ok) { console.error('Scrittura su agent_runs fallita: ' + r.status + ' ' + (await r.text()).slice(0, 200)); process.exit(1); }
  console.log('Salvato in agent_runs: ' + inviati.length + ' indirizzi già raggiunti (saranno saltati al prossimo invio).');
})().catch(e => { console.error(e.message); process.exit(1); });
