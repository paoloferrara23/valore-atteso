// api/_lib/mcp-server.js
// Server MCP di Valore Atteso (fase A: nessun pagamento, sola lettura, solo righe verificate).
// Protocollo: MCP su HTTP "streamable", risposte JSON, senza sessione, senza dipendenze.
// Dati: le stesse tabelle pubbliche di Club Intelligence (clubs, club_financials), con la chiave pubblica.
// Regola di fondo: un numero esce solo se la riga ha verified = true. Niente stime, niente righe da verificare.
'use strict';

const PROTOCOL_VERSIONS = ['2025-06-18', '2025-03-26', '2024-11-05'];
const SERVER_INFO = { name: 'valore-atteso', title: 'Valore Atteso: bilanci dei club italiani', version: '0.1.0' };
const INSTRUCTIONS =
  'Bilanci ufficiali dei club di calcio italiani, in milioni di euro, letti dai documenti dei club. ' +
  'Ogni risposta riporta stagione, perimetro (consolidato o separato), fonte e data. ' +
  'Un valore assente (null) significa dato non disponibile, mai stimato. ' +
  'Non confrontare consolidato e separato senza dirlo all\'utente.';

const FIN_COLUMNS = [
  'revenue_total', 'revenue_broadcast', 'revenue_commercial', 'revenue_matchday', 'player_trading_income',
  'wages', 'amortization', 'ebitda', 'ebit', 'net_result', 'net_debt', 'equity',
];

const METRICS = {
  revenue_total: { label: 'Ricavi totali', definizione: 'Ricavi totali del perimetro indicato. Secondo lo schema contabile del club possono comprendere o escludere le plusvalenze: vedi note.' },
  revenue_broadcast: { label: 'Ricavi da diritti TV', definizione: 'Ricavi da diritti audiovisivi e media, come classificati dal club.' },
  revenue_commercial: { label: 'Ricavi commerciali', definizione: 'Ricavi da sponsorizzazioni, pubblicità e attività commerciali, come classificati dal club.' },
  revenue_matchday: { label: 'Ricavi da gare', definizione: 'Ricavi legati alle partite: biglietti, abbonamenti e servizi di giornata.' },
  player_trading_income: { label: 'Gestione calciatori', definizione: 'Proventi dalla cessione dei diritti alle prestazioni dei calciatori (plusvalenze e voci collegate), come classificati dal club.' },
  wages: { label: 'Costo del personale', definizione: 'Costo del personale, espresso in valore assoluto (positivo).' },
  amortization: { label: 'Ammortamenti', definizione: 'Ammortamenti, espressi in valore assoluto (positivo); riguardano soprattutto i diritti alle prestazioni dei calciatori.' },
  ebitda: { label: 'EBITDA', definizione: 'Margine operativo lordo. Molti club non lo espongono con questo nome: il valore segue la definizione del club (vedi note) e non è sempre confrontabile tra club.' },
  ebit: { label: 'EBIT', definizione: 'Risultato operativo.' },
  net_result: { label: 'Risultato netto', definizione: 'Risultato netto dell\'esercizio del perimetro indicato.' },
  net_debt: { label: 'Indebitamento finanziario netto', definizione: 'Debito finanziario meno liquidità. Positivo = debito netto, negativo = cassa netta.' },
  equity: { label: 'Patrimonio netto', definizione: 'Patrimonio netto a fine esercizio.' },
};

const NOTE_COMUNI =
  'Unità: milioni di euro. null = dato non disponibile, mai stimato. ' +
  'Perimetro: consolidato e separato non si confrontano direttamente. ' +
  'Esercizio: i club con esercizio solare (per esempio Parma, Sassuolo, Torino) sono riportati come stagione 2024-25 con bilancio al 31/12/2025.';

function norm(s) {
  return String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();
}

function perimetroOf(row) {
  const p = row && row.pnl && typeof row.pnl === 'object' ? row.pnl.perimetro : null;
  if (p) return String(p).toLowerCase();
  const m = /perimetro:\s*([a-zàèéìòù]+)/i.exec((row && row.source) || '');
  return m ? m[1].toLowerCase() : null;
}

function values(row) {
  const out = {};
  for (const k of FIN_COLUMNS) out[k] = row[k] == null || row[k] === '' ? null : Number(row[k]);
  return out;
}

function createMcp(opts) {
  const o = opts || {};
  const ttlMs = o.ttlMs === undefined ? 60000 : o.ttlMs;
  let cache = null;

  // sb(path) -> array di righe, come la chiave pubblica del sito. Sostituibile nei test.
  const sb = o.sb || (async (path) => {
    const url = process.env.SUPABASE_URL;
    const key = process.env.SUPABASE_KEY;
    if (!url || !key) throw new Error('SUPABASE_URL o SUPABASE_KEY mancanti');
    const r = await fetch(url.replace(/\/$/, '') + '/rest/v1/' + path, { headers: { apikey: key, Authorization: 'Bearer ' + key } });
    if (!r.ok) throw new Error('Supabase ' + r.status);
    return r.json();
  });

  async function load() {
    if (cache && Date.now() - cache.at < ttlMs) return cache.data;
    const [clubs, fin] = await Promise.all([
      sb('clubs?select=id,slug,name,full_name,league,country&order=sort_order.asc'),
      // Solo righe verificate: è la regola di fondo del prodotto.
      sb('club_financials?select=club_id,season,' + FIN_COLUMNS.join(',') + ',source,source_date,verified,notes,pnl&verified=eq.true&order=season.desc'),
    ]);
    const data = { clubs: clubs || [], fin: (fin || []).filter((r) => r.verified === true) };
    cache = { at: Date.now(), data };
    return data;
  }

  function findClub(clubs, q) {
    const n = norm(q);
    if (!n) return null;
    return clubs.find((c) => norm(c.slug) === n || norm(c.name) === n || norm(c.full_name) === n)
      || clubs.find((c) => norm(c.name).includes(n) || n.includes(norm(c.name))) || null;
  }

  function seasonsOf(fin, clubId) {
    return fin.filter((r) => r.club_id === clubId).map((r) => r.season).sort().reverse();
  }

  const TOOLS = [
    {
      name: 'list_clubs',
      title: 'Elenco dei club e stagioni con bilancio verificato',
      description: 'Elenca i club di calcio italiani coperti e, per ciascuno, le stagioni con un bilancio verificato. Usalo per sapere quali dati esistono prima di chiederli.',
      inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    },
    {
      name: 'explain_metric',
      title: 'Definizione di una voce di bilancio',
      description: 'Spiega cosa misura una voce (per esempio ebitda o net_debt), con la convenzione dei segni usata nei dati.',
      inputSchema: { type: 'object', properties: { metric: { type: 'string', enum: Object.keys(METRICS), description: 'Codice della voce.' } }, required: ['metric'], additionalProperties: false },
    },
    {
      name: 'get_financials',
      title: 'Bilancio verificato di un club',
      description: 'Restituisce le voci di bilancio verificate di un club per una stagione, con perimetro, fonte e note. Se non esiste un bilancio verificato lo dice, senza stimare.',
      inputSchema: {
        type: 'object',
        properties: {
          club: { type: 'string', description: 'Nome o slug del club, per esempio "Lazio" o "hellas-verona".' },
          season: { type: 'string', description: 'Stagione, per esempio "2024-25". Se omessa, l\'ultima verificata.' },
        },
        required: ['club'], additionalProperties: false,
      },
    },
    {
      name: 'compare',
      title: 'Confronto tra club su una voce',
      description: 'Confronta due o più club su una voce di bilancio nella stessa stagione, segnalando quando i perimetri (consolidato o separato) non sono omogenei.',
      inputSchema: {
        type: 'object',
        properties: {
          clubs: { type: 'array', items: { type: 'string' }, minItems: 2, maxItems: 10, description: 'Nomi o slug dei club.' },
          metric: { type: 'string', enum: Object.keys(METRICS), description: 'Codice della voce.' },
          season: { type: 'string', description: 'Stagione, per esempio "2024-25". Se omessa, la più recente tra quelle verificate dei club richiesti.' },
        },
        required: ['clubs', 'metric'], additionalProperties: false,
      },
    },
  ];

  const IMPL = {
    async list_clubs() {
      const { clubs, fin } = await load();
      return {
        unita: 'milioni di euro',
        club: clubs.map((c) => ({ slug: c.slug, nome: c.name, lega: c.league, stagioni_verificate: seasonsOf(fin, c.id) })),
        note: NOTE_COMUNI,
      };
    },

    async explain_metric(args) {
      const m = METRICS[args.metric];
      if (!m) throw rpcError(-32602, 'Voce sconosciuta: ' + args.metric + '. Voci valide: ' + Object.keys(METRICS).join(', '));
      return { metric: args.metric, nome: m.label, definizione: m.definizione, unita: 'milioni di euro', note: NOTE_COMUNI };
    },

    async get_financials(args) {
      const { clubs, fin } = await load();
      const club = findClub(clubs, args.club);
      if (!club) throw toolError('Club non trovato: ' + args.club + '. Usa list_clubs per l\'elenco.');
      const seasons = seasonsOf(fin, club.id);
      const season = args.season || seasons[0];
      const row = season ? fin.find((r) => r.club_id === club.id && r.season === season) : null;
      if (!row) {
        return {
          club: club.name, stagione: args.season || null, disponibile: false,
          motivo: 'Nessun bilancio verificato per questa stagione.',
          stagioni_verificate: seasons,
        };
      }
      return {
        club: club.name, slug: club.slug, stagione: row.season, disponibile: true, verificato: true,
        unita: 'milioni di euro', perimetro: perimetroOf(row),
        valori: values(row), fonte: row.source || null, data_fonte: row.source_date || null, note: row.notes || null,
        avvertenze: [NOTE_COMUNI],
      };
    },

    async compare(args) {
      const { clubs, fin } = await load();
      if (!METRICS[args.metric]) throw rpcError(-32602, 'Voce sconosciuta: ' + args.metric);
      const wanted = Array.isArray(args.clubs) ? args.clubs : [];
      if (wanted.length < 2 || wanted.length > 10) throw rpcError(-32602, 'Servono da 2 a 10 club.');
      const found = [];
      const missing = [];
      for (const q of wanted) {
        const c = findClub(clubs, q);
        if (c && !found.includes(c)) found.push(c); else if (!c) missing.push(q);
      }
      if (found.length < 2) throw toolError('Servono almeno due club riconosciuti. Non trovati: ' + missing.join(', '));
      const season = args.season || found.flatMap((c) => seasonsOf(fin, c.id)).sort().reverse()[0];
      const rows = found.map((c) => {
        const r = fin.find((x) => x.club_id === c.id && x.season === season);
        const v = r && r[args.metric] != null ? Number(r[args.metric]) : null;
        return { club: c.name, slug: c.slug, valore: v, perimetro: r ? perimetroOf(r) : null, fonte: r ? r.source || null : null, verificato: !!r };
      });
      rows.sort((a, b) => (a.valore === null) - (b.valore === null) || (b.valore || 0) - (a.valore || 0));
      const avvertenze = [];
      const perim = new Set(rows.filter((x) => x.valore !== null).map((x) => x.perimetro || 'non indicato'));
      if (perim.size > 1) avvertenze.push('I perimetri non sono omogenei (' + [...perim].join(', ') + '): il confronto diretto va fatto con cautela.');
      const nd = rows.filter((x) => x.valore === null).map((x) => x.club);
      if (nd.length) avvertenze.push('Dato non disponibile o bilancio non verificato per: ' + nd.join(', ') + '.');
      if (missing.length) avvertenze.push('Club non riconosciuti: ' + missing.join(', ') + '.');
      if (args.metric === 'ebitda') avvertenze.push(METRICS.ebitda.definizione);
      avvertenze.push(NOTE_COMUNI);
      return { metric: args.metric, nome: METRICS[args.metric].label, stagione: season || null, unita: 'milioni di euro', classifica: rows, avvertenze };
    },
  };

  function rpcError(code, message) { const e = new Error(message); e.rpcCode = code; return e; }
  function toolError(message) { const e = new Error(message); e.toolError = true; return e; }

  function reply(id, result) { return { jsonrpc: '2.0', id, result }; }
  function fail(id, code, message) { return { jsonrpc: '2.0', id: id === undefined ? null : id, error: { code, message } }; }

  // Gestisce un messaggio JSON-RPC. Ritorna la risposta, oppure null per le notifiche.
  async function handleMessage(msg) {
    if (!msg || typeof msg !== 'object' || msg.jsonrpc !== '2.0' || typeof msg.method !== 'string') {
      return fail(msg && msg.id, -32600, 'Richiesta non valida');
    }
    const isNotification = msg.id === undefined || msg.id === null;
    if (isNotification) return null;
    try {
      switch (msg.method) {
        case 'initialize': {
          const asked = msg.params && msg.params.protocolVersion;
          const version = PROTOCOL_VERSIONS.includes(asked) ? asked : PROTOCOL_VERSIONS[0];
          return reply(msg.id, { protocolVersion: version, capabilities: { tools: { listChanged: false } }, serverInfo: SERVER_INFO, instructions: INSTRUCTIONS });
        }
        case 'ping': return reply(msg.id, {});
        case 'tools/list': return reply(msg.id, { tools: TOOLS.map((t) => Object.assign({}, t, { annotations: { readOnlyHint: true, openWorldHint: false } })) });
        case 'tools/call': {
          const p = msg.params || {};
          const impl = IMPL[p.name];
          if (!impl) return fail(msg.id, -32602, 'Strumento sconosciuto: ' + p.name);
          try {
            const out = await impl(p.arguments || {});
            return reply(msg.id, { content: [{ type: 'text', text: JSON.stringify(out, null, 2) }], structuredContent: out, isError: false });
          } catch (e) {
            if (e && e.rpcCode) return fail(msg.id, e.rpcCode, e.message);
            const text = e && e.toolError ? e.message : 'Errore interno: dati temporaneamente non disponibili.';
            return reply(msg.id, { content: [{ type: 'text', text }], isError: true });
          }
        }
        default: return fail(msg.id, -32601, 'Metodo non supportato: ' + msg.method);
      }
    } catch (e) {
      return fail(msg.id, -32603, 'Errore interno');
    }
  }

  return { handleMessage, TOOLS: TOOLS };
}

module.exports = { createMcp, METRICS, FIN_COLUMNS };
