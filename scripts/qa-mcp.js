// scripts/qa-mcp.js — QA del server MCP, senza rete e senza chiavi (dati simulati).
// Uso: node scripts/qa-mcp.js
'use strict';
const assert = require('assert');
const path = require('path');
const { createMcp } = require(path.join(__dirname, '..', 'api', '_lib', 'mcp-server.js'));

const CLUBS = [
  { id: 1, slug: 'lazio', name: 'Lazio', full_name: 'S.S. Lazio S.p.A.', league: 'Serie A', country: 'Italia' },
  { id: 2, slug: 'fiorentina', name: 'Fiorentina', full_name: 'ACF Fiorentina S.r.l.', league: 'Serie A', country: 'Italia' },
  { id: 3, slug: 'hellas-verona', name: 'Hellas Verona', full_name: 'Hellas Verona Football Club S.p.A.', league: 'Serie A', country: 'Italia' },
  { id: 4, slug: 'monza', name: 'Monza', full_name: 'AC Monza', league: 'Serie B', country: 'Italia' },
];
const base = { revenue_broadcast: null, revenue_commercial: null, revenue_matchday: null, player_trading_income: null, wages: null, amortization: null, ebitda: null, ebit: null, net_result: null, net_debt: null, equity: null, source_date: null, notes: null };
const FIN = [
  Object.assign({}, base, { club_id: 1, season: '2024-25', revenue_total: 146.04, ebitda: -16.82, source: 'Relazione finanziaria Lazio · perimetro: consolidato', verified: true, pnl: { perimetro: 'consolidato' } }),
  Object.assign({}, base, { club_id: 2, season: '2024-25', revenue_total: 198.61, ebitda: 37.56, source: 'Bilancio Fiorentina · perimetro: separato', verified: true, pnl: null }),
  Object.assign({}, base, { club_id: 3, season: '2024-25', revenue_total: 101.59, ebitda: null, source: 'Bilancio Verona · perimetro: separato', verified: true, pnl: {} }),
  // Riga NON verificata: non deve mai uscire.
  Object.assign({}, base, { club_id: 4, season: '2024-25', revenue_total: 999.99, source: 'bozza', verified: false, pnl: null }),
];

// Simula PostgREST abbastanza da rispettare il filtro verified=eq.true.
async function sb(p) {
  if (p.startsWith('clubs?')) return CLUBS;
  if (p.startsWith('club_financials?')) return p.includes('verified=eq.true') ? FIN.filter((r) => r.verified) : FIN;
  throw new Error('percorso inatteso ' + p);
}

(async () => {
  const mcp = createMcp({ sb, ttlMs: 0 });
  const call = (id, method, params) => mcp.handleMessage({ jsonrpc: '2.0', id, method, params });
  const tool = async (name, args) => {
    const r = await call(99, 'tools/call', { name, arguments: args });
    return r;
  };
  const payload = (r) => r.result.structuredContent;
  let n = 0;
  const ok = (name, fn) => Promise.resolve().then(fn).then(() => { n++; console.log('ok   ' + name); }, (e) => { console.error('FAIL ' + name + ': ' + e.message); process.exitCode = 1; });

  await ok('initialize: negozia la versione e annuncia gli strumenti', async () => {
    const r = await call(1, 'initialize', { protocolVersion: '2025-03-26', capabilities: {}, clientInfo: { name: 't', version: '1' } });
    assert.strictEqual(r.result.protocolVersion, '2025-03-26');
    assert.ok(r.result.capabilities.tools);
    const r2 = await call(2, 'initialize', { protocolVersion: '1999-01-01' });
    assert.strictEqual(r2.result.protocolVersion, '2025-06-18');
  });

  await ok('notifiche: nessuna risposta', async () => {
    assert.strictEqual(await mcp.handleMessage({ jsonrpc: '2.0', method: 'notifications/initialized' }), null);
  });

  await ok('tools/list: sette strumenti in sola lettura (tre riservati)', async () => {
    const r = await call(3, 'tools/list');
    assert.deepStrictEqual(r.result.tools.map((t) => t.name), ['list_clubs', 'explain_metric', 'get_financials', 'compare', 'get_line_items', 'compare_line_items', 'get_sources']);
    assert.ok(r.result.tools.every((t) => t.annotations.readOnlyHint === true && t.inputSchema.type === 'object'));
  });

  await ok('list_clubs: stagioni solo dalle righe verificate', async () => {
    const p = payload(await tool('list_clubs', {}));
    assert.deepStrictEqual(p.club.find((c) => c.slug === 'lazio').stagioni_verificate, ['2024-25']);
    assert.deepStrictEqual(p.club.find((c) => c.slug === 'monza').stagioni_verificate, []);
  });

  await ok('get_financials: valori, perimetro e fonte', async () => {
    const p = payload(await tool('get_financials', { club: 'lazio' }));
    assert.strictEqual(p.valori.revenue_total, 146.04);
    assert.strictEqual(p.perimetro, 'consolidato');
    assert.ok(p.fonte.includes('Lazio'));
    assert.strictEqual(p.valori.wages, null);
    const f = payload(await tool('get_financials', { club: 'Fiorentina', season: '2024-25' }));
    assert.strictEqual(f.perimetro, 'separato'); // letto dal testo della fonte
  });

  await ok('get_financials: nome con trattino e accenti', async () => {
    const p = payload(await tool('get_financials', { club: 'Hellas Verona' }));
    assert.strictEqual(p.slug, 'hellas-verona');
  });

  await ok('get_financials: riga non verificata non esce mai', async () => {
    const r = await tool('get_financials', { club: 'Monza' });
    const p = payload(r);
    assert.strictEqual(p.disponibile, false);
    assert.ok(!JSON.stringify(r).includes('999.99'));
  });

  await ok('get_financials: stagione assente e club sconosciuto', async () => {
    const p = payload(await tool('get_financials', { club: 'Lazio', season: '2025-26' }));
    assert.strictEqual(p.disponibile, false);
    assert.deepStrictEqual(p.stagioni_verificate, ['2024-25']);
    const r = await tool('get_financials', { club: 'Squadra Inventata' });
    assert.strictEqual(r.result.isError, true);
  });

  await ok('compare: ordina, mette n.d. in fondo e avvisa sui perimetri misti', async () => {
    const p = payload(await tool('compare', { clubs: ['Lazio', 'Fiorentina', 'Hellas Verona'], metric: 'ebitda' }));
    assert.deepStrictEqual(p.classifica.map((x) => x.slug), ['fiorentina', 'lazio', 'hellas-verona']);
    assert.strictEqual(p.classifica[2].valore, null);
    assert.ok(p.avvertenze.some((a) => a.includes('perimetri non sono omogenei')));
    assert.ok(p.avvertenze.some((a) => a.includes('non disponibile')));
  });

  await ok('compare: club non verificato resta senza numero', async () => {
    const r = await tool('compare', { clubs: ['Lazio', 'Monza'], metric: 'revenue_total' });
    assert.ok(!JSON.stringify(r).includes('999.99'));
    assert.strictEqual(payload(r).classifica.find((x) => x.slug === 'monza').valore, null);
  });

  await ok('compare: parametri errati', async () => {
    const r1 = await tool('compare', { clubs: ['Lazio'], metric: 'ebitda' });
    assert.ok(r1.error && r1.error.code === -32602);
    const r2 = await tool('compare', { clubs: ['Lazio', 'Fiorentina'], metric: 'inventata' });
    assert.ok(r2.error && r2.error.code === -32602);
  });

  await ok('explain_metric: definizione e segno del debito', async () => {
    const p = payload(await tool('explain_metric', { metric: 'net_debt' }));
    assert.ok(p.definizione.includes('Positivo = debito netto'));
  });

  await ok('errori di protocollo', async () => {
    assert.strictEqual((await call(5, 'metodo/inesistente')).error.code, -32601);
    assert.strictEqual((await tool('non_esiste', {})).error.code, -32602);
    assert.strictEqual((await mcp.handleMessage({ foo: 1 })).error.code, -32600);
  });

  await ok('guasto del database: messaggio generico, nessun dettaglio interno', async () => {
    const bad = createMcp({ sb: async () => { throw new Error('connection string postgres://segreto'); }, ttlMs: 0 });
    const r = await bad.handleMessage({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'list_clubs', arguments: {} } });
    assert.strictEqual(r.result.isError, true);
    assert.ok(!JSON.stringify(r).includes('segreto'));
  });

  // ---- Livello riservato ----
  const V = (o) => Object.assign({ unita: 'migliaia di euro', valore_euro: null, perimetro: 'separato', principi_contabili: 'OIC', url: 'https://x.it/b.pdf', pagina_documento: '10', documento_origine: 'Bilancio.pdf', id_documento: 'D1', lettore_1: 'A', data_prima_lettura: '2026-11-01', lettore_2: 'B', data_seconda_lettura: '2026-11-02', valore_seconda_lettura: null, stato_dettaglio: null, motivo_non_disponibile: null }, o);
  const VOCI = [
    V({ id_riga: 'L1', club: 'Lazio', esercizio: '2024/25', voce: 'Ricavi', codice_voce: 'REVENUE', valore: 100, valore_euro: 100000, stato_verifica: 'verificato', principi_contabili: 'IFRS', perimetro: 'consolidato' }),
    V({ id_riga: 'L2', club: 'Lazio', esercizio: '2024/25', voce: 'Ammortamenti', codice_voce: 'AMORT', valore: 5, stato_verifica: 'da verificare' }),
    V({ id_riga: 'L3', club: 'Lazio', esercizio: '2024/25', voce: 'Stipendi', codice_voce: 'WAGES', valore: null, stato_verifica: 'non disponibile', motivo_non_disponibile: 'Non esposto' }),
    V({ id_riga: 'L4', club: 'Lazio', esercizio: '2024/25', voce: 'Altro', codice_voce: 'OTHER', valore: 9, stato_verifica: 'superato' }),
    V({ id_riga: 'F1', club: 'Fiorentina', esercizio: '2024/25', voce: 'Ricavi', codice_voce: 'REVENUE', valore: 90, valore_euro: 90000, stato_verifica: 'calcolato VA' }),
  ];
  const DOCS = [{ id_documento: 'D0', club: 'Lazio', esercizio: '2024/25', data_chiusura: '2025-06-30', tipo_documento: 'Verbale assemblea', perimetro: 'consolidato', principi_contabili: 'IFRS', societa_emittente: 'S.S. Lazio', fonte: 'x', url: 'https://x.it/v.pdf', stato_approvazione: 'approvato', note: null }, { id_documento: 'D2', club: 'Lazio', esercizio: '2024/25', data_chiusura: '2025-06-30', tipo_documento: 'ESEF (inline XBRL)', perimetro: 'consolidato', principi_contabili: 'IFRS', societa_emittente: 'S.S. Lazio', fonte: 'x', url: 'https://x.it/e.xhtml', stato_approvazione: 'approvato', note: null }, { id_documento: 'D1', club: 'Lazio', esercizio: '2024/25', data_chiusura: '2025-06-30', tipo_documento: 'Bilancio', perimetro: 'consolidato', principi_contabili: 'IFRS', societa_emittente: 'S.S. Lazio', fonte: 'Sito club', url: 'https://x.it/b.pdf', stato_approvazione: 'approvato', note: null }];
  const sbPrivate = async (p) => (p.startsWith('bilanci_voci?') ? VOCI : p.startsWith('bilanci_documenti?') ? DOCS : (() => { throw new Error('percorso inatteso ' + p); })());
  const pm = createMcp({ sb, sbPrivate, ttlMs: 0 });
  const pcall = (name, args, ctx) => pm.handleMessage({ jsonrpc: '2.0', id: 7, method: 'tools/call', params: { name, arguments: args } }, ctx);

  await ok('riservati: senza chiave rifiutati con messaggio chiaro', async () => {
    for (const n of ['get_line_items', 'compare_line_items', 'get_sources']) {
      const r = await pcall(n, { club: 'Lazio', clubs: ['Lazio', 'Fiorentina'], codice_voce: 'REVENUE' }, { paid: false });
      assert.strictEqual(r.result.isError, true);
      assert.ok(JSON.stringify(r).includes('chiave API'));
    }
    const r = await pcall('get_line_items', { club: 'Lazio' });
    assert.strictEqual(r.result.isError, true);
  });

  await ok('get_line_items: solo verificato e calcolato VA, con fonte e pagina', async () => {
    const p = (await pcall('get_line_items', { club: 'Lazio', season: '2024-25' }, { paid: true })).result.structuredContent;
    assert.strictEqual(p.voci_totali, 1);
    assert.strictEqual(p.sezioni[0].voci[0].codice_voce, 'REVENUE');
    assert.strictEqual(p.sezioni[0].voci[0].fonte.pagina, '10');
    assert.strictEqual(p.non_disponibili[0].motivo, 'Non esposto');
    assert.deepStrictEqual(p.voci_escluse_perche_non_verificate, { 'da verificare': 1, superato: 1 });
    assert.ok(!JSON.stringify(p).includes('"valore":5,'));
  });

  await ok('stagione: «2024/25 (esercizio solare 2025)» risponde a 2024/25 e indica il periodo coperto', async () => {
    const saved = VOCI.slice();
    VOCI.push(V({ id_riga: 'P1', club: 'Parma', esercizio: '2024/25 (esercizio solare 2025)', voce: 'Ricavi TV', codice_voce: 'RIC_TV', valore: 5, stato_verifica: 'verificato' }), V({ id_riga: 'P2', club: 'Parma', esercizio: '31/12/2024 (SUPERATO come 2024/25)', voce: 'Ricavi TV', codice_voce: 'RIC_TV', valore: 4, stato_verifica: 'superato' }));
    const p = (await pcall('get_line_items', { club: 'Parma', season: '2024/25' }, { paid: true })).result.structuredContent;
    const q = (await pcall('get_line_items', { club: 'Parma' }, { paid: true })).result.structuredContent;
    VOCI.length = 0; VOCI.push(...saved);
    assert.strictEqual(p.disponibile, true);
    assert.deepStrictEqual(p.periodo_coperto, ['esercizio solare 2025']);
    assert.strictEqual(q.stagione, '2024/25');
  });

  await ok('get_line_items: un calcolato VA su voci non verificate non si mostra', async () => {
    const saved = VOCI.slice();
    VOCI.push(V({ id_riga: 'L8', club: 'Lazio', esercizio: '2024/25', voce: 'Altri ricavi', codice_voce: 'ALTRI_RICAVI', valore: 3, stato_verifica: 'calcolato VA', note: 'Formula: x. ATTENZIONE: input non tutti verificati (RIC_TOT).' }));
    const p = (await pcall('get_line_items', { club: 'Lazio' }, { paid: true })).result.structuredContent;
    VOCI.length = 0; VOCI.push(...saved);
    assert.ok(!JSON.stringify(p.sezioni).includes('ALTRI_RICAVI'));
    assert.strictEqual(p.voci_escluse_perche_non_verificate['calcolato VA su voci non verificate'], 1);
  });

  await ok('get_sources: nessuna nota interna, formato indicato', async () => {
    const p = (await pcall('get_sources', { club: 'Lazio' }, { paid: true })).result.structuredContent;
    assert.ok(p.documenti.every((d) => !('note' in d) && d.formato));
  });

  await ok('get_line_items: sezioni nell\'ordine della riclassifica', async () => {
    const saved = VOCI.slice();
    VOCI.push(V({ id_riga: 'L5', club: 'Lazio', esercizio: '2024/25', voce: 'Risultato netto', codice_voce: 'RIS_NETTO', valore: 1, stato_verifica: 'verificato' }), V({ id_riga: 'L6', club: 'Lazio', esercizio: '2024/25', voce: 'Ricavi TV', codice_voce: 'RIC_TV', valore: 50, stato_verifica: 'verificato' }), V({ id_riga: 'L7', club: 'Lazio', esercizio: '2024/25', voce: 'Strana', codice_voce: 'NUOVA', valore: 2, stato_verifica: 'verificato' }));
    const p = (await pcall('get_line_items', { club: 'Lazio' }, { paid: true })).result.structuredContent;
    VOCI.length = 0; VOCI.push(...saved);
    assert.deepStrictEqual(p.sezioni.map((x) => x.sezione), ['Ricavi', 'Margini e risultato', 'Altre voci']);
    assert.deepStrictEqual(p.sezioni[0].voci.map((v) => v.codice_voce), ['RIC_TV']);
    assert.deepStrictEqual(p.sezioni[2].voci.map((v) => v.codice_voce).sort(), ['NUOVA', 'REVENUE']);
  });

  await ok('compare_line_items: avvertenze su perimetro, principi e calcolato VA', async () => {
    const p = (await pcall('compare_line_items', { clubs: ['Lazio', 'Fiorentina'], codice_voce: 'revenue', season: '2024/25' }, { paid: true })).result.structuredContent;
    assert.strictEqual(p.classifica[0].club, 'Lazio');
    const w = p.avvertenze.join(' ');
    assert.ok(w.includes('Perimetri diversi') && w.includes('Principi contabili diversi') && w.includes('calcolato VA'));
  });

  await ok('get_sources: documenti con link pubblico, nessun link Drive', async () => {
    const p = (await pcall('get_sources', { club: 'Lazio' }, { paid: true })).result.structuredContent;
    assert.strictEqual(p.documenti.length, 3);
    assert.strictEqual(p.documenti[0].id_documento, 'D2');
    assert.strictEqual(p.documenti[0].contiene_dati_di_bilancio, true);
    assert.strictEqual(p.documenti[2].contiene_dati_di_bilancio, false);
    assert.ok(!JSON.stringify(p).includes('drive.google'));
  });

  await ok('strumenti gratuiti restano aperti senza chiave', async () => {
    const r = await pcall('list_clubs', {}, { paid: false });
    assert.ok(!r.result.isError);
  });

  await ok('guasto del livello riservato: nessun dettaglio interno', async () => {
    const bad = createMcp({ sb, sbPrivate: async () => { throw new Error('service key eyJsegreto'); }, ttlMs: 0 });
    const r = await bad.handleMessage({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'get_sources', arguments: { club: 'Lazio' } } }, { paid: true });
    assert.strictEqual(r.result.isError, true);
    assert.ok(!JSON.stringify(r).includes('segreto'));
  });

  console.log(process.exitCode ? '\nQA MCP: FALLITA' : '\nQA MCP: ' + n + ' controlli superati');
})();
