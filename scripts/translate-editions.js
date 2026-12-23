#!/usr/bin/env node
/* Traduzione in inglese delle edizioni pubblicate (editions.en), per le pagine /en/edition-N.
 *
 * Per ogni edizione pubblicata senza traduzione, o con la traduzione fatta su un testo diverso da quello attuale
 * (editions.en.source_hash), chiede al modello una traduzione fedele e la salva in editions.en. Il testo italiano
 * non si tocca mai: la traduzione si scrive solo nella colonna `en`.
 *
 * Come funziona (la struttura non può rompersi):
 *  - dall'edizione si estraggono tutte le stringhe visibili (titolo, sottotitolo, apertura, tag, SEO, e per ogni sezione
 *    etichetta, titolo, paragrafi, verdetto, fonti, KPI) in una lista piatta {id: testo};
 *  - il modello restituisce lo stesso elenco di id tradotto; le stringhe tornano al loro posto in una copia dell'edizione;
 *  - controlli deterministici prima di salvare: stessi numeri in ogni stringa, nessun trattino lungo, nessun testo
 *    italiano rimasto, titolo e sottotitolo non vuoti. Se un controllo fallisce si riprova una volta con l'elenco degli
 *    errori; se fallisce ancora l'edizione NON viene salvata (resta in italiano) e l'errore finisce nel log.
 *
 * Uso: node scripts/translate-editions.js [--max=N] [--only=31,32] [--force] [--dry]
 * Env: SUPABASE_URL, SUPABASE_SERVICE_KEY (scrive editions.en), ANTHROPIC_KEY, TRANSLATE_MODEL (opzionale).
 */
'use strict';
const crypto = require('crypto');
const { contentHash } = require('../api/_lib/content-hash');

const MODEL = process.env.TRANSLATE_MODEL || 'claude-sonnet-5-5';
const arg = n => (process.argv.find(a => a.startsWith('--' + n + '=')) || '').slice(n.length + 3);
const FORCE = process.argv.includes('--force'), DRY = process.argv.includes('--dry');
const MAX = parseInt(arg('max') || '40', 10);
const ONLY = (arg('only') || '').split(',').map(s => parseInt(s, 10)).filter(Number.isFinite);

// ---------- estrazione e reinserimento delle stringhe ----------

const clone = o => JSON.parse(JSON.stringify(o));
const str = v => typeof v === 'string' && v.trim() !== '';

// Lista piatta [{id, text}] delle stringhe da tradurre; `set(id, text)` le rimette in una copia.
function extract(ed) {
  const items = [];
  const add = (id, text) => { if (str(text)) items.push({ id, text }); };
  add('title', ed.title); add('subtitle', ed.subtitle); add('opener', ed.opener);
  add('seo_title', ed.seo_title); add('seo_description', ed.seo_description);
  (Array.isArray(ed.tags) ? ed.tags : []).forEach((t, i) => add('tag.' + i, t));
  (Array.isArray(ed.sections) ? ed.sections : []).forEach((s, i) => {
    add(`s${i}.label`, s.label); add(`s${i}.title`, s.title); add(`s${i}.verdict`, s.verdict);
    if (Array.isArray(s.body)) s.body.forEach((p, j) => add(`s${i}.body.${j}`, p)); else add(`s${i}.body`, s.body);
    (Array.isArray(s.sources) ? s.sources : []).forEach((x, j) => add(`s${i}.src.${j}`, x));
    ['kpis', 'kpi_rows'].forEach(key => (Array.isArray(s[key]) ? s[key] : []).forEach((k, j) => ['label', 'value', 'sub'].forEach(f => add(`s${i}.${key}.${j}.${f}`, k[f]))));
  });
  return items;
}

function apply(ed, map) {
  const out = clone(ed);
  const get = id => (Object.prototype.hasOwnProperty.call(map, id) ? map[id] : undefined);
  const sub = (id, orig) => { const v = get(id); return v === undefined ? orig : v; };
  out.title = sub('title', ed.title); out.subtitle = sub('subtitle', ed.subtitle); out.opener = sub('opener', ed.opener);
  out.seo_title = sub('seo_title', ed.seo_title); out.seo_description = sub('seo_description', ed.seo_description);
  if (Array.isArray(ed.tags)) out.tags = ed.tags.map((t, i) => sub('tag.' + i, t));
  out.sections = (ed.sections || []).map((s, i) => {
    const o = clone(s);
    o.label = sub(`s${i}.label`, s.label); o.title = sub(`s${i}.title`, s.title); o.verdict = sub(`s${i}.verdict`, s.verdict);
    o.body = Array.isArray(s.body) ? s.body.map((p, j) => sub(`s${i}.body.${j}`, p)) : sub(`s${i}.body`, s.body);
    if (Array.isArray(s.sources)) o.sources = s.sources.map((x, j) => sub(`s${i}.src.${j}`, x));
    ['kpis', 'kpi_rows'].forEach(key => { if (Array.isArray(s[key])) o[key] = s[key].map((k, j) => Object.assign({}, k, { label: sub(`s${i}.${key}.${j}.label`, k.label), value: sub(`s${i}.${key}.${j}.value`, k.value), sub: sub(`s${i}.${key}.${j}.sub`, k.sub) })); });
    return o;
  });
  return out;
}

// ---------- controlli ----------

const nums = s => (String(s).match(/\d+(?:[.,]\d+)*/g) || []).map(x => x.replace(/[.,]/g, '')).sort().join(',');
const IT_WORDS = /\b(il|lo|gli|della|dello|delle|degli|nel|nella|nelle|sono|è|più|che|con|una|uno|dei|alla|alle|anche|quando|dove|ogni|tutti|tutte|perché|già|molto|dal|dalla|dai|sul|sulla)\b/i;

function validate(items, map, ed) {
  const errs = [];
  for (const it of items) {
    const t = map[it.id];
    if (!str(t)) { errs.push(`${it.id}: traduzione mancante`); continue; }
    // «il miliardo / un milione» può diventare «1 billion / 1 million»: un solo «1» in più è ammesso in quel caso.
    const allowOne = /\b(miliardo|milione)\b/i.test(it.text) && nums(t) === nums(it.text + ' 1');
    if (nums(it.text) !== nums(t) && !allowOne) errs.push(`${it.id}: i numeri non coincidono (originale: ${(it.text.match(/\d+(?:[.,]\d+)*/g) || []).join(' ')}; tradotto: ${(t.match(/\d+(?:[.,]\d+)*/g) || []).join(' ')})`);
    if (/[\u2014\u2013]/.test(t)) errs.push(`${it.id}: trattino lungo o medio (usare virgola, due punti o parentesi)`);
    // Le righe delle fonti citano titoli e testate italiane (Gazzetta dello Sport, Il Sole 24 Ore): non si controllano.
    if (IT_WORDS.test(t) && !/\.src\./.test(it.id) && !/^(Il Bilancio|Il Deal|La Metrica)$/.test(t)) errs.push(`${it.id}: sembra ancora italiano («${t.slice(0, 60)}»)`);
    if (/<[a-z][^>]*>/i.test(t) && !/<[a-z][^>]*>/i.test(it.text)) errs.push(`${it.id}: tag HTML aggiunti`);
  }
  const extra = Object.keys(map).filter(k => !items.some(i => i.id === k));
  if (extra.length) errs.push('id non richiesti: ' + extra.join(', '));
  if (!str(map.title)) errs.push('title: vuoto');
  return errs;
}

// ---------- modello ----------

const SYSTEM = `You are the English translator of Valore Atteso, an Italian newsletter on the business of football (financial statements, deals, metrics). You translate editions from Italian into English for international readers: finance, M&A, private equity and consulting professionals.

RULES
- Translate faithfully. Do not add, remove, soften or sharpen anything. No new facts, no commentary.
- You receive a JSON object {id: Italian text}. Return ONLY a JSON object with exactly the same ids and the translation of each value. No markdown, no code fences, no text outside the JSON.
- NUMBERS: keep every figure exactly. Convert only the format to English: decimal point and thousands comma (80,2 becomes 80.2; 1.221 becomes 1,221; €1,06 mld becomes €1.06bn; 36 mln becomes 36 million; "milioni" becomes "million", "miliardi" becomes "billion"). Keep currency symbols and units (€, £, $, M, %). Do not write numbers as words if they are digits in the source, and do not turn words into digits.
- Dates: keep numeric dates as they are (24/11 stays 24/11). Month names in English.
- Section labels: "Il Bilancio" = "The Financials", "Il Deal" = "The Deal", "La Metrica" = "The Metric".
- Proper names (clubs, companies, people, competitions, documents) stay as they are, except where an established English form exists (Barcellona = Barcelona, Bayern Monaco = Bayern Munich, Siviglia = Sevilla). Document names in source lines may keep the Italian title followed by nothing else; translate only the descriptive words around them.
- NEVER use the long dash (—) or the medium dash (–) anywhere. Use commas, colons, full stops or parentheses; a short hyphen (-) is fine in compounds and ranges.
- Tone: analytical, direct, data-first, no hype. British spelling. Keep sentences as short as the source. Keep any hedging words ("circa" = "about", "stima" = "estimate") exactly as hedged.
- Titles: keep them punchy and no longer than the Italian one plus a few characters. seo_title and seo_description: natural English for search results, same facts, similar length (title up to about 65 characters, description up to about 160).
- KPI labels and subs ("kpis"): keep them as short as the source (labels up to 4 words).
- Do not mention press outlets that are not in the source. Do not add links.`;

async function callModel(payload, errors) {
  const key = process.env.ANTHROPIC_KEY;
  if (!key) throw new Error('ANTHROPIC_KEY mancante');
  const user = (errors && errors.length ? 'Your previous translation failed these checks. Fix them and return the complete JSON again:\n- ' + errors.join('\n- ') + '\n\n' : '')
    + 'Translate this JSON (Italian to English):\n' + JSON.stringify(payload);
  const r = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-api-key': key, 'anthropic-version': '2023-06-01' },
    body: JSON.stringify({ model: MODEL, max_tokens: 16000, system: SYSTEM, messages: [{ role: 'user', content: user }] }),
  });
  if (!r.ok) throw new Error('Anthropic ' + r.status + ' ' + (await r.text()).slice(0, 300));
  const j = await r.json();
  const text = (j.content || []).map(c => c.text || '').join('').trim();
  const m = /\{[\s\S]*\}/.exec(text);
  if (!m) throw new Error('risposta senza JSON');
  return { map: JSON.parse(m[0]), usage: j.usage || {} };
}

async function translate(ed) {
  const items = extract(ed);
  const payload = {}; items.forEach(i => { payload[i.id] = i.text; });
  let errors = null, map = null, tokens = 0;
  for (let attempt = 0; attempt < 2; attempt++) {
    const r = await callModel(payload, errors);
    map = r.map; tokens += (r.usage.input_tokens || 0) + (r.usage.output_tokens || 0);
    errors = validate(items, map, ed);
    if (!errors.length) return { en: apply(ed, map), tokens };
    console.warn(`  tentativo ${attempt + 1}: ${errors.length} errori`, errors.slice(0, 3).join(' | '));
  }
  throw new Error('controlli falliti: ' + errors.slice(0, 5).join(' | '));
}

// ---------- Supabase ----------

const sourceHash = ed => crypto.createHash('sha256').update([contentHash(ed), ed.seo_title || '', ed.seo_description || '', JSON.stringify(ed.tags || [])].join('|')).digest('hex').slice(0, 16);

async function sb(path, opts) {
  const base = process.env.SUPABASE_URL, key = process.env.SUPABASE_SERVICE_KEY;
  if (!base || !key) throw new Error('SUPABASE_URL / SUPABASE_SERVICE_KEY mancanti');
  const r = await fetch(base + '/rest/v1/' + path, Object.assign({ headers: { apikey: key, Authorization: 'Bearer ' + key, 'Content-Type': 'application/json', Prefer: 'return=minimal' } }, opts));
  if (!r.ok) throw new Error('Supabase ' + r.status + ' ' + (await r.text()).slice(0, 200));
  return r.status === 204 ? null : r.json().catch(() => null);
}

async function main() {
  const rows = await (async () => {
    const base = process.env.SUPABASE_URL, key = process.env.SUPABASE_SERVICE_KEY;
    if (!base || !key) throw new Error('SUPABASE_URL / SUPABASE_SERVICE_KEY mancanti');
    const r = await fetch(base + '/rest/v1/editions?published=eq.true&order=num.desc&select=id,num,title,subtitle,opener,tags,sections,seo_title,seo_description,en', { headers: { apikey: key, Authorization: 'Bearer ' + key } });
    if (!r.ok) throw new Error('Supabase ' + r.status + ' ' + (await r.text()).slice(0, 200));
    return r.json();
  })();
  const todo = rows.filter(ed => (!ONLY.length || ONLY.includes(parseInt(ed.num, 10))) && ed.title && Array.isArray(ed.sections) && ed.sections.length
    && (FORCE || !ed.en || ed.en.source_hash !== sourceHash(ed))).slice(0, MAX);
  console.log(`[translate-editions] ${rows.length} edizioni pubblicate, ${todo.length} da tradurre (modello ${MODEL})`);
  let ok = 0, ko = 0, tokens = 0;
  for (const ed of todo) {
    try {
      console.log('#' + ed.num + ' ...');
      const r = await translate(ed);
      tokens += r.tokens;
      const en = { title: r.en.title, subtitle: r.en.subtitle || '', opener: r.en.opener || '', tags: r.en.tags || [], sections: r.en.sections,
        seo_title: r.en.seo_title || null, seo_description: r.en.seo_description || null,
        source_hash: sourceHash(ed), model: MODEL, translated_at: new Date().toISOString() };
      if (!DRY) await sb('editions?id=eq.' + encodeURIComponent(ed.id), { method: 'PATCH', body: JSON.stringify({ en }) });
      ok++; console.log('#' + ed.num + ' tradotta' + (DRY ? ' (prova, non salvata)' : ' e salvata'));
    } catch (e) { ko++; console.error('#' + ed.num + ' NON tradotta: ' + e.message); }
  }
  console.log(`[translate-editions] ${ok} salvate, ${ko} non riuscite, ${tokens} token`);
  if (ko && !ok) process.exitCode = 1;
}

if (require.main === module) main().catch(e => { console.error('[translate-editions]', e.message); process.exit(1); });
module.exports = { extract, apply, validate, sourceHash, SYSTEM };
