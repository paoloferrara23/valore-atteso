// api/mcp.js — Server MCP di Valore Atteso (fase A: anteprima, nessun pagamento).
// Tutta la logica è in api/_lib/mcp-server.js (non servito, non conta nel limite di 12 funzioni).
// Questo file occupa l'ultimo posto libero in api/: se serve spazio, la logica si sposta
// come ?action= in un router esistente, senza cambiare _lib.
const { createMcp } = require('./_lib/mcp-server');

const crypto = require('crypto');
const mcp = createMcp();

// Chiavi API del livello riservato: variabile MCP_API_KEYS (separate da virgola). Senza variabile, nessuno strumento riservato.
function isPaid(req) {
  const keys = String(process.env.MCP_API_KEYS || '').split(',').map((k) => k.trim()).filter((k) => k.length >= 16);
  if (!keys.length) return false;
  const m = /^Bearer\s+(\S+)$/i.exec(String(req.headers.authorization || ''));
  if (!m) return false;
  const given = crypto.createHash('sha256').update(m[1]).digest();
  let ok = false;
  for (const k of keys) {
    const h = crypto.createHash('sha256').update(k).digest();
    if (crypto.timingSafeEqual(given, h)) ok = true;
  }
  return ok;
}

// Limite per IP, per istanza della funzione (best effort; il limite per cliente arriva con le chiavi API).
const WINDOW_MS = 60 * 1000;
const MAX_PER_WINDOW = 60;
const hits = new Map();
function allowed(ip) {
  const now = Date.now();
  const rec = hits.get(ip);
  if (!rec || now - rec.start > WINDOW_MS) { hits.set(ip, { start: now, n: 1 }); return true; }
  rec.n += 1;
  if (hits.size > 5000) hits.clear();
  return rec.n <= MAX_PER_WINDOW;
}

module.exports = async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');

  // Protezione da pagine web ostili: i client MCP non mandano Origin, i browser sì.
  const origin = req.headers.origin;
  const site = (process.env.SITE_URL || 'https://valoreatteso.com').replace(/\/$/, '');
  if (origin && origin.replace(/\/$/, '') !== site) {
    return res.status(403).json({ jsonrpc: '2.0', id: null, error: { code: -32000, message: 'Origine non consentita' } });
  }

  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ jsonrpc: '2.0', id: null, error: { code: -32000, message: 'Usa POST con una richiesta JSON-RPC.' } });
  }

  const ip = String(req.headers['x-forwarded-for'] || '').split(',')[0].trim() || 'unknown';
  if (!allowed(ip)) {
    res.setHeader('Retry-After', '60');
    return res.status(429).json({ jsonrpc: '2.0', id: null, error: { code: -32000, message: 'Troppe richieste, riprova tra un minuto.' } });
  }

  let body = req.body;
  if (typeof body === 'string') { try { body = JSON.parse(body); } catch (e) { body = undefined; } }
  if (body === undefined || body === null || typeof body !== 'object') {
    return res.status(400).json({ jsonrpc: '2.0', id: null, error: { code: -32700, message: 'JSON non valido' } });
  }

  const ctx = { paid: isPaid(req) };

  if (Array.isArray(body)) {
    if (body.length === 0 || body.length > 20) return res.status(400).json({ jsonrpc: '2.0', id: null, error: { code: -32600, message: 'Batch non valido' } });
    const out = (await Promise.all(body.map((m) => mcp.handleMessage(m, ctx)))).filter(Boolean);
    return out.length ? res.status(200).json(out) : res.status(202).end();
  }

  const out = await mcp.handleMessage(body, ctx);
  if (out === null) return res.status(202).end();
  return res.status(200).json(out);
};
