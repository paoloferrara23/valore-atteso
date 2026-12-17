// api/_lib/mcp-server.js
// Server MCP di Valore Atteso (fase A: nessun pagamento, sola lettura, solo righe verificate).
// Protocollo: MCP su HTTP "streamable", risposte JSON, senza sessione, senza dipendenze.
// Dati: le stesse tabelle pubbliche di Club Intelligence (clubs, club_financials), con la chiave pubblica.
// Regola di fondo: un numero esce solo se la riga ha verified = true. Niente stime, niente righe da verificare.
'use strict';

const PROTOCOL_VERSIONS = ['2025-06-18', '2025-03-26', '2024-11-05'];
const SERVER_INFO = { name: 'valore-atteso', title: 'Valore Atteso', version: '0.1.0' };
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
  'Esercizio: i club con esercizio solare (per esempio Parma, Sassuolo, Torino) sono riportati come stagione 2024-25 con bilancio al 31/12/2025. ' +
  'Elaborazione di Valore Atteso da documenti pubblici: non sostituisce il documento ufficiale, è fornita senza garanzie e non è consulenza finanziaria. Condizioni: valoreatteso.com/mcp.';

// Gli strumenti riservati danno valori in euro (valore_euro), non in milioni.
const NOTE_RISERVATI = NOTE_COMUNI.replace('Unità: milioni di euro.', 'Unità: euro nel campo valore_euro; il campo valore è nell\'unità del documento indicata in unita.');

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
  // Pagamento a chiamata (x402, solo rete di prova): spento se mancano le variabili X402_*.
  const x402 = o.x402 || require('./x402').createX402();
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

  // Dati riservati: tabelle chiuse al pubblico (bilanci_voci, bilanci_documenti), solo con la chiave di servizio.
  const sbPrivate = o.sbPrivate || (async (path) => {
    const url = process.env.SUPABASE_URL;
    const key = require('./admin-auth').serviceKey();
    if (!url || !key) throw new Error('chiave di servizio mancante');
    const rows = [];
    for (let from = 0; ; from += 1000) {
      const r = await fetch(url.replace(/\/$/, '') + '/rest/v1/' + path, { headers: { apikey: key, Authorization: 'Bearer ' + key, Range: from + '-' + (from + 999), 'Range-Unit': 'items' } });
      if (!r.ok) throw new Error('Supabase ' + r.status);
      const page = await r.json();
      rows.push(...page);
      if (page.length < 1000) break;
    }
    return rows;
  });
  let pcache = null;
  async function loadPrivate() {
    if (pcache && Date.now() - pcache.at < ttlMs) return pcache.data;
    const vcols = 'id_riga,club,esercizio,voce,codice_voce,valore,unita,valore_euro,perimetro,principi_contabili,documento_origine,id_documento,url,pagina_documento,data_prima_lettura,lettore_1,valore_seconda_lettura,data_seconda_lettura,lettore_2,stato_verifica,stato_dettaglio,motivo_non_disponibile,note_principi_contabili,note';
    const dcols = 'id_documento,club,esercizio,data_chiusura,tipo_documento,perimetro,principi_contabili,societa_emittente,fonte,url,nota_pubblica';
    const [voci, docs] = await Promise.all([
      sbPrivate('bilanci_voci?select=' + vcols + '&order=id_riga.asc'),
      sbPrivate('bilanci_documenti?select=' + dcols + '&order=id_documento.asc'),
    ]);
    const data = { voci: voci || [], docs: docs || [] };
    pcache = { at: Date.now(), data };
    return data;
  }
  // «2024-25» e «2024/25» sono la stessa stagione.
  const normSeason = (x) => (x ? String(x).trim().replace('-', '/') : null);
  const VISIBILI = ['verificato', 'calcolato VA'];
  // Un valore «calcolato VA» che parte da voci non ancora verificate non si mostra:
  // sarebbe un numero senza garanzia presentato come controllato.
  const mostrabile = (r) => VISIBILI.includes(r.stato_verifica)
    && !(r.stato_verifica === 'calcolato VA' && /input non tutti verificati/i.test(r.note || ''));
  function findPrivateClub(rows, q) {
    const n = norm(q);
    if (!n) return null;
    const names = [...new Set(rows.map((r) => r.club))];
    return names.find((c) => norm(c) === n) || names.find((c) => norm(c).includes(n) || n.includes(norm(c))) || null;
  }
  // «2024/25 (esercizio solare 2025)» è la stagione 2024/25: la parte tra parentesi è il periodo coperto.
  // Le etichette che non iniziano con una stagione (es. «31/12/2024 (SUPERATO come 2024/25)») sono righe superate.
  const seasonKey = (e) => { const m = /^(\d{4}\/\d{2})(?!\d)/.exec(String(e || '').trim()); return m ? m[1] : null; };
  const periodoCoperto = (e) => { const m = /\(([^)]*)\)\s*$/.exec(String(e || '')); return m ? m[1] : null; };
  function seasonsOfPrivate(rows, club) {
    return [...new Set(rows.filter((r) => r.club === club).map((r) => seasonKey(r.esercizio)).filter(Boolean))].sort().reverse();
  }
  function lineItem(r) {
    return {
      codice_voce: r.codice_voce, voce: r.voce,
      valore: r.valore, unita: r.unita, valore_euro: r.valore_euro,
      perimetro: r.perimetro, principi_contabili: r.principi_contabili,
      stato_verifica: r.stato_verifica,
      fonte: { documento: r.documento_origine, id_documento: r.id_documento, url: r.url, pagina: r.pagina_documento },
      letture: {
        prima: { lettore: r.lettore_1, data: r.data_prima_lettura },
        seconda: { lettore: r.lettore_2, data: r.data_seconda_lettura, valore: r.valore_seconda_lettura },
      },
      note: r.note, note_principi_contabili: r.note_principi_contabili,
    };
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

  const PAID = new Set(['get_line_items', 'compare_line_items', 'get_sources']);
  const RISERVATO = ' [Riservato ai clienti con chiave API]';
  TOOLS.push(
    {
      name: 'get_line_items',
      title: 'Voci di bilancio con fonte e pagina' + RISERVATO,
      description: 'Tutte le voci disponibili di un club per una stagione (fino a 20), ciascuna con valore, unità, perimetro, principi contabili, documento, pagina, stato di verifica e doppia lettura. Esclude le voci non verificate. Riservato ai clienti con chiave API.',
      inputSchema: {
        type: 'object',
        properties: {
          club: { type: 'string', description: 'Nome del club, per esempio "Lazio".' },
          season: { type: 'string', description: 'Stagione, per esempio "2024/25". Se omessa, l\'ultima.' },
          perimetro: { type: 'string', description: 'Facoltativo: "consolidato" o "separato".' },
          codici: { type: 'array', items: { type: 'string' }, description: 'Facoltativo: solo questi codici voce, per esempio ["RIC_TOT","EBITDA"].' },
        },
        required: ['club'], additionalProperties: false,
      },
    },
    {
      name: 'compare_line_items',
      title: 'Confronto di una voce tra club, con fonti' + RISERVATO,
      description: 'Confronta una voce (per codice) tra due o più club nella stessa stagione, con perimetro, principi contabili, documento e pagina per ogni valore, e avvisi su confronti non omogenei. Riservato ai clienti con chiave API.',
      inputSchema: {
        type: 'object',
        properties: {
          clubs: { type: 'array', items: { type: 'string' }, minItems: 2, maxItems: 10 },
          codice_voce: { type: 'string', description: 'Codice della voce, per esempio "RIC_TOT".' },
          season: { type: 'string', description: 'Stagione, per esempio "2024/25". Se omessa, la più recente comune.' },
          perimetro: { type: 'string', description: 'Facoltativo: "consolidato" o "separato".' },
        },
        required: ['clubs', 'codice_voce'], additionalProperties: false,
      },
    },
    {
      name: 'get_sources',
      title: 'Documenti ufficiali di un club' + RISERVATO,
      description: 'Elenca i documenti ufficiali (bilanci e relazioni) da cui sono lette le voci di un club: tipo, perimetro, principi contabili, emittente e link pubblico. Riservato ai clienti con chiave API.',
      inputSchema: {
        type: 'object',
        properties: { club: { type: 'string' }, season: { type: 'string', description: 'Facoltativo, per esempio "2024/25".' } },
        required: ['club'], additionalProperties: false,
      },
    },
  );

  // Riclassifica VA: sezioni e ordine delle voci, come nella banca dati.
  const RICLASSIFICA = [
    ['Ricavi', ['RIC_TV', 'RIC_COMM', 'RIC_GARE', 'ALTRI_RICAVI', 'RIC_TOT', 'PLUS_CALC', 'RIC_TOT_CON_PLUS']],
    ['Costi operativi', ['COSTO_PERS', 'COSTI_MATERIE', 'COSTI_SERVIZI', 'COSTI_GODIMENTO_BENI_TERZI', 'ONERI_DIVERSI', 'ACCANTONAMENTI', 'SVALUTAZIONI', 'COSTI_PROD']],
    ['Ammortamenti', ['AMM_DIR', 'AMM_TOT']],
    ['Margini e risultato', ['EBITDA', 'EBITDA_VA', 'EBIT', 'PROVENTI_FIN', 'ONERI_FIN', 'RIS_ANTE_IMP', 'IMPOSTE', 'RIS_NETTO']],
    ['Stato patrimoniale', ['DIR_CALC_NETTI', 'ATT_CORRENTI', 'PASS_CORRENTI', 'TOT_ATTIVO', 'PN']],
    ['Indebitamento e liquidità', ['DISP_LIQ', 'DEB_FIN_LORDO', 'IND_FIN_NETTO', 'PFN_VA']],
    ['Flussi di cassa', ['CF_OPER']],
  ];
  function riclassifica(items) {
    const byCode = {}; items.forEach((i) => { (byCode[i.codice_voce] = byCode[i.codice_voce] || []).push(i); });
    const used = new Set(); const out = [];
    for (const [nome, codes] of RICLASSIFICA) {
      const voci = [];
      codes.forEach((c) => { if (byCode[c]) { voci.push(...byCode[c]); used.add(c); } });
      if (voci.length) out.push({ sezione: nome, voci });
    }
    const resto = items.filter((i) => !used.has(i.codice_voce));
    if (resto.length) out.push({ sezione: 'Altre voci', voci: resto });
    return out;
  }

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

    async get_line_items(args) {
      const { voci } = await loadPrivate();
      const club = findPrivateClub(voci, args.club);
      if (!club) throw toolError('Club non trovato: ' + args.club);
      const seasons = seasonsOfPrivate(voci, club);
      const season = normSeason(args.season) || seasons[0];
      let rows = voci.filter((r) => r.club === club && seasonKey(r.esercizio) === season);
      if (args.perimetro) rows = rows.filter((r) => norm(r.perimetro).startsWith(norm(args.perimetro)));
      if (Array.isArray(args.codici) && args.codici.length) { const set = new Set(args.codici.map((c) => String(c).toUpperCase())); rows = rows.filter((r) => set.has(String(r.codice_voce).toUpperCase())); }
      if (!rows.length) return { club, stagione: season, disponibile: false, stagioni_presenti: seasons, motivo: 'Nessuna voce per questa combinazione.' };
      const visibili = rows.filter(mostrabile);
      const nonDisp = rows.filter((r) => r.stato_verifica === 'non disponibile');
      const omesse = {};
      rows.filter((r) => !mostrabile(r) && r.stato_verifica !== 'non disponibile').forEach((r) => { const k = r.stato_verifica === 'calcolato VA' ? 'calcolato VA su voci non verificate' : r.stato_verifica; omesse[k] = (omesse[k] || 0) + 1; });
      return {
        club, stagione: season, disponibile: true,
        periodo_coperto: [...new Set(visibili.map((r) => periodoCoperto(r.esercizio)).filter(Boolean))],
        perimetri: [...new Set(visibili.map((r) => r.perimetro))],
        sezioni: riclassifica(visibili.map(lineItem)),
        voci_totali: visibili.length,
        non_disponibili: nonDisp.map((r) => ({ codice_voce: r.codice_voce, voce: r.voce, perimetro: r.perimetro, motivo: r.motivo_non_disponibile || 'Non esposto nel documento' })),
        voci_escluse_perche_non_verificate: omesse,
        avvertenze: ['«calcolato VA» = valore ricostruito da Valore Atteso a partire da voci verificate, con il calcolo indicato nelle note.', NOTE_RISERVATI],
      };
    },

    async compare_line_items(args) {
      const { voci } = await loadPrivate();
      const wanted = Array.isArray(args.clubs) ? args.clubs : [];
      if (wanted.length < 2 || wanted.length > 10) throw rpcError(-32602, 'Servono da 2 a 10 club.');
      const codice = String(args.codice_voce || '').toUpperCase();
      if (!codice) throw rpcError(-32602, 'codice_voce mancante');
      const found = []; const missing = [];
      for (const q of wanted) { const c = findPrivateClub(voci, q); if (c && !found.includes(c)) found.push(c); else if (!c) missing.push(q); }
      if (found.length < 2) throw toolError('Servono almeno due club riconosciuti. Non trovati: ' + missing.join(', '));
      const season = normSeason(args.season) || found.flatMap((c) => seasonsOfPrivate(voci, c)).sort().reverse()[0];
      const righe = found.map((c) => {
        let rows = voci.filter((r) => r.club === c && seasonKey(r.esercizio) === season && String(r.codice_voce).toUpperCase() === codice);
        if (args.perimetro) rows = rows.filter((r) => norm(r.perimetro).startsWith(norm(args.perimetro)));
        const r = rows.find(mostrabile);
        if (!r) {
          const nd = rows.find((x) => x.stato_verifica === 'non disponibile');
          return { club: c, valore: null, motivo: nd ? (nd.motivo_non_disponibile || 'Non esposto nel documento') : 'Nessun valore verificato' };
        }
        return Object.assign({ club: c }, lineItem(r));
      });
      righe.sort((a, b) => (a.valore === null || a.valore === undefined) - (b.valore === null || b.valore === undefined) || ((b.valore_euro != null ? b.valore_euro : b.valore) || 0) - ((a.valore_euro != null ? a.valore_euro : a.valore) || 0));
      const conValore = righe.filter((x) => x.valore !== null && x.valore !== undefined);
      const avvertenze = [];
      const set = (k) => new Set(conValore.map((x) => x[k] || 'non indicato'));
      if (set('perimetro').size > 1) avvertenze.push('Perimetri diversi (' + [...set('perimetro')].join(', ') + '): confronto non omogeneo.');
      if (set('principi_contabili').size > 1) avvertenze.push('Principi contabili diversi (' + [...set('principi_contabili')].join(', ') + '): le voci possono non essere comparabili (per esempio plusvalenze e ricavi).');
      if (set('unita').size > 1) avvertenze.push('Unità diverse (' + [...set('unita')].join(', ') + '): usa valore_euro quando presente.');
      if (conValore.some((x) => x.stato_verifica === 'calcolato VA')) avvertenze.push('Almeno un valore è «calcolato VA»: ricostruito da Valore Atteso, vedi note.');
      const nd = righe.filter((x) => x.valore === null || x.valore === undefined).map((x) => x.club);
      if (nd.length) avvertenze.push('Valore non disponibile o non verificato per: ' + nd.join(', ') + '.');
      if (missing.length) avvertenze.push('Club non riconosciuti: ' + missing.join(', ') + '.');
      avvertenze.push(NOTE_RISERVATI);
      return { codice_voce: codice, stagione: season || null, classifica: righe, avvertenze };
    },

    async get_sources(args) {
      const { voci, docs } = await loadPrivate();
      const club = findPrivateClub(docs.concat(voci), args.club);
      if (!club) throw toolError('Club non trovato: ' + args.club);
      const season = normSeason(args.season);
      const docSeason = new Map();
      voci.forEach((v) => { const k = seasonKey(v.esercizio); if (k && v.id_documento && !docSeason.has(v.id_documento)) docSeason.set(v.id_documento, k); });
      const seasonOfDoc = (d) => docSeason.get(d.id_documento) || seasonKey(d.esercizio) || null;
      const rows = docs.filter((d) => d.club === club && (!season || seasonOfDoc(d) === season));
      // Prima i documenti con i dati (ESEF, relazione finanziaria, bilancio), poi revisione e verbali.
      const prio = (d) => { const t = norm(d.tipo_documento); return /esef|xbrl/.test(t) ? 0 : /relazione finanziaria|rfa|bilancio/.test(t) ? 1 : /revisione/.test(t) ? 2 : 3; };
      const sorted = rows.slice().sort((a, b) => prio(a) - prio(b) || String(b.esercizio).localeCompare(String(a.esercizio)));
      return {
        club, stagione: season || 'tutte', documenti_totali: sorted.length,
        documenti: sorted.map((d) => {
          return { id_documento: d.id_documento, stagione: seasonOfDoc(d), periodo_coperto: periodoCoperto(d.esercizio) || (d.data_chiusura ? 'chiusura al ' + d.data_chiusura : null), data_chiusura: d.data_chiusura, tipo: d.tipo_documento, perimetro: d.perimetro, principi_contabili: d.principi_contabili, emittente: d.societa_emittente, fonte: d.fonte, url: d.url, nota: d.nota_pubblica || null, formato: /scansion|solo immagine|immagine/i.test(d.nota_pubblica || '') ? 'scansione (testo estratto con OCR e riletto)' : 'testuale', contiene_dati_di_bilancio: prio(d) <= 1 };
        }),
        suggerimento: 'Per i valori usa get_line_items (voce, pagina e doppia lettura già inclusi) o compare_line_items; i documenti servono per verificare la fonte.',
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

  function paymentError(id, pr) { return reply(id, { content: [{ type: 'text', text: JSON.stringify(pr) }], structuredContent: pr, isError: true }); }
  function reply(id, result) { return { jsonrpc: '2.0', id, result }; }
  function fail(id, code, message) { return { jsonrpc: '2.0', id: id === undefined ? null : id, error: { code, message } }; }

  // Gestisce un messaggio JSON-RPC. Ritorna la risposta, oppure null per le notifiche.
  async function handleMessage(msg, ctx) {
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
          let pay = null; // pagamento a chiamata (x402), solo se non c'è una chiave API
          if (PAID.has(p.name) && !(ctx && ctx.paid) && x402 && x402.enabled) {
            const payload = p._meta && p._meta['x402/payment'];
            if (!payload) return paymentError(msg.id, x402.paymentRequired(p.name));
            const v = await x402.verify(payload, p.name);
            if (!v.ok) return paymentError(msg.id, x402.paymentRequired(p.name, v.reason));
            pay = payload;
          } else if (PAID.has(p.name) && !(ctx && ctx.paid)) {
            return reply(msg.id, { content: [{ type: 'text', text: 'Strumento riservato ai clienti con chiave API. Per ottenere una chiave scrivi a info@valoreatteso.com. Gli strumenti list_clubs, explain_metric, get_financials e compare sono liberi.' }], isError: true });
          }
          try {
            const out = await impl(p.arguments || {});
            const res = { content: [{ type: 'text', text: JSON.stringify(out, null, 2) }], structuredContent: out, isError: false };
            if (pay) {
              // si incassa solo dopo che lo strumento ha risposto; se l'incasso fallisce non si consegna il dato
              const st = await x402.settle(pay);
              if (!st.ok) return paymentError(msg.id, x402.paymentRequired(p.name, st.reason));
              res._meta = { 'x402/payment-response': st.response };
            }
            return reply(msg.id, res);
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
