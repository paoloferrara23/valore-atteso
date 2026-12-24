// lib/mailer.js — invio email con provider intercambiabile.
// Piano B se Resend è bloccato/limitato: si passa a Brevo senza cambiare codice,
// solo due env var su Vercel:
//   EMAIL_PROVIDER=brevo
//   BREVO_KEY=<chiave api Brevo>
// Default: 'resend' (comportamento invariato se le env non sono impostate).
//
// Prerequisito Brevo: dominio valoreatteso.com autenticato (DKIM/SPF) nella
// dashboard Brevo, altrimenti la deliverability crolla.

function provider() {
  return (process.env.EMAIL_PROVIDER || 'resend').toLowerCase();
}

// Estrae nome ed email da una stringa "Nome <email@dominio>".
function parseFrom(from) {
  const m = /<([^>]+)>/.exec(String(from || ''));
  const email = m ? m[1].trim() : String(from || '').trim();
  const name = String(from || '').replace(/<[^>]+>/, '').trim() || 'Valore Atteso';
  return { email, name };
}

// Chiamata singola a Brevo. Ritorna { ok, status, body } per poter mostrare il
// motivo reale di un rifiuto (chiave errata, account non attivato, sender non
// verificato, ecc.) invece di un generico "non riuscito".
async function brevoRequest(msg) {
  const key = process.env.BREVO_KEY;
  if (!key) return { ok: false, status: 0, body: 'BREVO_KEY mancante su Vercel' };
  const sender = parseFrom(msg.from);
  const toList = (Array.isArray(msg.to) ? msg.to : [msg.to])
    .filter(Boolean)
    .map(email => ({ email: String(email).trim() }));
  let r;
  try {
    r = await fetch('https://api.brevo.com/v3/smtp/email', {
      method: 'POST',
      headers: { 'api-key': key, 'Content-Type': 'application/json', 'Accept': 'application/json' },
      body: JSON.stringify({ sender, to: toList, subject: msg.subject, htmlContent: msg.html, ...(msg.text ? { textContent: msg.text } : {}) }),
    });
  } catch (e) {
    return { ok: false, status: 0, body: 'rete: ' + (e && e.message) };
  }
  const body = await r.text().catch(() => '');
  return { ok: r.ok, status: r.status, body };
}

const sleep = ms => new Promise(r => setTimeout(r, ms));

// Una richiesta con nuovi tentativi (backoff 0,6 s, 1,2 s, 2,4 s) su 429, 5xx ed errori di rete.
// Gli altri rifiuti (400, 401, 403...) non si ripetono: non cambierebbero.
async function brevoRequestRetry(msg, tries = 4) {
  let r;
  for (let a = 0; a < tries; a++) {
    r = await brevoRequest(msg);
    if (r.ok) return r;
    const ripetibile = r.status === 429 || r.status >= 500 || r.status === 0;
    if (!ripetibile || a === tries - 1) return r;
    await sleep(600 * Math.pow(2, a));
  }
  return r;
}

// Invia una lista di messaggi [{ from, to, subject, html, text? }] via Brevo, a piccoli blocchi
// con una pausa (Brevo rifiuta le raffiche) e senza perdere nulla in silenzio.
// Ritorna { sent, failed, sentTo, failedTo, notAttempted, errors } dove errors raggruppa i rifiuti
// per codice HTTP con un esempio del messaggio di Brevo (mai gli indirizzi).
// opts: chunk (default 8), pauseMs (default 400), deadline (timestamp ms: oltre, non parte altro
// e i destinatari rimasti finiscono in notAttempted, così si può rilanciare senza doppioni).
async function sendViaBrevoDetailed(messages, opts) {
  if (!process.env.BREVO_KEY) throw new Error('BREVO_KEY mancante: configurala su Vercel');
  const o = opts || {};
  const chunk = o.chunk || 8;
  const pauseMs = o.pauseMs === undefined ? 400 : o.pauseMs;
  const sentTo = [], failedTo = [], byStatus = {};
  let i = 0;
  while (i < messages.length) {
    if (o.deadline && Date.now() > o.deadline) break;
    const part = messages.slice(i, i + chunk);
    const results = await Promise.all(part.map(m => brevoRequestRetry(m)));
    results.forEach((r, k) => {
      const to = Array.isArray(part[k].to) ? part[k].to[0] : part[k].to;
      if (r.ok) { sentTo.push(to); return; }
      failedTo.push(to);
      const key = String(r.status);
      if (!byStatus[key]) byStatus[key] = { status: r.status, count: 0, message: String(r.body || '').slice(0, 200) };
      byStatus[key].count++;
    });
    i += chunk;
    if (i < messages.length) await sleep(pauseMs);
  }
  const notAttempted = messages.slice(i).map(m => (Array.isArray(m.to) ? m.to[0] : m.to));
  const errors = Object.values(byStatus);
  if (errors.length) console.error('[brevo] invio con rifiuti:', JSON.stringify(errors), 'inviate', sentTo.length, 'rifiutate', failedTo.length, 'non tentate', notAttempted.length);
  return { sent: sentTo.length, failed: failedTo.length, sentTo, failedTo, notAttempted, errors };
}

// Compatibilità: ritorna solo il numero di invii riusciti (come prima), ma con blocchi piccoli,
// retry e log degli errori.
async function sendViaBrevo(messages) {
  return (await sendViaBrevoDetailed(messages)).sent;
}

// Invia UN singolo messaggio via Resend (percorso di default).
async function sendViaResendOne(msg) {
  const key = process.env.RESEND_KEY;
  const r = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${key}` },
    body: JSON.stringify({ from: msg.from, to: msg.to, subject: msg.subject, html: msg.html, ...(msg.text ? { text: msg.text } : {}) }),
  });
  return r.ok;
}

// Invia UN messaggio { from, to, subject, html } col provider corrente.
// Ritorna true se l'invio è riuscito. Usato da subscribe (conferma/benvenuto)
// e ovunque serva un invio singolo indipendente dal provider.
async function sendEmail(msg) {
  // L'email di notifica è secondaria: gli agenti salvano il loro output su
  // Supabase PRIMA di notificare. Un invio fallito (chiave mancante, rifiuto
  // Brevo, rete) NON deve mai far crashare l'agente e vanificare un run costoso.
  // Ritorna sempre un booleano; chi vuole il motivo del rifiuto usa
  // brevoRequest/sendViaBrevo direttamente (es. send-test, subscribe).
  try {
    if (provider() === 'brevo') {
      return (await sendViaBrevo([msg])) > 0;
    }
    return await sendViaResendOne(msg);
  } catch (e) {
    console.error('[mailer] invio email fallito (non bloccante):', e && e.message);
    return false;
  }
}

module.exports = { provider, sendViaBrevo, sendViaBrevoDetailed, brevoRequest, brevoRequestRetry, sendEmail, parseFrom };
