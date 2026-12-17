// scripts/sync-bilanci.js — copia il foglio Google «VA Banca dati bilanci» (schede Dati e Fonti) in Supabase.
// Il foglio è l'unica fonte di verità: questo script lo legge e allinea le tabelle bilanci_voci e bilanci_documenti.
// Senza --apply NON scrive nulla (prova a secco: mostra cosa farebbe).
//
// Uso:  node scripts/sync-bilanci.js [--apply] [--force-delete]
// Env:  GOOGLE_SA_JSON (JSON del service account, con il foglio condiviso in sola lettura),
//       SUPABASE_URL, SUPABASE_SERVICE_KEY, SHEET_ID (facoltativo).
// Nessuna dipendenza esterna (Node 20+).
'use strict';

const crypto = require('crypto');

const SHEET_ID_DEFAULT = '1WJ6HoMiHa8C3sEM--3tGM53h-81apdjTowe1ezocsLs';
// Stati ammessi nel foglio. «superato – decisione 19/11» (con testo dopo) vale «superato»: il testo intero resta in stato_dettaglio.
const STATI = ['verificato', 'da verificare', 'non disponibile', 'superato', 'calcolato VA'];
function normStato(v) {
  const t = v === undefined || v === null ? '' : String(v).trim();
  if (!t) return null;
  if (/^superato\b/i.test(t)) return 'superato';
  return STATI.includes(t) ? t : null;
}
const HEADERS_DATI = ['id_riga', 'club', 'esercizio', 'data_chiusura', 'voce', 'codice_voce', 'valore', 'unita', 'perimetro', 'documento_origine', 'id_documento', 'pagina_documento', 'valore_seconda_lettura', 'stato_verifica'];
const HEADERS_FONTI = ['id_documento', 'club', 'esercizio', 'tipo_documento', 'perimetro'];

// ── Funzioni pure (testate in scripts/qa-sync-bilanci.js) ────────────────────

// stopAtBlank: la scheda Fonti ha sotto il catalogo dei documenti altri blocchi (per esempio «DEFINIZIONI DELLE VOCI»):
// il catalogo finisce alla prima riga completamente vuota, il resto non è un elenco di documenti.
function rowsToObjects(values, requiredHeaders, tab, stopAtBlank) {
  if (!Array.isArray(values) || values.length < 2) throw new Error('Scheda ' + tab + ': vuota o senza righe di dati');
  const headers = values[0].map((h) => String(h || '').trim());
  const missing = requiredHeaders.filter((h) => !headers.includes(h));
  if (missing.length) throw new Error('Scheda ' + tab + ': colonne mancanti: ' + missing.join(', '));
  const out = [];
  for (let i = 1; i < values.length; i++) {
    const r = values[i] || [];
    if (!r.some((c) => c !== '' && c != null)) { if (stopAtBlank) break; continue; } // riga vuota
    const o = { _riga: i + 1 };
    headers.forEach((h, j) => { if (h) o[h] = r[j] === undefined ? '' : r[j]; });
    out.push(o);
  }
  return out;
}

function txt(v) { const s = v === undefined || v === null ? '' : String(v).trim(); return s === '' ? null : s; }

// Numeri: con UNFORMATTED_VALUE arrivano già come numeri. Le stringhe sono accettate solo se non ambigue.
function parseNum(v) {
  if (v === '' || v === null || v === undefined) return { value: null };
  if (typeof v === 'number') return Number.isFinite(v) ? { value: v } : { error: 'numero non valido' };
  const s = String(v).trim().replace(/\s/g, '');
  if (/^-?\d+(\.\d+)?$/.test(s)) return { value: Number(s) };
  if (/^-?\d+,\d+$/.test(s)) return { value: Number(s.replace(',', '.')) };
  return { error: 'numero non interpretabile: "' + s + '"' };
}

// «30/06/2025» → 2025-06-30
function parseDate(v) {
  const s = txt(v);
  if (!s) return { value: null };
  const m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(s);
  if (m) return { value: m[3] + '-' + m[2].padStart(2, '0') + '-' + m[1].padStart(2, '0') };
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return { value: s };
  return { error: 'data non interpretabile: "' + s + '"' };
}

// «22/11/2026 13:03» (ora italiana) → "2026-11-22 13:03:00 Europe/Rome" (Postgres lo converte)
function parseDateTime(v) {
  const s = txt(v);
  if (!s) return { value: null };
  const m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})(?:\s+(\d{1,2}):(\d{2}))?$/.exec(s);
  if (m) return { value: m[3] + '-' + m[2].padStart(2, '0') + '-' + m[1].padStart(2, '0') + ' ' + (m[4] || '00').padStart(2, '0') + ':' + (m[5] || '00') + ':00 Europe/Rome' };
  return { error: 'data e ora non interpretabili: "' + s + '"' };
}

function mapVoce(o, errors, warnings) {
  const where = 'Dati riga ' + o._riga + ' (' + (o.id_riga || 'senza id') + ')';
  const bad = (r) => { if (r && r.error) errors.push(where + ': ' + r.error); return r && r.value !== undefined ? r.value : null; };
  const statoRaw = txt(o.stato_verifica);
  const stato = normStato(statoRaw);
  if (!txt(o.id_riga)) { errors.push(where + ': id_riga mancante'); return null; }
  if (!txt(o.club) || !txt(o.esercizio) || !txt(o.codice_voce)) { errors.push(where + ': club, esercizio o codice_voce mancante'); return null; }
  if (!STATI.includes(stato)) { errors.push(where + ': stato_verifica non valido: ' + statoRaw); return null; }
  const row = {
    id_riga: txt(o.id_riga), club: txt(o.club), esercizio: txt(o.esercizio),
    data_chiusura: bad(parseDate(o.data_chiusura)),
    voce: txt(o.voce), codice_voce: txt(o.codice_voce),
    valore: bad(parseNum(o.valore)), unita: txt(o.unita), valuta: txt(o.valuta),
    valore_euro: bad(parseNum(o.valore_euro)),
    perimetro: txt(o.perimetro), principi_contabili: txt(o.principi_contabili),
    documento_origine: txt(o.documento_origine), id_documento: txt(o.id_documento), url: txt(o.url),
    pagina_documento: txt(o.pagina_documento),
    data_prima_lettura: bad(parseDateTime(o.data_prima_lettura)), lettore_1: txt(o.lettore_1),
    valore_seconda_lettura: bad(parseNum(o.valore_seconda_lettura)),
    data_seconda_lettura: bad(parseDateTime(o.data_seconda_lettura)), lettore_2: txt(o.lettore_2),
    stato_verifica: stato, stato_dettaglio: statoRaw !== stato ? statoRaw : null, motivo_non_disponibile: txt(o.motivo_non_disponibile),
    note_principi_contabili: txt(o.note_principi_contabili), note: txt(o.note), definizione: txt(o.definizione),
  };
  // Controlli di qualità sulle righe «verificato»: sono avvisi, non bloccano la copia.
  if (stato === 'verificato') {
    if (row.valore === null) warnings.push(where + ': verificato ma senza valore');
    if (row.valore !== null && row.valore_seconda_lettura !== null && row.valore !== row.valore_seconda_lettura) warnings.push(where + ': verificato ma le due letture differiscono');
    if (!row.documento_origine || !row.pagina_documento) warnings.push(where + ': verificato ma senza documento o pagina');
  }
  return row;
}

function mapDocumento(o, errors) {
  const where = 'Fonti riga ' + o._riga + ' (' + (o.id_documento || 'senza id') + ')';
  if (!txt(o.id_documento)) { errors.push(where + ': id_documento mancante'); return null; }
  if (!txt(o.club) || !txt(o.esercizio)) { errors.push(where + ': club o esercizio mancante'); return null; }
  const d = parseDate(o.data_chiusura);
  if (d.error) errors.push(where + ': ' + d.error);
  return {
    id_documento: txt(o.id_documento), club: txt(o.club), esercizio: txt(o.esercizio), data_chiusura: d.value === undefined ? null : d.value,
    tipo_documento: txt(o.tipo_documento), perimetro: txt(o.perimetro), principi_contabili: txt(o.principi_contabili),
    societa_emittente: txt(o.societa_emittente), fonte: txt(o.fonte), url: txt(o.url), nome_file_drive: txt(o.nome_file_drive),
    link_drive: txt(o.link_drive), stato_approvazione: txt(o.stato_approvazione), note: txt(o.note), nota_pubblica: txt(o.nota_pubblica),
  };
}

function buildPlan(valuesDati, valuesFonti) {
  const errors = [];
  const warnings = [];
  const dati = rowsToObjects(valuesDati, HEADERS_DATI, 'Dati');
  const fonti = rowsToObjects(valuesFonti, HEADERS_FONTI, 'Fonti', true);
  const voci = dati.map((o) => mapVoce(o, errors, warnings)).filter(Boolean);
  const documenti = fonti.map((o) => mapDocumento(o, errors)).filter(Boolean);
  const dupVoci = duplicates(voci.map((r) => r.id_riga));
  const dupDoc = duplicates(documenti.map((r) => r.id_documento));
  if (dupVoci.length) errors.push('id_riga duplicati nel foglio: ' + dupVoci.slice(0, 10).join(', '));
  if (dupDoc.length) errors.push('id_documento duplicati nel foglio: ' + dupDoc.slice(0, 10).join(', '));
  return { voci, documenti, errors, warnings };
}

function duplicates(ids) {
  const seen = new Set(); const dup = new Set();
  for (const id of ids) { if (seen.has(id)) dup.add(id); seen.add(id); }
  return [...dup];
}

// Cosa cancellare dal database perché non c'è più nel foglio, con un freno contro gli incidenti
// (per esempio una scheda svuotata per errore).
function planDeletes(existingIds, sheetIds, forceDelete) {
  const keep = new Set(sheetIds);
  const toDelete = existingIds.filter((id) => !keep.has(id));
  const limit = Math.max(10, Math.floor(existingIds.length * 0.1));
  const blocked = !forceDelete && toDelete.length > limit;
  return { toDelete, blocked, limit };
}

// ── Accesso a Google e Supabase ───────────────────────────────────────────────

function b64url(buf) { return Buffer.from(buf).toString('base64').replace(/=/g, '').replace(/\+/g, '-').replace(/\//g, '_'); }

async function googleToken(sa) {
  const now = Math.floor(Date.now() / 1000);
  const uri = sa.token_uri || 'https://oauth2.googleapis.com/token';
  const head = b64url(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
  const claim = b64url(JSON.stringify({ iss: sa.client_email, scope: 'https://www.googleapis.com/auth/spreadsheets.readonly', aud: uri, iat: now, exp: now + 3300 }));
  const sig = crypto.createSign('RSA-SHA256').update(head + '.' + claim).sign(sa.private_key);
  const r = await fetch(uri, { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: 'grant_type=' + encodeURIComponent('urn:ietf:params:oauth:grant-type:jwt-bearer') + '&assertion=' + head + '.' + claim + '.' + b64url(sig) });
  if (!r.ok) throw new Error('Token Google rifiutato (' + r.status + '): controlla il service account');
  return (await r.json()).access_token;
}

async function readTab(token, sheetId, tab) {
  const url = 'https://sheets.googleapis.com/v4/spreadsheets/' + sheetId + '/values/' + encodeURIComponent(tab) + '?valueRenderOption=UNFORMATTED_VALUE&dateTimeRenderOption=FORMATTED_STRING';
  const r = await fetch(url, { headers: { Authorization: 'Bearer ' + token } });
  if (!r.ok) throw new Error('Lettura scheda ' + tab + ' fallita (' + r.status + '): il foglio è condiviso con il service account?');
  return (await r.json()).values || [];
}

function sbHeaders(key, extra) { return Object.assign({ apikey: key, Authorization: 'Bearer ' + key, 'content-type': 'application/json' }, extra || {}); }

async function sbExistingIds(url, key, table, col) {
  const ids = [];
  for (let from = 0; ; from += 1000) {
    const r = await fetch(url + '/rest/v1/' + table + '?select=' + col + '&order=' + col + '.asc', { headers: sbHeaders(key, { Range: from + '-' + (from + 999), 'Range-Unit': 'items' }) });
    if (!r.ok) throw new Error('Lettura ' + table + ' fallita (' + r.status + '): la migrazione sql/2026-12-17_bilanci_voci.sql è stata applicata?');
    const page = await r.json();
    ids.push(...page.map((x) => x[col]));
    if (page.length < 1000) break;
  }
  return ids;
}

async function sbUpsert(url, key, table, conflict, rows) {
  const at = new Date().toISOString();
  for (let i = 0; i < rows.length; i += 400) {
    const batch = rows.slice(i, i + 400).map((r) => Object.assign({}, r, { synced_at: at }));
    const r = await fetch(url + '/rest/v1/' + table + '?on_conflict=' + conflict, { method: 'POST', headers: sbHeaders(key, { Prefer: 'resolution=merge-duplicates,return=minimal' }), body: JSON.stringify(batch) });
    if (!r.ok) throw new Error('Scrittura ' + table + ' fallita (' + r.status + '): ' + (await r.text()).slice(0, 300));
  }
}

async function sbDelete(url, key, table, col, ids) {
  for (let i = 0; i < ids.length; i += 50) {
    const list = ids.slice(i, i + 50).map((id) => '"' + String(id).replace(/"/g, '') + '"').join(',');
    const r = await fetch(url + '/rest/v1/' + table + '?' + col + '=in.(' + encodeURIComponent(list) + ')', { method: 'DELETE', headers: sbHeaders(key, { Prefer: 'return=minimal' }) });
    if (!r.ok) throw new Error('Cancellazione ' + table + ' fallita (' + r.status + ')');
  }
}

// ── Esecuzione ────────────────────────────────────────────────────────────────

async function main() {
  const apply = process.argv.includes('--apply');
  const forceDelete = process.argv.includes('--force-delete');
  const need = ['GOOGLE_SA_JSON', 'SUPABASE_URL', 'SUPABASE_SERVICE_KEY'].filter((k) => !process.env[k]);
  if (need.length) throw new Error('Variabili mancanti: ' + need.join(', '));
  const sa = JSON.parse(process.env.GOOGLE_SA_JSON);
  const url = process.env.SUPABASE_URL.replace(/\/$/, '');
  const key = process.env.SUPABASE_SERVICE_KEY;
  const sheetId = process.env.SHEET_ID || SHEET_ID_DEFAULT;

  const token = await googleToken(sa);
  const [dati, fonti] = await Promise.all([readTab(token, sheetId, 'Dati'), readTab(token, sheetId, 'Fonti')]);
  const plan = buildPlan(dati, fonti);

  console.log('Foglio: ' + plan.voci.length + ' voci, ' + plan.documenti.length + ' documenti. ' + (apply ? 'MODALITÀ SCRITTURA' : 'Prova a secco (usa --apply per scrivere)'));
  const perStato = {};
  plan.voci.forEach((r) => { perStato[r.stato_verifica] = (perStato[r.stato_verifica] || 0) + 1; });
  console.log('Voci per stato: ' + JSON.stringify(perStato));
  if (plan.warnings.length) { console.log('Avvisi (' + plan.warnings.length + '), primi 15:'); plan.warnings.slice(0, 15).forEach((w) => console.log('  - ' + w)); }
  if (plan.errors.length) {
    console.error('ERRORI (' + plan.errors.length + '): nessuna scrittura.');
    plan.errors.slice(0, 30).forEach((e) => console.error('  - ' + e));
    process.exit(1);
  }

  const existingVoci = await sbExistingIds(url, key, 'bilanci_voci', 'id_riga');
  const existingDoc = await sbExistingIds(url, key, 'bilanci_documenti', 'id_documento');
  const delVoci = planDeletes(existingVoci, plan.voci.map((r) => r.id_riga), forceDelete);
  const delDoc = planDeletes(existingDoc, plan.documenti.map((r) => r.id_documento), forceDelete);
  console.log('Da cancellare perché non più nel foglio: ' + delVoci.toDelete.length + ' voci, ' + delDoc.toDelete.length + ' documenti.');
  if (delVoci.blocked || delDoc.blocked) {
    console.error('FRENO: troppe cancellazioni in un colpo (limite ' + delVoci.limit + ' voci / ' + delDoc.limit + ' documenti). Nessuna scrittura. Se è voluto: --force-delete.');
    process.exit(1);
  }
  if (!apply) return;

  await sbUpsert(url, key, 'bilanci_documenti', 'id_documento', plan.documenti);
  await sbUpsert(url, key, 'bilanci_voci', 'id_riga', plan.voci);
  if (delVoci.toDelete.length) await sbDelete(url, key, 'bilanci_voci', 'id_riga', delVoci.toDelete);
  if (delDoc.toDelete.length) await sbDelete(url, key, 'bilanci_documenti', 'id_documento', delDoc.toDelete);
  console.log('Allineamento completato.');
}

module.exports = { rowsToObjects, parseNum, parseDate, parseDateTime, mapVoce, mapDocumento, buildPlan, planDeletes, HEADERS_DATI, HEADERS_FONTI };

if (require.main === module) main().catch((e) => { console.error('Sincronizzazione fallita: ' + e.message); process.exit(1); });
