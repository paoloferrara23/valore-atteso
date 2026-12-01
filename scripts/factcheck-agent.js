// scripts/factcheck-agent.js — Fact-Check Agent (barriera 3)
// Prende una bozza (edizione published=false), estrae ogni affermazione fattuale
// verificabile e la controlla con web search contro fonti reali. Scrive l'esito su
// editions.factcheck. Dalla #027 classi di fonte (Ufficiale / Report autorevole / Stampa autorevole / Calcolo /
// Non verificato), una voce per ogni numero e formule ricalcolabili: le valutano i controlli bloccanti di
// api/_lib/editorial-checks.js (richiamati da api/_lib/preflight.js).
//
// Selezione bozza (in ordine): env EDITION_ID > env EDITION_NUM > ultima bozza non pubblicata.
// Uso locale/manuale:  EDITION_NUM=016 node scripts/factcheck-agent.js

const { supaFetch, logRun } = require('./memory');
const { logUsage } = require('../api/_lib/ai-usage');
const { contentHash, sectionHash } = require('../api/_lib/content-hash');

const ANTHROPIC_KEY  = process.env.ANTHROPIC_KEY;
// Sonnet, non Opus: stesso lavoro (estrarre voci e cercare conferme) a circa il 40% in meno. Costo reale in ai_usage.
const MODEL          = 'claude-sonnet-4-6';
const SECTION_LABELS = ['Il Bilancio', 'Il Deal', 'La Metrica'];

// ── Chiamata Anthropic con web search ────────────────────────────────────────
async function callClaude(messages, system, useSearch = true, model = MODEL) {
  const body = { model, max_tokens: 8000, system, messages };
  if (useSearch) {
    body.tools = [{ type: 'web_search_20250305', name: 'web_search', max_uses: 3 }];
    body.tool_choice = { type: 'auto' };
  }
  const r = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-api-key': ANTHROPIC_KEY,
      'anthropic-version': '2023-06-01',
      'anthropic-beta': 'web-search-2025-03-05'
    },
    body: JSON.stringify(body)
  });
  if (!r.ok) { const t = await r.text(); throw new Error(`Anthropic ${r.status}: ${t.slice(0, 300)}`); }
  const data = await r.json();
  logUsage('factcheck', model, data.usage);
  return data.content.filter(b => b.type === 'text').map(b => b.text).join('\n');
}

// Estrae l'ultimo array JSON dal testo (il modello prima cerca, poi conclude col JSON).
function extractJsonArray(text) {
  const cleaned = text.replace(/```json|```/g, '');
  let depth = 0, start = -1, last = null;
  for (let i = 0; i < cleaned.length; i++) {
    const c = cleaned[i];
    if (c === '[') { if (depth === 0) start = i; depth++; }
    else if (c === ']') { depth--; if (depth === 0 && start !== -1) last = cleaned.slice(start, i + 1); }
  }
  if (!last) throw new Error('Nessun array JSON nella risposta');
  return JSON.parse(last.replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/g, ' ').replace(/,(\s*[}\]])/g, '$1'));
}

// ── Carica la bozza da controllare ───────────────────────────────────────────
async function loadDraft() {
  let filter;
  if (process.env.EDITION_ID) filter = `id=eq.${process.env.EDITION_ID}`;
  else if (process.env.EDITION_NUM) filter = `num=eq.${String(process.env.EDITION_NUM).padStart(3, '0')}`;
  else filter = `published=eq.false`;
  const rows = await supaFetch(
    `/rest/v1/editions?${filter}&select=id,num,title,subtitle,opener,sections,factcheck&order=created_at.desc&limit=1`
  );
  return Array.isArray(rows) ? rows[0] : null;
}

// ── Verifica una sezione ─────────────────────────────────────────────────────
async function checkSection(sec, label) {
  const body = Array.isArray(sec.body) ? sec.body.join('\n\n') : String(sec.body || '');
  const kpis = (sec.kpis || sec.kpi_rows || []).map(k => `${k.label}: ${k.value}${k.sub ? ' (' + k.sub + ')' : ''}`).join('; ');
  const sources = (sec.sources || []).join(' | ');

  // Controllo snello (dicembre 2026): solo le affermazioni che un lettore esperto potrebbe contestare, al massimo 10.
  // Tolti: una voce per ogni numero, ricalcolo di ogni differenza, classi di fonte, formule, controllo delle testate nel testo.
  const system = `Sei il Fact-Checker di Valore Atteso, newsletter finanziaria sul business del calcio.
Ti do UNA sezione di una bozza. Controlla con web search solo le affermazioni che un lettore esperto potrebbe contestare. NON fidarti del testo: verificalo davvero.

COSA CONTROLLARE (al massimo 10 claim, i più importanti):
- le cifre chiave: ricavi, perdite, debito, valutazioni, prezzi, quote, percentuali e multipli che reggono la tesi
- stagione e competizione di un club (es. "il club X gioca la Champions 2026/27") e le date chiave: è la classe di errore più frequente
- nomi di persone, società, fondi e operazioni associati a un fatto

COSA NON CONTROLLARE (non fare claim su questo):
- date di pubblicazione delle fonti, nomi delle fonti, o se una fonte è citata bene
- lo stesso numero riscritto in un altro modo (es. "95%" e "95 centesimi su 100") e valori derivati ovvi
- contesto che non è scritto nel testo
- regole editoriali o di stile

GIUDIZIO (sii conservativo):
- "VERIFIED": trovi riscontro chiaro su una fonte affidabile (bilanci e comunicati ufficiali, UEFA, leghe, report di consulenze, grandi testate).
- "CONTRADICTED": una fonte affidabile dà un valore diverso. Indica il valore corretto in "correct" e la fonte in "source".
- "UNVERIFIABLE": non trovi riscontro affidabile. NON marcare VERIFIED per fiducia nel testo.
- Le stime dichiarate tali nel testo non sono errori: valutane solo la ragionevolezza.

Concludi SEMPRE con SOLO un array JSON valido (niente altro testo dopo), al massimo 10 claim:
[{"claim":"...","valore":"numeri come scritti nel testo","type":"number|competition|date|entity","status":"VERIFIED|CONTRADICTED|UNVERIFIABLE","found":"cosa dicono le fonti","correct":"valore corretto se CONTRADICTED, altrimenti null","source":"fonte (mai pubblicata) + data"}]`;

  const user = `SEZIONE "${label}" — titolo: ${sec.title || ''}

CORPO:
${body}

KPI: ${kpis || '(nessuno)'}
FONTI DICHIARATE: ${sources || '(nessuna)'}

Verifica ogni affermazione con web search e concludi con l'array JSON.`;

  let text;
  try {
    text = await callClaude([{ role: 'user', content: user }], system, true);
  } catch (e) {
    console.error(`[${label}] errore chiamata:`, e.message);
    return [{ claim: `Verifica sezione ${label} non riuscita`, type: 'entity', status: 'UNVERIFIABLE', found: e.message, correct: null, source: '', severity: 'low' }];
  }

  try {
    return extractJsonArray(text);
  } catch (e) {
    // Retry: chiedi solo il JSON, senza search
    try {
      const retry = await callClaude(
        [{ role: 'user', content: user }, { role: 'assistant', content: text }, { role: 'user', content: 'Rispondi SOLO con l\'array JSON dei claim, nessun altro testo.' }],
        system, false
      );
      return extractJsonArray(retry);
    } catch (e2) {
      console.error(`[${label}] JSON non parsabile:`, e2.message);
      return [{ claim: `Output non strutturato per ${label}`, type: 'entity', status: 'UNVERIFIABLE', found: text.slice(0, 200), correct: null, source: '', severity: 'low' }];
    }
  }
}

// ── Email di alert solo se ci sono contraddizioni ────────────────────────────
// ── MAIN ─────────────────────────────────────────────────────────────────────
async function main() {
  const start = Date.now();
  if (!ANTHROPIC_KEY) throw new Error('ANTHROPIC_KEY mancante');

  const edition = await loadDraft();
  if (!edition) throw new Error('Nessuna bozza da controllare');
  const sections = Array.isArray(edition.sections) ? edition.sections : [];
  if (!sections.length) throw new Error(`Edizione #${edition.num} senza sezioni`);

  console.log(`Fact-Check #${edition.num} — ${sections.length} sezioni`);

  // Le sezioni invariate dall'ultimo controllo non si rifanno: costano meno e il loro esito non cambia da una volta all'altra.
  const prev = edition.factcheck && Array.isArray(edition.factcheck.sections) ? edition.factcheck.sections : [];
  const perSection = await Promise.all(sections.map(async (sec, i) => {
    const label = sec.label || SECTION_LABELS[i] || `Sezione ${i + 1}`;
    const hash = sectionHash(sec);
    const old = prev.find(p => p && p.label === label && p.hash === hash && Array.isArray(p.claims) && p.claims.length
      && !p.claims.some(c => /non riuscita/i.test(String(c.claim || ''))));
    if (old) { console.log(`[${label}] invariata dall'ultimo controllo: nessuna nuova chiamata`); return { label, hash, reused: true, claims: old.claims }; }
    return { label, hash, claims: await checkSection(sec, label) };
  }));
  const riusate = perSection.filter(s => s.reused).length;

  const allClaims = perSection.flatMap(s => s.claims.map(c => ({ ...c, section: s.label })));
  const contradicted = allClaims.filter(c => c.status === 'CONTRADICTED');
  const unverifiable = allClaims.filter(c => c.status === 'UNVERIFIABLE');
  const verified = allClaims.filter(c => c.status === 'VERIFIED');

  const factcheck = {
    checked_at: new Date().toISOString(),
    // Impronta del testo controllato: la Control Room e la barriera pre-invio la confrontano con il testo attuale.
    content_hash: contentHash(edition),
    model: MODEL,
    status: contradicted.length ? 'contradictions' : (unverifiable.length ? 'unverifiable_present' : 'clean'),
    totals: { claims: allClaims.length, verified: verified.length, contradicted: contradicted.length, unverifiable: unverifiable.length },
    contradictions: contradicted.map(c => ({ section: c.section, claim: c.claim, correct: c.correct, source: c.source })),
    sections: perSection,
  };

  await supaFetch(`/rest/v1/editions?id=eq.${edition.id}`, {
    method: 'PATCH',
    headers: { Prefer: 'return=minimal' },
    body: JSON.stringify({ factcheck })
  });


  const summary = `#${edition.num}: ${factcheck.totals.claims} claim — ${verified.length} ok, ${contradicted.length} smentiti, ${unverifiable.length} non verificabili. Stato: ${factcheck.status}.${riusate ? ` ${riusate} sezione/i invariata/e, non rifatta/e.` : ''}`;
  await logRun('factcheck', contradicted.length ? 'contradictions' : 'success', summary, factcheck, Date.now() - start);
  console.log(summary);
}

main().catch(async e => {
  console.error('ERRORE Fact-Check:', e.message);
  await logRun('factcheck', 'error', e.message).catch(() => {});
  process.exit(1);
});
