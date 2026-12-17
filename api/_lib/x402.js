// api/_lib/x402.js — Pagamento a chiamata (protocollo x402) per gli strumenti riservati del server MCP.
// MODALITÀ PROVA: accetta solo la rete di prova Base Sepolia (eip155:84532), cioè denaro finto.
// Una rete reale si può usare solo con X402_ALLOW_MAINNET=yes, da impostare dopo i pareri (CLAUDE.md, mcp-server.md).
// Specifica: x402 v2, trasporto MCP (pagamento in params._meta["x402/payment"], esito in result._meta["x402/payment-response"]).
//
// Variabili d'ambiente (nomi, mai valori):
//   X402_PAY_TO        indirizzo pubblico che riceve i pagamenti (0x...). Senza, il pagamento a chiamata è spento.
//   X402_PRICE_USD     prezzo per chiamata in dollari (default 0.05).
//   X402_NETWORK       rete CAIP-2 (default eip155:84532, prova).
//   X402_ASSET         indirizzo del token USDC sulla rete (default USDC di Base Sepolia).
//   X402_FACILITATOR   URL del facilitatore (default https://x402.org/facilitator, di prova).
//   X402_ALLOW_MAINNET yes per consentire reti diverse da quella di prova.

const TEST_NETWORK = 'eip155:84532';
const TEST_USDC = '0x036CbD53842c5426634e7929541eC2318f3dCF7e';

function config(env = process.env) {
  const payTo = String(env.X402_PAY_TO || '').trim();
  const network = String(env.X402_NETWORK || TEST_NETWORK).trim();
  const price = Number(env.X402_PRICE_USD || '0.05');
  const mainnetOk = String(env.X402_ALLOW_MAINNET || '') === 'yes';
  const valid = /^0x[0-9a-fA-F]{40}$/.test(payTo) && price > 0 && price <= 10 && (network === TEST_NETWORK || mainnetOk);
  return {
    enabled: valid,
    test: network === TEST_NETWORK,
    payTo, network, price,
    amount: String(Math.round(price * 1e6)), // USDC ha 6 decimali
    asset: String(env.X402_ASSET || TEST_USDC).trim(),
    facilitator: String(env.X402_FACILITATOR || 'https://x402.org/facilitator').replace(/\/$/, ''),
  };
}

function requirements(cfg) {
  return {
    scheme: 'exact',
    network: cfg.network,
    amount: cfg.amount,
    asset: cfg.asset,
    payTo: cfg.payTo,
    maxTimeoutSeconds: 120,
    extra: { name: 'USDC', version: '2' },
  };
}

function paymentRequired(cfg, toolName, error) {
  return {
    x402Version: 2,
    error: error || 'Pagamento richiesto: ' + cfg.price + ' USDC per chiamata' + (cfg.test ? ' (rete di prova, denaro finto)' : ''),
    resource: { url: 'mcp://valoreatteso/' + toolName, description: 'Valore Atteso, strumento riservato ' + toolName + ' (bilanci verificati dei club italiani)', mimeType: 'application/json' },
    accepts: [requirements(cfg)],
  };
}

async function post(cfg, path, body, fetchFn) {
  const r = await fetchFn(cfg.facilitator + path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok && !('isValid' in j) && !('success' in j)) throw new Error('facilitatore ' + r.status);
  return j;
}

// Crea il gestore usato da mcp-server.js. fetchFn si può sostituire nei test.
function createX402(cfg = config(), fetchFn = (typeof fetch === 'function' ? fetch : null)) {
  return {
    enabled: cfg.enabled,
    cfg,
    paymentRequired: (tool, error) => paymentRequired(cfg, tool, error),
    async verify(payload, tool) {
      const reqs = requirements(cfg);
      const a = payload && payload.accepted;
      // il pagamento deve riferirsi esattamente a ciò che abbiamo chiesto
      if (!a || a.scheme !== reqs.scheme || a.network !== reqs.network || String(a.amount) !== reqs.amount || String(a.payTo).toLowerCase() !== reqs.payTo.toLowerCase() || String(a.asset).toLowerCase() !== reqs.asset.toLowerCase()) {
        return { ok: false, reason: 'Il pagamento non corrisponde alle condizioni richieste.' };
      }
      try {
        const j = await post(cfg, '/verify', { x402Version: 2, paymentPayload: payload, paymentRequirements: reqs }, fetchFn);
        return j.isValid ? { ok: true, payer: j.payer } : { ok: false, reason: 'Pagamento non valido' + (j.invalidReason ? ': ' + j.invalidReason : '') + '.' };
      } catch (e) { return { ok: false, reason: 'Verifica del pagamento non riuscita, riprova.' }; }
    },
    async settle(payload) {
      try {
        const j = await post(cfg, '/settle', { x402Version: 2, paymentPayload: payload, paymentRequirements: requirements(cfg) }, fetchFn);
        return j.success ? { ok: true, response: { success: true, transaction: j.transaction, network: j.network || cfg.network, payer: j.payer } } : { ok: false, reason: 'Incasso non riuscito' + (j.errorReason ? ': ' + j.errorReason : '') + '.' };
      } catch (e) { return { ok: false, reason: 'Incasso non riuscito, riprova.' }; }
    },
  };
}

module.exports = { config, createX402, requirements, paymentRequired, TEST_NETWORK };
