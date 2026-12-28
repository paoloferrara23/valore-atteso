// scripts/qa-redazione.js — Test di accettazione dell'agente redazione (Parte B).
// Offline: nessuna rete, nessun database, nessun invio. I dati sono di fantasia ("Valdorra").
// Uso:
//   node scripts/qa-redazione.js                         # test sintetici
//   node scripts/qa-redazione.js bozza.json [altra.json] # in più: ogni riga `editions` indicata deve passare tutti i controlli
// Esce con codice 1 se un test fallisce.

const fs = require('fs');
const path = require('path');
const { editorialChecks, emailRenderChecks, evalFormula } = require('../api/_lib/editorial-checks');
const { contentPreflight } = require('../api/_lib/preflight');
const { contractFromRow } = require('../api/_lib/email/contract');
const { build } = require('../api/_lib/email/build');
const guard = require('../api/_lib/redazione-guard');

let pass = 0, fail = 0;
const rows = [];
const pending = [];
function t(name, ok, detail) {
  (ok ? pass++ : fail++);
  rows.push(`${ok ? '  ok ' : ' FAIL'}  ${name}${!ok && detail ? '\n        ' + detail : ''}`);
}
const errs = (ed, o) => editorialChecks(ed, o).filter(c => c.type === 'error');
const codes = (ed, o) => [...new Set(errs(ed, o).map(c => c.code))];
const clone = x => JSON.parse(JSON.stringify(x));
const has = (ed, code, o) => codes(ed, o).includes(code);
// Segnalazioni del fact-check: avvisi da leggere, non blocchi.
const warns = (ed, o) => [...new Set(editorialChecks(ed, o).filter(c => c.type === 'warning').map(c => c.code))];
const hasW = (ed, code, o) => warns(ed, o).includes(code);

// ── Edizione di fantasia che deve passare tutti i controlli ──────────────────
function good() {
  const claim = (claim, valore, classe, extra = {}) => ({ claim, valore, status: 'VERIFIED', classe, source: 'fonte interna', note: '', ...extra });
  return {
    num: '027', date: '2026-11-03', published: false, tags: ['Il Bilancio', 'Il Deal', 'La Metrica'],
    title: 'Valdorra incassa €500 milioni: quanto resta davvero?',
    subtitle: 'Valdorra chiude il 2025/26 in utile. Un nuovo stadio da €300 milioni. Un canale a pagamento da 2 milioni di abbonati.',
    opener: 'Valdorra incassa €500 milioni e chiude in utile di €12 milioni. Lo stadio nuovo costa €300 milioni. Il canale della lega ha 2 milioni di abbonati.',
    sections: [
      {
        label: 'Il Bilancio', title: 'Valdorra, ricavi da €500 milioni e utile netto di €12 milioni',
        body: 'Il Valdorra ha chiuso il 2025/26 con ricavi per €500 milioni, secondo quanto riportato dal club. L\'utile netto è di €12 milioni, il 2,4% dei ricavi (12 / 500).\n\nIl debito netto è di €90 milioni, meno di un quinto dei ricavi. Per la Serie A conta il confronto con i club italiani, che hanno margini più bassi.',
        kpis: [{ label: 'Ricavi', value: '€500 mln', sub: 'stagione 2025/26' }, { label: 'Utile netto', value: '€12 mln', sub: 'stagione 2025/26' }, { label: 'Debito netto', value: '€90 mln', sub: 'a fine stagione' }],
        verdict: 'Il margine è sottile ma positivo: il debito resta sotto controllo e il prossimo bilancio dirà se la tendenza regge.',
        sources: ['Valdorra FC, comunicato assemblea soci 2026'],
      },
      {
        label: 'Il Deal', title: 'Stadio Valdorra, €300 milioni in 20 anni: cosa cambia per il club',
        body: 'Il nuovo stadio costerà €300 milioni, da pagare in 20 anni. Sono €15 milioni all\'anno (300 / 20). Il contratto sul nome dell\'impianto vale una parte di quella spesa.\n\nPer un club italiano un impianto di proprietà cambia i ricavi del giorno partita.',
        kpis: [{ label: 'Costo stadio', value: '€300 mln', sub: 'investimento totale' }, { label: 'Rata annua', value: '€15 mln', sub: 'su 20 anni' }, { label: 'Durata', value: '20 anni', sub: 'del contratto' }],
        verdict: 'Chi guarda i conti deve seguire la rata annua: €15 milioni l\'anno pesano ogni stagione, indipendentemente dai risultati.',
        sources: ['Valdorra FC, comunicato 30/10/2026'],
      },
      {
        label: 'La Metrica', title: 'Canale della lega, 2 milioni di abbonati: la cifra da guardare',
        body: 'Il canale della lega ha 2 milioni di abbonati. A €10 al mese incassa €240 milioni l\'anno (2 milioni x 10 x 12).\n\nÈ la base per capire quanto valgono i diritti televisivi venduti in proprio.',
        kpis: [{ label: 'Abbonati', value: '2 mln', sub: 'media 2025/26' }, { label: 'Prezzo mensile', value: '€10', sub: 'abbonamento base' }, { label: 'Incasso annuo', value: '€240 mln', sub: '2 mln x 10 x 12' }],
        verdict: 'Il numero da guardare è 2 milioni: sopra questa soglia il canale regge i costi di distribuzione.',
        sources: ['Lega di Valdorra, comunicato 15/10/2026'],
      },
    ],
    factcheck: {
      checked_at: '2026-11-02T09:00:00Z', status: 'clean', totals: { claims: 11, verified: 11, contradicted: 0, unverifiable: 0 }, contradictions: [],
      sections: [
        { label: 'Il Bilancio', claims: [claim('Ricavi 2025/26: €500 milioni', '€500 milioni', 'Ufficiale'), claim('Utile netto: €12 milioni', '€12 milioni', 'Ufficiale'), claim('Debito netto €90 milioni', '€90 milioni', 'Ufficiale'),
          claim('Utile su ricavi 2,4%', '2,4%', 'Calcolo', { formula: '12/500*100', risultato: 2.4 })] },
        { label: 'Il Deal', claims: [claim('Costo stadio: €300 milioni', '€300 milioni', 'Ufficiale'), claim('Rata annua €15 milioni', '€15 milioni', 'Calcolo', { formula: '300/20', risultato: 15 })] },
        { label: 'La Metrica', claims: [claim('Abbonati: 2 milioni', '2 milioni', 'Ufficiale'), claim('Incasso annuo €240 milioni', '€240 milioni', 'Calcolo', { formula: '2*10*12', risultato: 240 })] },
      ],
    },
  };
}
const withFooter = html => html; // l'HTML reale arriva dal template

// ── 1. Controllo di base: la bozza di fantasia passa ─────────────────────────
const base = good();
t('bozza di fantasia: nessun errore', errs(base).length === 0, errs(base).map(c => c.message).join(' | '));
t('edizioni precedenti alla #027 non toccate', editorialChecks({ ...clone(base), num: '026', title: 'x' }).length === 0);

// ── 2. Aritmetica ────────────────────────────────────────────────────────────
{ // 0,2 -> -18 "spiegato" con 61,8
  const e = clone(base);
  e.sections[0].body = 'Il club chiude con un utile ordinario di €0,2 milioni e un risultato netto di -€18 milioni. Sono €61,8 milioni di interessi che trasformano un pareggio in una perdita.\n\nPer la Serie A conta il confronto con le rivali.';
  e.sections[0].title = 'Valdorra, ricavi da €500 milioni e perdita di €18 milioni';
  e.sections[0].kpis[1] = { label: 'Risultato netto', value: '-€18 mln', sub: 'stagione 2025/26' };
  e.sections[0].verdict = 'Il margine ordinario è nullo e il netto è negativo: il prossimo bilancio dirà se la tendenza regge davvero.';
  t('aritmetica: 0,2 -> -18 spiegato con 61,8 è BLOCCATO', has(e, 'ed_aritmetica_salto'), codes(e).join(','));
  e.sections[0].body = e.sections[0].body.replace('€61,8 milioni di interessi che trasformano un pareggio in una perdita', '€18,2 milioni di poste straordinarie e imposte che trasformano un pareggio in una perdita');
  t('aritmetica: con il salto corretto (18,2) NON è bloccato', !has(e, 'ed_aritmetica_salto'), codes(e).join(','));
}
{ // 650 / 25 anni / 2 club = 13, scritto 16
  const e = clone(base);
  e.sections[1].body = 'Il nuovo stadio vale €650 milioni in 25 anni. A ciascun club arrivano €16 milioni all\'anno.\n\nPer un club italiano un impianto di proprietà cambia i ricavi.';
  e.sections[1].title = 'Stadio Valdorra, €650 milioni in 25 anni: cosa cambia per il club';
  e.sections[1].kpis = [{ label: 'Valore', value: '€650 mln', sub: 'investimento totale' }, { label: 'Quota annua', value: '€16 mln', sub: 'a club' }, { label: 'Durata', value: '25 anni', sub: 'del contratto' }];
  e.sections[1].verdict = 'Chi guarda i conti deve seguire la quota annua: €16 milioni l\'anno pesano ogni stagione.';
  t('aritmetica: quota per club che non torna (650 / 25 / 2 = 13, non 16) è BLOCCATA', has(e, 'ed_aritmetica_quota'), codes(e).join(','));
  e.sections[1].body = e.sections[1].body.replace('€16 milioni', '€13 milioni');
  e.sections[1].kpis[1].value = '€13 mln';
  e.sections[1].verdict = e.sections[1].verdict.replace('€16 milioni', '€13 milioni');
  e.opener = e.opener.replace('€300 milioni', '€650 milioni');
  e.subtitle = e.subtitle.replace('€300 milioni', '€650 milioni');
  t('aritmetica: con la quota giusta (13) NON è bloccata', !has(e, 'ed_aritmetica_quota'), codes(e).join(','));
}
{ // confronti con altri contratti (Puma 12-14 a stagione) non sono quote del totale: nessun falso allarme
  const e = clone(base);
  e.sections[1].body = 'Il nuovo stadio costerà €300 milioni, da pagare in 20 anni. Sono €15 milioni all\'anno (300 / 20), su €300 milioni in tutto. Un altro club paga €12 milioni a stagione.\n\nPer un club italiano un impianto di proprietà cambia i ricavi del giorno partita.';
  t('aritmetica: confronto con un altro contratto annuo NON è scambiato per quota del totale', !has(e, 'ed_aritmetica_quota'), codes(e).join(','));
}
{ // durate diverse nello stesso testo
  const e = clone(base);
  e.sections[1].body = 'Il contratto dura 20 anni. In altre ricostruzioni dura 25 anni e vale €300 milioni.\n\nPer un club italiano conta il confronto.';
  t('aritmetica: due durate diverse (20 e 25 anni) nella stessa sezione è BLOCCATO', has(e, 'ed_aritmetica_durata'), codes(e).join(','));
}
{ // formula del fact-check sbagliata: 650/2300 = 28%, non 54%
  const e = clone(base);
  e.factcheck.sections[1].claims.push({ claim: 'Il naming copre il 54% del costo', valore: '54%', status: 'VERIFIED', classe: 'Calcolo', formula: '650/2300*100', risultato: 54 });
  t('fact-check: la formula del fact-check non si ricalcola più (nessun errore né avviso)', !hasW(e, 'ed_calcolo_errato') && !has(e, 'ed_calcolo_errato'), warns(e).join(','));
  const ok = clone(base);
  ok.factcheck.sections[1].claims.push({ claim: 'Variazione del costo del personale', valore: '+38,3%', status: 'VERIFIED', classe: 'Calcolo', formula: '(131.0-94.7)/94.7', risultato: 38.3 });
  t('aritmetica: percentuale scritta come rapporto (formula senza *100) NON è un errore né un avviso', !has(ok, 'ed_calcolo_errato') && !hasW(ok, 'ed_calcolo_errato'), warns(ok).join(','));
  t('aritmetica: valutatore sicuro respinge codice', Number.isNaN(evalFormula('process.exit(1)')) && Number.isNaN(evalFormula('1+constructor')));
}
{ // stesso valore in campi diversi
  const e = clone(base);
  e.title = 'Valdorra, €520 milioni di ricavi e un utile di €12 milioni';
  t('aritmetica: ricavi del titolo (€520) diversi dal testo (€500) sono BLOCCATI', has(e, 'ed_numero_incoerente'), codes(e).join(','));
  const k = clone(base);
  k.sections[0].kpis[0].value = '€510 mln';
  t('aritmetica: KPI (€510) diverso dal testo (€500) è BLOCCATO', has(k, 'ed_kpi_valore'), codes(k).join(','));
}

// ── 3. Date e stagioni ───────────────────────────────────────────────────────
{
  const d = clone(base); d.date = '2026-11-02';
  t('data: lunedì invece di martedì è BLOCCATA', has(d, 'ed_data_martedi'));
  const f = clone(base); f.date = '03/11/2026';
  t('data: formato 03/11/2026 è BLOCCATO', has(f, 'ed_data_formato'));
  const s = clone(base);
  s.sections[0].body += '\n\nI conti approvati nell\'assemblea riguardano il 2024/25.';
  t('stagione: 2024/25 riferita ai conti approvati è BLOCCATA', has(s, 'ed_stagione_incoerente'), codes(s).join(','));
  const c = clone(base);
  c.sections[0].body += '\n\nI ricavi crescono di €10 milioni rispetto al 2024/25.';
  t('stagione: 2024/25 come confronto esplicito NON è bloccata', !has(c, 'ed_stagione_incoerente'), codes(c).join(','));
  const n = clone(base);
  n.sections[0].kpis[1].sub = 'stagione 2025/27';
  t('stagione: 2025/27 (non consecutiva) è BLOCCATA', has(n, 'ed_stagione_non_consecutiva'));
}

// ── 4. Fact-check ────────────────────────────────────────────────────────────
{
  const nv = clone(base);
  nv.factcheck.sections[0].claims[0].classe = 'Non verificato';
  t('fact-check: la classe di fonte non conta più (conta solo lo stato)', !hasW(nv, 'ed_factcheck_non_verificato') && !has(nv, 'ed_factcheck_non_verificato'));
  const uv = clone(base);
  uv.factcheck.sections[0].claims[1].status = 'UNVERIFIABLE';
  t('fact-check: stato UNVERIFIABLE è un AVVISO, non un blocco', hasW(uv, 'ed_factcheck_non_verificato') && !has(uv, 'ed_factcheck_non_verificato'));
  const co = clone(base);
  co.factcheck.sections[0].claims[1].status = 'CONTRADICTED';
  t('fact-check: dato contraddetto è un AVVISO, non un blocco', hasW(co, 'ed_factcheck_contraddetto') && !has(co, 'ed_factcheck_contraddetto'));
  const miss = clone(base);
  miss.factcheck.sections[2].claims = miss.factcheck.sections[2].claims.filter(c => c.valore !== '€240 milioni');
  t('fact-check: un numero senza voce non dà più segnalazioni (controllo tolto)', !hasW(miss, 'ed_factcheck_copertura') && !has(miss, 'ed_factcheck_copertura'), warns(miss).join(','));
  const none = clone(base); delete none.factcheck;
  t('fact-check: assente è BLOCCATO', has(none, 'ed_factcheck_assente'));
  t('fact-check: fuori dal giro di generazione (factcheck:false) la copertura non si valuta', !has(none, 'ed_factcheck_assente', { factcheck: false }));
  const nocls = clone(base); delete nocls.factcheck.sections[0].claims[0].classe;
  t('fact-check: una voce senza classe non dà più segnalazioni (controllo tolto)', !hasW(nocls, 'ed_factcheck_classe') && !has(nocls, 'ed_factcheck_classe'));
  const st = clone(base);
  st.factcheck.sections[0].claims[0].classe = 'Stampa autorevole';
  st.sections[0].body = st.sections[0].body.replace(', secondo quanto riportato dal club', '');
  t('fact-check: la formula di cautela per la stampa non si controlla più', !hasW(st, 'ed_factcheck_cautela') && !has(st, 'ed_factcheck_cautela'), warns(st).join(','));
  st.sections[0].body = st.sections[0].body.replace('con ricavi per', 'con ricavi, secondo quanto riportato, per');
  t('fact-check: Stampa autorevole con formula di cautela non dà nemmeno un avviso', !hasW(st, 'ed_factcheck_cautela') && !has(st, 'ed_factcheck_cautela'), warns(st).join(','));
  const st2 = clone(base);
  st2.factcheck.sections[0].claims[0].classe = 'Stampa autorevole';
  st2.factcheck.sections[0].claims[0].confermata = true;
  t('fact-check: Stampa autorevole confermata da un\'altra fonte non dà nemmeno un avviso', !hasW(st2, 'ed_factcheck_cautela') && !has(st2, 'ed_factcheck_cautela'));
}

// ── 5. Link, testate, blocco Fonti ───────────────────────────────────────────
{
  const l = clone(base);
  l.sections[1].body += '\n\nDettagli su https://www.example-news.com/stadio.';
  t('link esterno nel testo è BLOCCATO', has(l, 'ed_link_esterno'));
  const w = clone(base);
  w.sections[1].body += '\n\nVedi www.sportnews.it per i dettagli.';
  t('link «www.» nel testo è BLOCCATO', has(w, 'ed_link_esterno'));
  const ok = clone(base);
  ok.sections[1].body += '\n\nL\'archivio è su valoreatteso.com.';
  t('link a valoreatteso.com NON è bloccato', !has(ok, 'ed_link_esterno'));
  ['Reuters', 'Il Sole 24 Ore', 'Bloomberg', 'The Athletic', 'Sky Sports', 'SportsPro', 'Adnkronos', 'AP'].forEach(n => {
    const o = clone(base);
    o.sections[1].body += `\n\nSecondo ${n} la cifra sarebbe confermata.`;
    t(`testata nel testo («${n}») è BLOCCATA`, has(o, 'ed_testata_nel_testo'), codes(o).join(','));
  });
  const ath = clone(base);
  ath.sections[0].body += '\n\nL\'Athletic Club di Bilbao non c\'entra.';
  t('«Athletic Club» (club) NON è scambiato per una testata', !has(ath, 'ed_testata_nel_testo'));
  const src = clone(base);
  src.sections[2].body += '\n\nFonti: Lega di Valdorra.';
  t('blocco «Fonti:» nel testo è BLOCCATO', has(src, 'ed_blocco_fonti'));
  const intern = clone(base);
  intern.sections[0].sources = ['Reuters, conti 2025/26', 'Il Sole 24 Ore, 30/10/2026'];
  t('testate nel campo interno `sources` NON sono bloccate', !has(intern, 'ed_testata_nel_testo'));
}

// ── 5b. Link di inoltro a un collega: /iscriviti con utm_campaign=inoltro_NNN ──
{
  const { checkUrl } = require('../api/_lib/email/build');
  const ed = String(base.num).padStart(3, '0');
  const I = 'https://www.valoreatteso.com/iscriviti?';
  const forward = `${I}utm_source=newsletter&utm_medium=email&utm_campaign=inoltro_${ed}`;
  t('link inoltro: /iscriviti con utm_campaign=inoltro_NNN e senza utm_content è accettato', checkUrl(forward, ed, 'T').length === 0);
  t('link inoltro: il numero dell\'edizione deve coincidere', checkUrl(forward, '099', 'T').length > 0);
  t('link inoltro: sorgente o medium diversi sono respinti', checkUrl(`${I}utm_source=instagram&utm_medium=email&utm_campaign=inoltro_${ed}`, ed, 'T').length > 0 && checkUrl(`${I}utm_source=newsletter&utm_medium=social&utm_campaign=inoltro_${ed}`, ed, 'T').length > 0);
  t('link inoltro: /iscriviti senza UTM o con la campagna va-NNN è respinto', checkUrl('https://www.valoreatteso.com/iscriviti', ed, 'T').length > 0 && checkUrl(`${I}utm_source=newsletter&utm_medium=email&utm_campaign=va-${ed}&utm_content=footer_logo`, ed, 'T').length > 0);
  t('link inoltro: ancora, dominio senza www e altre pagine restano respinti', checkUrl(forward + '#x', ed, 'T').length > 0 && checkUrl(forward.replace('www.', ''), ed, 'T').length > 0 && checkUrl(forward.replace('/iscriviti', '/altra'), ed, 'T').length > 0);
  t('link inoltro: la campagna inoltro_NNN non vale per le altre pagine', checkUrl(`https://www.valoreatteso.com/archivio?utm_source=newsletter&utm_medium=email&utm_campaign=inoltro_${ed}`, ed, 'T').length > 0);
  t('link inoltro: le regole degli altri link non cambiano (archivio con va-NNN e utm_content in lista)', checkUrl(`https://www.valoreatteso.com/archivio?utm_source=newsletter&utm_medium=email&utm_campaign=va-${ed}&utm_content=footer_archivio`, ed, 'T').length === 0 && checkUrl(`https://www.valoreatteso.com/archivio?utm_source=newsletter&utm_medium=email&utm_campaign=va-${ed}&utm_content=altro`, ed, 'T').length > 0);
  const row = clone(base); row.published = false;
  const last = row.sections[row.sections.length - 1];
  last.body = (Array.isArray(last.body) ? last.body.join('\n\n') : String(last.body)) + `\n\nInoltra questa edizione a un collega: può iscriversi qui ${forward}`;
  const out = build(contractFromRow(row, { editionPage: false }), { mode: 'test' });
  t('link inoltro: una bozza con il link di inoltro nel testo supera il controllo dei link', !out.report.errors.some(e => /URL|link|utm|iscriviti|pagina/i.test(e.field + ' ' + e.rule)), out.report.errors.map(e => e.rule).join(' | '));
}

// ── 5c. Glossario: voci nuove, ancore stabili, JSON-LD, title e meta description ──
{
  const fsg = require('fs'), pg = require('path');
  const { readTerms, termId } = require('./generate-glossario-static');
  const it = fsg.readFileSync(pg.join(__dirname, '..', 'glossario.html'), 'utf8');
  const en = fsg.readFileSync(pg.join(__dirname, '..', 'en', 'glossary.html'), 'utf8');
  const ldOf = h => JSON.parse(h.match(/<!-- va:glossario-ld:start -->\s*<script type="application\/ld\+json">([\s\S]*?)<\/script>/)[1]);
  const terms = readTerms(it), ld = ldOf(it), ldEn = ldOf(en);
  const ps = ld.hasDefinedTerm.find(x => x.name === 'Prestito secco'), tu = ld.hasDefinedTerm.find(x => x.name === 'Turnover (calcio)');
  t('glossario: "Prestito secco" e "Turnover (calcio)" sono nelle voci e in hasDefinedTerm', !!ps && !!tu && ld.hasDefinedTerm.length === terms.length);
  t('glossario: le definizioni nel JSON-LD sono quelle approvate', !!ps && ps.description.startsWith('Cessione temporanea di un calciatore a un altro club (di solito per una stagione) senza diritto né obbligo di riscatto') && ps.description.endsWith('la quota di ingaggio a proprio carico.') && !!tu && tu.description.startsWith('Nel calcio indica due concetti distinti.') && tu.description.endsWith('il fatturato complessivo del club.'));
  const ids = terms.map(termId);
  const staticIds = [...it.matchAll(/<div class="term" id="([^"]+)"/g)].map(m => m[1]);
  t('glossario: ogni voce ha un id stabile e unico (prestito-secco, turnover), uguale nell\'HTML statico', new Set(ids).size === ids.length && ids.includes('prestito-secco') && ids.includes('turnover') && staticIds.join() === ids.join());
  t('glossario: gli id delle voci non coincidono con altri id della pagina', !ids.some(i => new RegExp('\\sid="' + i + '"').test(it.replace(/<div class="term" id="[^"]+"/g, ''))));
  t('glossario: ogni DefinedTerm ha l\'indirizzo con ancora', ld.hasDefinedTerm.every((x, i) => x.url === 'https://www.valoreatteso.com/glossario#' + ids[i]));
  t('glossario: title e meta description aggiornati, H1 invariato', /<title>Glossario finanza del calcio: bilanci, plusvalenze e mercato \| Valore Atteso<\/title>/.test(it) && it.includes('<meta name="description" content="I termini della finanza e del business del calcio spiegati in chiaro: ammortamento, plusvalenza, prestito secco, turnover, EBITDA, FFP e player trading.">') && /<h1>Il vocabolario del<br><em>business del calcio\.<\/em><\/h1>/.test(it));
  t('glossario: il link contestuale a #turnover non entra nelle definizioni del JSON-LD', it.includes('<a href="#turnover">turnover</a>') && !/<a /.test(JSON.stringify(ld)));
  t('glossario: la versione inglese ha le stesse voci e le ancore (straight-loan, turnover)', ldEn.hasDefinedTerm.length === ld.hasDefinedTerm.length && /<div class="term" id="straight-loan"/.test(en) && /<div class="term" id="turnover"/.test(en));
}

// ── 5d. IndexNow: file chiave, mappa pagine → indirizzi, ignora le sole date ──
{
  const fsi = require('fs'), pi = require('path');
  const ix = require('./indexnow');
  const root = pi.join(__dirname, '..');
  const keyFiles = fsi.readdirSync(root).filter(f => /^[0-9a-f]{32}\.txt$/.test(f));
  t('indexnow: nella radice c\'è un solo file <chiave>.txt con dentro solo la chiave (32 esadecimali, nessun a capo)', keyFiles.length === 1 && fsi.readFileSync(pi.join(root, keyFiles[0]), 'utf8') === keyFiles[0].slice(0, -4));
  t('indexnow: la chiave trovata dallo script coincide col file', keyFiles.length === 1 && ix.findKey() === keyFiles[0].slice(0, -4));
  const ign = fsi.readFileSync(pi.join(root, '.vercelignore'), 'utf8');
  t('indexnow: il file chiave non è escluso dal deploy', !/\.txt|^\*/m.test(ign));
  t('indexnow: edizioni e bilanci diventano gli indirizzi pubblici (senza .html, senza zeri iniziali)', JSON.stringify(ix.urlsFromFiles(['edizione-031.html', 'en/edition-27.html', 'bilanci.html', 'bilanci/inter.html', 'en/financials.html', 'en/financials/as-roma.html'])) === JSON.stringify(['/edizione-31', '/en/edition-27', '/bilanci', '/bilanci/inter', '/en/financials', '/en/financials/as-roma']));
  t('indexnow: file che non sono pagine da segnalare vengono ignorati', ix.urlsFromFiles(['index.html', 'sitemap.xml', 'og/edizione-27.png', 'archivio.html', 'scripts/indexnow.js']).length === 0);
  const dateOnly = '--- a/x\n+++ b/x\n@@ -1 +1 @@\n-"dateModified":"2026-12-26"\n+"dateModified":"2026-12-27"\n';
  const real = dateOnly + '@@ -9 +9 @@\n-<td>€100M</td>\n+<td>€120M</td>\n';
  t('indexnow: un cambio della sola data non fa segnalare la pagina, uno vero sì', !ix.significantChange(dateOnly) && ix.significantChange(real));
  t('indexnow: accetta solo indirizzi di www.valoreatteso.com', ix.toUrl('/bilanci') === 'https://www.valoreatteso.com/bilanci' && (() => { try { ix.toUrl('https://example.com/x'); return false; } catch (e) { return true; } })());
}

// ── 6. Anteprima email: footer, titolare, link ───────────────────────────────
{
  const row = clone(base); row.published = false;
  const out = build(contractFromRow(row, { editionPage: false }), { mode: 'test' });
  const okChecks = emailRenderChecks(out.html, out.text);
  t('anteprima email di fantasia: footer e titolare corretti, nessun errore', okChecks.length === 0, okChecks.map(c => c.message).join(' | '));
  const swap = (html, a, b) => html.split(a).join(b);
  const footer = require('../api/_lib/email/config').copy.legalData;
  const bad1 = swap(out.html, footer, 'Dati tratti da documenti ufficiali e da fonti autorevoli.');
  t('anteprima: footer diverso è BLOCCATO', emailRenderChecks(bad1, out.text).some(c => c.code === 'ed_mail_footer'));
  const bad2 = swap(out.html, 'Titolare del trattamento:', 'Titolare del trattamento: Mario Rossi, via Roma 1,');
  t('anteprima: titolare con nome personale è BLOCCATO', emailRenderChecks(bad2, out.text).some(c => c.code === 'ed_mail_titolare'));
  const bad3 = swap(out.html, 'mailto:info@valoreatteso.com', 'mailto:persona@gmail.com');
  t('anteprima: contatto non info@valoreatteso.com è BLOCCATO', emailRenderChecks(bad3, out.text).some(c => c.code === 'ed_mail_contatto'));
  const bad4 = out.html.replace('</body>', '<a href="https://www.example.com/x">Fonti</a></body>');
  const c4 = emailRenderChecks(bad4, out.text).map(c => c.code);
  t('anteprima: link esterno e link «Fonti» sono BLOCCATI', c4.includes('ed_mail_link_esterno') && c4.includes('ed_mail_link_fonti'), c4.join(','));
  const bad5 = out.html.replace('</body>', '<p>Secondo Reuters la cifra è confermata.</p></body>');
  t('anteprima: testata nell\'email è BLOCCATA', emailRenderChecks(bad5, out.text).some(c => c.code === 'ed_mail_testata'));
  t('anteprima assente è BLOCCATA', emailRenderChecks('', '').some(c => c.code === 'ed_mail_assente'));
  const pf = contentPreflight(row, { html: bad1, text: out.text });
  t('preflight con footer errato: can_send = false', pf.can_send === false && pf.checks.some(c => c.code === 'ed_mail_footer'));
}

// ── 7. Anglicismi, sensazionalismo, titolo ───────────────────────────────────
{
  const a = clone(base); a.sections[1].title = 'Stadio Valdorra, il deal da €300 milioni: cosa cambia per il club';
  t('anglicismo nel titolo di sezione («deal») è BLOCCATO', has(a, 'ed_anglicismo_titolo'));
  const a2 = clone(base); a2.title = 'Valdorra, €500 milioni di ricavi: il break-even di €12 milioni';
  t('anglicismo nel titolo dell\'edizione è BLOCCATO', has(a2, 'ed_anglicismo_titolo'));
  const a3 = clone(base); a3.sections[1].body += '\n\nUn deal in co-owned con un asset e un benchmark da split.';
  t('troppi anglicismi nel corpo (>2) sono BLOCCATI', has(a3, 'ed_anglicismo_corpo'));
  const a4 = clone(base); a4.sections[1].body += '\n\nÈ un deal sul nome dell\'impianto.';
  t('un anglicismo nel corpo è solo un avviso', !has(a4, 'ed_anglicismo_corpo') && editorialChecks(a4).some(c => c.code === 'ed_anglicismo_corpo' && c.type === 'warning'));
  ['Basta un infortunio a un giocatore chiave per tornare in rosso.', 'Un crollo dei ricavi.', 'Un disastro annunciato.', 'Un modello bruciato dalla gestione.'].forEach(f => {
    const s = clone(base); s.sections[0].body += '\n\n' + f;
    t(`sensazionalismo («${f.slice(0, 28)}…») è BLOCCATO`, has(s, 'ed_sensazionalismo'));
  });
  const ti = clone(base); ti.title = 'Valdorra, ricavi record e utile in crescita nonostante un anno difficile per tutti';
  t('titolo oltre 70 caratteri è BLOCCATO', has(ti, 'ed_titolo_lungo'));
  const tn = clone(base); tn.title = 'Ricavi record, ma quanto resta davvero? Valdorra, lo stadio e il canale';
  t('titolo senza numeri NON è bloccato (solo avviso)', !has(tn, 'ed_titolo_numero') && editorialChecks(tn).some(c => c.code === 'ed_titolo_senza_numero' && c.type === 'warning'));
  const t2 = clone(base); t2.title = 'Valdorra: €500 milioni di ricavi, €12 milioni di utile e €90 milioni di debito';
  t('titolo con più di un numero è BLOCCATO', has(t2, 'ed_titolo_numero'));
  const pr = clone(base); pr.subtitle = 'x'.repeat(141);
  t('preheader oltre 140 caratteri è BLOCCATO', has(pr, 'ed_sottotitolo_lungo'));
  const k = clone(base); k.sections[2].kpis.pop();
  t('meno di 3 KPI è BLOCCATO', has(k, 'ed_kpi_tre'));
}

// ── 8. Ripetizioni e temi ────────────────────────────────────────────────────
{
  const v = clone(base);
  v.sections[0].verdict = 'Per un advisor la lettura è chiara: il margine è sottile e il debito resta sotto controllo.';
  v.sections[2].verdict = 'Per chi siede al tavolo dei diritti la soglia è 2 milioni di abbonati: sopra regge i costi.';
  t('verdetti con lo stesso schema («Per un advisor…» / «Per chi siede…») sono BLOCCATI', has(v, 'ed_verdetti_stesso_attacco'), codes(v).join(','));
  const v2 = clone(base);
  v2.sections[0].verdict = 'Il margine è sottile ma positivo: il debito resta sotto controllo.';
  v2.sections[2].verdict = 'Il numero da guardare è 2 milioni di abbonati: sopra regge i costi di distribuzione.';
  t('verdetti che cominciano con la stessa parola («Il») sono solo un avviso', !has(v2, 'ed_verdetti_stesso_attacco') && editorialChecks(v2).some(c => c.code === 'ed_verdetti_stessa_parola'));
  const r = clone(base);
  r.sections[0].verdict = 'I ricavi record e il debito possono convivere nello stesso bilancio, senza contraddizioni evidenti.';
  r.sections[0].body += '\n\nI ricavi record e il debito possono convivere nello stesso bilancio.';
  t('stessa espressione nel testo e nel verdetto è BLOCCATA', has(r, 'ed_frase_ripetuta'), codes(r).join(','));
  const x = clone(base);
  x.sections[2].title = 'Struttura contrattuale del canale della lega: 2 milioni di abbonati';
  x.sections[2].kpis[0].label = 'Durata contratto';
  x.sections[2].verdict = 'Il numero da guardare è la struttura contrattuale: la clausola sulla durata del contratto pesa più del resto.';
  x.sections[1].title = 'Stadio Valdorra, €300 milioni: struttura contrattuale e clausole in 20 anni';
  x.sections[1].verdict = 'Chi guarda i conti deve seguire la struttura contrattuale: le clausole e la durata del contratto pesano ogni stagione.';
  t('Deal e Metrica sullo stesso tema («struttura contrattuale») sono BLOCCATI', has(x, 'ed_deal_metrica_tema') || has(x, 'ed_deal_metrica_sovrapposti'), codes(x).join(','));
  const dm = clone(base);
  dm.sections[2].title = 'Stadio Valdorra e rata annua: la cifra da guardare';
  dm.sections[2].kpis = dm.sections[1].kpis.map(k => ({ ...k }));
  t('Deal e Metrica con titoli e KPI quasi uguali sono BLOCCATI', has(dm, 'ed_deal_metrica_sovrapposti') || has(dm, 'ed_deal_metrica_tema'), codes(dm).join(','));
}

// ── 9. Permessi dell'agente ──────────────────────────────────────────────────
{
  const throws = (fn, re) => { try { fn(); return false; } catch (e) { return e instanceof guard.AgentPermissionError && (!re || re.test(e.message)); } };
  t('permessi: tabella subscribers vietata', throws(() => guard.assertTable('subscribers'), /vietata/));
  t('permessi: tabella blocked_emails vietata', throws(() => guard.assertTable('blocked_emails')));
  t('permessi: tabella non prevista (agent_runs) negata', throws(() => guard.assertTable('agent_runs')));
  ['sent_to', 'sent_count', 'sent_at', 'draft_token', 'email'].forEach(c => t(`permessi: lettura della colonna ${c} negata`, throws(() => guard.assertSelect('editions', `id,${c}`))));
  t('permessi: select * negata', throws(() => guard.assertSelect('editions', '*')));
  t('permessi: lettura colonne bozza consentita', !throws(() => guard.assertSelect('editions', 'id,num,title,sections,factcheck')));
  ['published', 'sent_to', 'sent_count', 'sent_at', 'draft_token', 'id', 'num'].forEach(c => t(`permessi: scrittura di ${c} negata`, throws(() => guard.assertDraftPatch({ [c]: 1 }))));
  t('permessi: scrittura della bozza (title, sections, factcheck, email) consentita', !throws(() => guard.assertDraftPatch({ title: 'x', sections: [], factcheck: {}, email: {} })));
  ['send', 'publish', 'approve', 'regenerate', 'delete'].forEach(a => t(`permessi: azione «${a}» negata`, throws(() => guard.assertAction(a))));
  // client con metodi ridotti: nessun insert / upsert / delete
  const calls = [];
  const fake = { from: tb => ({ select: (c) => { calls.push(['select', tb, c]); return {}; }, update: (p) => { calls.push(['update', tb, Object.keys(p)]); return {}; }, insert: () => calls.push('INSERT'), delete: () => calls.push('DELETE'), upsert: () => calls.push('UPSERT') }) };
  const g = guard.guardedClient(fake);
  const q = g.from('editions');
  t('permessi: il client protetto non espone insert, upsert, delete', q.insert === undefined && q.upsert === undefined && q.delete === undefined);
  t('permessi: il client protetto nega subscribers', throws(() => g.from('subscribers')));
  t('permessi: il client protetto nega update di published', throws(() => q.update({ published: true })));
  t('permessi: il client protetto nega scritture su editorial_wiki', throws(() => g.from('editorial_wiki').update({ valore: 'x' })));
  t('permessi: il client protetto lascia passare select e update di bozza', (() => { q.select('id,num,title'); q.update({ title: 'x' }); return calls.length === 2; })());

  // Analisi statica: l'agente (genera-edizione) non tocca invio, pubblicazione, iscritti.
  const src = f => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
  const ge = src('api/genera-edizione.js');
  const stripC = s => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
  const geCode = stripC(ge);
  t('statico: genera-edizione non cita iscritti, sent_*, draft_token', !/subscribers|sent_to|sent_count|sent_at|draft_token|blocked_emails/.test(geCode));
  t('statico: genera-edizione non invia né pubblica (niente Resend, Brevo, published:true, send-newsletter)', !/resend|brevo|send-newsletter|published\s*:\s*true|\.delete\(|\.insert\(|\.upsert\(/i.test(geCode));
  t('statico: genera-edizione non fa select(\'*\') sul database', !/select\(\s*['"`]\*/.test(geCode));
  t('statico: genera-edizione usa il client protetto', /guardedClient\(createClient/.test(geCode));
  t('statico: genera-edizione rifiuta la rigenerazione richiesta dall\'agente', /regenSezione\s*&&\s*isAgent\(req\)/.test(geCode));
  const onlyAdmin = ['api/send-newsletter.js', 'api/send-test.js', 'api/publisher-gate.js'];
  onlyAdmin.forEach(f => t(`statico: ${f} accetta solo la sessione di Paolo (nessun accesso con chiave agente)`, /requireAdmin\(/.test(src(f)) && !/requireAdminOrAgent|isAgent/.test(stripC(src(f)))));
  const run = stripC(src('api/run-agent.js'));
  t('statico: run-agent non accetta la chiave agente per invio o approvazione', !/requireAdminOrAgent[^\n]*(send|approv|publish)/i.test(run));
  const fa = ['api/genera-edizione.js', 'api/genera-opzioni.js'];
  const agentFiles = require('child_process').execSync('grep -rl "requireAdminOrAgent" api || true', { cwd: path.join(__dirname, '..') }).toString().split('\n').filter(x => x && !x.includes('_lib'));
  t('statico: la chiave agente apre solo genera-edizione e genera-opzioni', agentFiles.every(f => fa.includes(f)), agentFiles.join(','));
}

// ── 10. Righe indicate da riga di comando devono passare tutto ──────────────
process.argv.slice(2).forEach(file => {
  const d = JSON.parse(fs.readFileSync(file, 'utf8'));
  const row = Array.isArray(d) ? d[0] : d;
  row.num = row.num || '027';
  const c = editorialChecks(row);
  const e = c.filter(x => x.type === 'error');
  t(`${path.basename(file)}: controlli di contenuto (0 errori)`, e.length === 0, e.map(x => x.code + ': ' + x.message).join('\n        '));
  const out = build(contractFromRow(row, { editionPage: false }), { mode: 'test' });
  const mail = emailRenderChecks(out.html, out.text);
  t(`${path.basename(file)}: anteprima email (footer, titolare, link, 0 errori)`, mail.length === 0, mail.map(x => x.message).join(' | '));
  const pf = contentPreflight(row, { html: out.html, text: out.text });
  t(`${path.basename(file)}: preflight completo (0 blocker)`, pf.blockers === 0, pf.checks.filter(x => x.type === 'error').map(x => x.message).join(' | '));
  const w = c.filter(x => x.type === 'warning');
  if (w.length) rows.push(`        (${w.length} avvisi) ${w.map(x => x.code).join(', ')}`);
});

{ // fact-check legato al testo: dalla #029 un testo cambiato dopo il controllo non esce (il fact-check riparte da «Invia»)
  const { contentHash } = require('../api/_lib/content-hash');
  const e = clone(base); e.num = '029'; e.date = '2026-11-17';
  e.factcheck.content_hash = contentHash(e);
  t('fact-check: impronta uguale al testo attuale, nessun blocco «non aggiornato»', !contentHash(e) || !contentPreflight(e, {}).checks.some(c => c.code === 'ed_factcheck_non_aggiornato'));
  const f = clone(e); f.opener = f.opener + ' Una frase aggiunta dopo il controllo.';
  t('fact-check: testo modificato dopo il controllo è un AVVISO (ed_factcheck_non_aggiornato), non un blocco', contentPreflight(f, {}).checks.some(c => c.code === 'ed_factcheck_non_aggiornato' && c.type === 'warning'));
  const g = clone(e); delete g.factcheck.content_hash;
  t('fact-check: senza impronta (controllo vecchio) dà un avviso dalla #029', contentPreflight(g, {}).checks.some(c => c.code === 'ed_factcheck_non_aggiornato' && c.type === 'warning'));
  const h = clone(base); h.num = '028';
  t('fact-check: le edizioni fino alla #028 non sono toccate', !contentPreflight(h, {}).checks.some(c => c.code === 'ed_factcheck_non_aggiornato'));
  t('fact-check: l\'impronta ignora spazi ai bordi, non il contenuto', contentHash({ title: ' a ' }) === contentHash({ title: 'a' }) && contentHash({ title: 'a' }) !== contentHash({ title: 'b' }));
}

{ // un fact-check con contraddizioni, non verificati e calcoli sbagliati NON blocca; il fact-check assente sì
  const e = clone(base); e.num = '029'; e.date = '2026-11-17';
  const { contentHash, sectionHash } = require('../api/_lib/content-hash');
  e.factcheck.content_hash = contentHash(e);
  e.factcheck.sections[0].claims.push(
    { claim: 'Dato dubbio', valore: '€1 milioni', status: 'CONTRADICTED', classe: 'Ufficiale' },
    { claim: 'Dato non trovato', valore: '€2 milioni', status: 'UNVERIFIABLE', classe: 'Non verificato' },
    { claim: 'Calcolo sbagliato', valore: '9%', status: 'VERIFIED', classe: 'Calcolo', formula: '1/2', risultato: 9 });
  const r = contentPreflight(e, {});
  t('fact-check con segnalazioni: nessun blocco dal fact-check (solo avvisi)', !r.checks.some(c => c.type === 'error' && /^ed_(factcheck|calcolo)/.test(c.code)), r.checks.filter(c => c.type === 'error').map(c => c.code).join(','));
  const n = clone(e); delete n.factcheck;
  t('fact-check mai eseguito: resta un blocco (ed_factcheck_assente)', contentPreflight(n, {}).checks.some(c => c.code === 'ed_factcheck_assente' && c.type === 'error'));
  const s1 = base.sections[0], s2 = clone(base.sections[0]); s2.body += ' Una frase in più.';
  t('fact-check: impronta di sezione stabile e sensibile al testo', sectionHash(s1) === sectionHash(clone(s1)) && sectionHash(s1) !== sectionHash(s2));
}

{ // trattini lunghi: mai, in nessun campo e nemmeno nel testo fisso del template
  const dash = c => /[\u2014\u2013]/.test(c);
  const pf = ed => contentPreflight(ed, {}).checks;
  const e1 = clone(base); e1.sections[0].body = e1.sections[0].body.replace('. ', ' \u2014 ', 1);
  t('trattini: il trattino lungo (—) nel corpo è BLOCCATO', pf(e1).some(c => c.code === 'em_dash' && c.type === 'error'));
  const e2 = clone(base); e2.sections[1].verdict = 'Il saldo resta positivo \u2013 ma di poco, e il margine resta sottile.';
  t('trattini: il trattino medio (–) nel verdetto è BLOCCATO', pf(e2).some(c => c.code === 'en_dash' && c.type === 'error'));
  const e3 = clone(base); e3.title = 'Valdorra incassa \u2014 e resta in utile';
  t('trattini: il trattino lungo nel titolo è BLOCCATO', pf(e3).some(c => c.code === 'dash_testata' && c.type === 'error'));
  const e4 = clone(base); e4.sections[2].kpis[0].sub = 'da \u20142025';
  t('trattini: il trattino lungo in un KPI è BLOCCATO', pf(e4).some(c => c.code === 'dash_kpi_fonti' && c.type === 'error'));
  const mail = emailRenderChecks('<html><body>Ciao \u2014 mondo</body></html>', 'ciao');
  t('trattini: nell\'email un trattino lungo è BLOCCATO (ed_mail_trattino_lungo)', mail.some(c => c.code === 'ed_mail_trattino_lungo'));
  const built = build(contractFromRow(Object.assign(clone(base), { num: '031' }), { editionPage: false }), { mode: 'test' });
  const visibleMail = built.html.replace(/<style[\s\S]*?<\/style>/g, '').replace(/<[^>]+>/g, ' ');
  t('trattini: il template (HTML e testo semplice) non contiene trattini lunghi', !dash(visibleMail) && !dash(built.text) && !/&[mn]dash;/.test(built.html), (built.text.match(/.{0,20}[\u2014\u2013].{0,20}/) || [''])[0]);
}

{ // pagina edizione: impronta del testo e titolo della scheda senza trattini lunghi
  const { buildEditionHtml } = require('./generate-edition-pages.js');
  const { contentHash } = require('../api/_lib/content-hash');
  const ed = Object.assign(clone(base), { num: '031', date: '2026-12-01' });
  const html = buildEditionHtml(ed, {});
  t('pagina edizione: porta l\'impronta del testo (per rigenerarla se il testo cambia)', html.includes(`<meta name="va-content-hash" content="${contentHash(ed)}">`));
  t('pagina edizione: il titolo della scheda non ha trattini lunghi', !/<title>[^<]*[\u2014\u2013]/.test(html));
}

{ // pagina edizione: metadati SEO da seo_title / seo_description, con ripiego sul comportamento di sempre
  const { buildEditionHtml } = require('./generate-edition-pages.js');
  const meta = (html, re) => (html.match(re) || [])[1];
  const T = /<title>([^<]*)<\/title>/, D = /<meta name="description" content="([^"]*)">/;
  const OT = /<meta property="og:title" content="([^"]*)">/, OD = /<meta property="og:description" content="([^"]*)">/;
  const TT = /<meta name="twitter:title" content="([^"]*)">/, TD = /<meta name="twitter:description" content="([^"]*)">/;
  const plain = Object.assign(clone(base), { num: '031', date: '2026-12-01' });
  const seo = Object.assign(clone(plain), { seo_title: 'Bilanci Serie A: Inter in utile, Milan e Juve in rosso', seo_description: 'Inter in utile di \u20ac22,7M & Milan in rosso. "Quanto pesano" stadio e diritti TV.' });
  const hp = buildEditionHtml(plain, {}), hs = buildEditionHtml(seo, {});
  t('seo: senza seo_title il <title> resta «titolo · Valore Atteso #NN»', meta(hp, T) === plain.title.replace(/&/g, '&amp;') + ' \u00b7 Valore Atteso #031' || meta(hp, T).endsWith(' \u00b7 Valore Atteso #031'));
  t('seo: senza seo_title og:title e twitter:title restano il titolo', meta(hp, OT) === meta(hp, TT) && !!meta(hp, OT) && !/Valore Atteso #/.test(meta(hp, OT)));
  t('seo: senza seo_description la description resta quella di sempre (sottotitolo)', meta(hp, D) === meta(hp, OD) && meta(hp, OD) === meta(hp, TD) && !!meta(hp, D));
  t('seo: con seo_title il <title> è il valore così com\'è, senza «· Valore Atteso #NN»', meta(hs, T) === seo.seo_title);
  t('seo: og:title e twitter:title usano seo_title', meta(hs, OT) === seo.seo_title && meta(hs, TT) === seo.seo_title);
  const escd = seo.seo_description.replace(/&/g, '&amp;').replace(/"/g, '&quot;');
  t('seo: description, og:description e twitter:description usano seo_description (con escape)', meta(hs, D) === escd && meta(hs, OD) === escd && meta(hs, TD) === escd);
  const h1 = h => (h.match(/<h1[^>]*>([\s\S]*?)<\/h1>/) || [])[1];
  const subs = h => (h.match(/<p class="sub(?:-light)?">([\s\S]*?)<\/p>/) || [])[1];
  t('seo: H1 e sottotitolo visibili restano title e subtitle', h1(hs) === h1(hp) && subs(hs) === subs(hp) && !!h1(hp));
  const blank = Object.assign(clone(plain), { seo_title: '  ', seo_description: '' });
  const hb = buildEditionHtml(blank, {});
  t('seo: valori vuoti o solo spazi = ripiego su titolo e descrizione attuali', meta(hb, T) === meta(hp, T) && meta(hb, D) === meta(hp, D));
  t('seo: null = ripiego', meta(buildEditionHtml(Object.assign(clone(plain), { seo_title: null, seo_description: null }), {}), T) === meta(hp, T));
  const strip = h => h.replace(/<title>[\s\S]*?<\/title>/, '').replace(/<meta (?:name="description"|property="og:(?:title|description)"|name="twitter:(?:title|description)") content="[^"]*">/g, '');
  t('seo: il resto della pagina è identico (cambiano solo i 6 metadati)', strip(hp) === strip(hs));
}

{ // versione inglese: traduzione delle edizioni (estrazione, reinserimento, controlli) e pagina /en/edition-N
  const tr = require('./translate-editions.js');
  const g = require('./generate-edition-pages.js');
  const it = Object.assign(clone(base), { num: '031', date: '2026-12-01', tags: ['Club finance'], seo_title: 'Titolo SEO 12', seo_description: 'Descrizione SEO 34',
    sections: [{ label: 'Il Bilancio', title: 'Utile di 22,7 milioni', body: ['Primo paragrafo con 22,7 milioni.', 'Secondo paragrafo.'], verdict: 'Verdetto 2025/26', sources: ['Bilancio 2025/26'], kpis: [{ label: 'Utile Inter', value: '+€22,7M', sub: 'secondo anno' }] }] });
  const items = tr.extract(it);
  t('inglese: si estraggono titolo, sottotitolo, apertura, tag, SEO, sezioni e KPI', ['title', 'subtitle', 'opener', 'tag.0', 'seo_title', 'seo_description', 's0.label', 's0.title', 's0.body.0', 's0.body.1', 's0.verdict', 's0.src.0', 's0.kpis.0.value'].every(id => items.some(i => i.id === id)));
  const good = {}; items.forEach(i => { good[i.id] = i.text.replace(/22,7/g, '22.7').replace(/^Il Bilancio$/, 'The Financials').replace(/[A-Za-z]+/g, w => w === 'The' || w === 'Financials' ? w : 'word'); });
  good['s0.label'] = 'The Financials';
  t('inglese: una traduzione con gli stessi numeri passa i controlli', tr.validate(items, good, it).length === 0, tr.validate(items, good, it).join(' | '));
  const badNum = Object.assign({}, good, { 's0.body.0': 'First paragraph with 22.8 million.' });
  t('inglese: un numero cambiato è BLOCCATO', tr.validate(items, badNum, it).some(e => /s0\.body\.0.*numeri/.test(e)));
  const badDash = Object.assign({}, good, { title: 'Profit \u2014 22.7 million' });
  t('inglese: il trattino lungo è BLOCCATO', tr.validate(items, badDash, it).some(e => /trattino/.test(e)));
  const srcIt = Object.assign({}, good, { 's0.src.0': 'Gazzetta dello Sport, 2025/26 accounts' });
  t('inglese: i nomi delle testate italiane nelle fonti non fanno fallire il controllo', tr.validate(items, srcIt, it).length === 0, tr.validate(items, srcIt, it).join(' | '));
  const itB = Object.assign(clone(it), { opener: 'Il Barcellona ha superato il miliardo di ricavi.' });
  const itBItems = tr.extract(itB), goodB = Object.assign({}, good, { opener: 'Barcelona has passed 1 billion in revenue.' });
  t('inglese: «il miliardo» può diventare «1 billion»', tr.validate(itBItems, goodB, itB).every(e => !/opener/.test(e)));
  const badIt = Object.assign({}, good, { subtitle: 'Il bilancio della società non ha dati' });
  t('inglese: testo rimasto in italiano è BLOCCATO', tr.validate(items, badIt, it).some(e => /italiano/.test(e)));
  const missing = Object.assign({}, good); delete missing['s0.verdict'];
  t('inglese: una stringa mancante è BLOCCATA', tr.validate(items, missing, it).some(e => /mancante/.test(e)));
  const en = tr.apply(it, good);
  t('inglese: il reinserimento conserva la struttura (sezioni, paragrafi, KPI, fonti)', en.sections.length === 1 && en.sections[0].body.length === 2 && en.sections[0].kpis.length === 1 && en.sections[0].sources.length === 1 && en.sections[0].kpis[0].value === good['s0.kpis.0.value']);
  t('inglese: il testo italiano originale non viene modificato', it.title === base.title && it.sections[0].title === 'Utile di 22,7 milioni');
  t('inglese: l\'impronta cambia se cambia il testo o la SEO', tr.sourceHash(it) !== tr.sourceHash(Object.assign({}, it, { seo_title: 'altro' })) && tr.sourceHash(it) === tr.sourceHash(clone(it)));
  const loc = g.localizedEdition(Object.assign({}, it, { en: { title: 'Profit of 22.7 million', subtitle: 'Sub', opener: 'Opener', tags: ['Club finance'], sections: [{ label: 'The Financials', title: 'T', body: ['One.'], kpis: [{ label: 'Inter profit', value: '+€22.7M', sub: 'second year' }], sources: ['Source'] }], seo_title: 'SEO EN', seo_description: 'SEO desc EN' } }));
  t('inglese: localizedEdition usa i testi inglesi e tiene numero e data', loc && loc.title === 'Profit of 22.7 million' && loc.num === '031' && loc.date === '2026-12-01');
  t('inglese: senza traduzione l\'edizione non ha pagina inglese', g.localizedEdition(it) === null && g.localizedEdition(Object.assign({}, it, { en: { title: 'x', sections: [] } })) === null);
  const page = g.buildEditionHtml(loc, { lang: 'en', has: new Set(['/en/edition-31']) });
  t('inglese: la pagina ha lang en, canonical /en/edition-31 e hreflang reciproci', /<html lang="en"/.test(page) && page.includes('<link rel="canonical" href="https://www.valoreatteso.com/en/edition-31">') && page.includes('hreflang="it" href="https://www.valoreatteso.com/edizione-31"') && page.includes('hreflang="en" href="https://www.valoreatteso.com/en/edition-31"'));
  t('inglese: titolo SEO inglese nella scheda e H1 dal titolo inglese', page.includes('<title>SEO EN</title>') && /<h1>Profit of 22\.7 million<\/h1>/.test(page));
  t('inglese: etichette fisse in inglese (nessun «Leggi», «Fonti», «Condividi»)', !/Leggi|Fonti:|Condividi|Iscriviti|Edizione #/.test(page.replace(/<a[^>]*data-va-lang[^>]*>/g, '')) && /Read ↓/.test(page) && /Sources:/.test(page) && /Edition #031/.test(page));
  t('inglese: il selettore porta alla pagina italiana', /data-va-lang href="\/edizione-31" hreflang="it"/.test(page));
  t('inglese: i moduli iscrizione hanno il testo inglese e la lingua letta da va.js', /Subscribe for free/.test(page) && /<script src="\/va\.js">/.test(page));
  const pageIt = g.buildEditionHtml(it, { hasEn: true });
  t('inglese: la pagina italiana ha hreflang e selettore verso l\'inglese solo se esiste la traduzione', pageIt.includes('hreflang="en" href="https://www.valoreatteso.com/en/edition-31"') && !g.buildEditionHtml(it, {}).includes('hreflang="en"'));
  const sm = g.buildSitemap([Object.assign({}, it, { en: loc && { title: 'x', sections: [{ label: 'a' }] } })]);
  t('inglese: il sitemap elenca la pagina inglese con le alternative di lingua', sm.includes('<loc>https://www.valoreatteso.com/en/edition-31</loc>') && sm.includes('xmlns:xhtml') && sm.includes('hreflang="x-default" href="https://www.valoreatteso.com/edizione-31"'));
  const sv = require('fs').readFileSync(require('path').join(__dirname, '..', 'va.js'), 'utf8');
  t('inglese: va.js sceglie i testi dalla lingua della pagina e marca la fonte «__en»', /VA_EN/.test(sv) && /__en/.test(sv) && /en-GB/.test(sv));
}

{ // comunicazione con immagine (auguri): builder, controlli sull'indirizzo e sui link
  const c = require('../api/_lib/communication-html');
  const ok = 'https://www.valoreatteso.com/auguri/natale-2026.jpg';
  const m = c.buildImageEmail({ subject: 'Buon Natale e buone feste da Valore Atteso', imageUrl: ok, imageAlt: 'Buon Natale e buone feste', test: false });
  t('comunicazione: l\'immagine è nell\'email con testo alternativo e larghezza 600', m.html.includes('<img src="' + ok + '"') && m.html.includes('alt="Buon Natale e buone feste"') && m.html.includes('width="600"'));
  t('comunicazione: link di cancellazione personale e info@ nell\'HTML e nel testo semplice', m.html.includes('/cancella?email={{EMAIL}}') && m.text.includes('/cancella?email={{EMAIL}}') && m.html.includes('mailto:info@valoreatteso.com'));
  t('comunicazione: {{EMAIL}} diventa l\'indirizzo codificato del destinatario', !c.fill(m.html, 'a+b@x.it').includes('{{EMAIL}}') && c.fill(m.html, 'a+b@x.it').includes('email=a%2Bb%40x.it'));
  t('comunicazione: tutti i link e le immagini puntano al sito (niente domini di terzi)', [...m.html.matchAll(/(?:href|src)="(https?:[^"]+)"/g)].every(x => /^https:\/\/www\.valoreatteso\.com\//.test(x[1])));
  t('comunicazione: nessun trattino lungo', !/[\u2014\u2013]/.test(m.html + m.text));
  t('comunicazione: la dicitura TEST compare solo nella prova', !/TEST EMAIL/.test(m.html) && /TEST EMAIL/.test(c.buildImageEmail({ subject: 's', imageUrl: ok, test: true }).html));
  t('comunicazione: immagini di terzi, percorsi con .. o formati diversi sono rifiutati', !c.imageUrlOk('https://evil.example/a.png') && !c.imageUrlOk('https://www.valoreatteso.com/../x.png') && !c.imageUrlOk('http://www.valoreatteso.com/a.png') && !c.imageUrlOk('https://www.valoreatteso.com/a.svg') && c.imageUrlOk(ok));
  t('comunicazione: il footer ha il link all\'informativa privacy (HTML e testo semplice)', m.html.includes('<a href="https://www.valoreatteso.com/privacy"') && m.text.includes('https://www.valoreatteso.com/privacy'));
  // Percorso reale dell'handler (Control Room → Comunicazioni), con Supabase e Resend simulati: nessun invio vero.
  pending.push((async () => {
    const path = require('path'), Module = require('module');
    const adminPath = require.resolve('../api/_lib/admin-auth');
    require.cache[adminPath] = { id: adminPath, filename: adminPath, loaded: true, exports: { requireAdmin: () => true, serviceKey: () => 'x', ipHash: () => 'h' } };
    delete require.cache[require.resolve('../api/_lib/send-utils')];
    const handler = require('../api/_lib/send-utils');
    const sent = [];
    class FakeResend { constructor() { this.emails = { send: async m => { sent.push(m); return { id: 'x' }; } }; } }
    const subs = [{ email: 'uno@example.com' }, { email: 'due+tag@example.com' }];
    const table = { select() { return table; }, eq() { return table; }, gte() { return table; }, insert: async () => ({}), then(res) { res({ data: subs, error: null }); } };
    // registro agent_runs simulato: righe già presenti (per saltare chi ha già ricevuto) e righe scritte
    let priorRuns = [];
    const logged = [];
    const runsTable = { select() { return runsTable; }, eq() { return runsTable; }, gte() { return runsTable; }, insert: async row => { logged.push(row); return {}; }, then(res) { res({ data: priorRuns, error: null }); } };
    const createClient = () => ({ from: name => (name === 'agent_runs' ? runsTable : table) });
    const call = async body => { let out; await handler({ method: 'POST', body, headers: {} }, { status: c => ({ json: j => { out = { code: c, json: j }; }, end: () => { out = { code: c }; } }) }, { createClient, Resend: FakeResend }); return out; };
    const base = { action: 'communication', subject: 'Buon Natale e buone feste da Valore Atteso', tipo: 'annuncio', image_url: ok, image_alt: 'Buon Natale e buone feste' };
    const testRes = await call(Object.assign({}, base, { subject: '[TEST] ' + base.subject, test_email: 'info@valoreatteso.com' }));
    const testMail = sent.splice(0);
    t('comunicazione: la PROVA a info@ contiene la riga «TEST EMAIL, non inviata agli iscritti.»', testRes.code === 200 && testMail.length === 1 && testMail[0].to === 'info@valoreatteso.com' && testMail[0].html.includes('TEST EMAIL, non inviata agli iscritti.') && testMail[0].text.includes('TEST EMAIL, non inviata agli iscritti.'));
    const noConfirm = await call(base);
    t('comunicazione: senza la conferma INVIA non parte nulla', noConfirm.code === 400 && sent.length === 0);
    const real = await call(Object.assign({}, base, { confirm: 'INVIA' }));
    const mails = sent.splice(0);
    t('comunicazione: l\'INVIO REALE va a ogni iscritto confermato (uno per indirizzo)', real.code === 200 && mails.length === 2 && mails.map(x => x.to).sort().join() === 'due+tag@example.com,uno@example.com');
    t('comunicazione: l\'INVIO REALE NON contiene «TEST EMAIL» né «[TEST]» (HTML, testo semplice, oggetto)', mails.every(x => !/TEST EMAIL|\[TEST\]/i.test(x.html + x.text + x.subject)));
    t('comunicazione: l\'INVIO REALE ha mittente «Valore Atteso», privacy e cancellazione personale', mails.every(x => x.from === 'Valore Atteso <info@valoreatteso.com>' && x.html.includes('https://www.valoreatteso.com/privacy') && x.text.includes('https://www.valoreatteso.com/privacy') && !x.html.includes('{{EMAIL}}')) && mails[0].html.includes('email=') && mails[0].html !== mails[1].html);
    // Provider Brevo (EMAIL_PROVIDER=brevo): nessuna chiamata a Resend, l'invio reale passa da Brevo.
    const oldEnv = [process.env.EMAIL_PROVIDER, process.env.BREVO_KEY], oldFetch = global.fetch, brevoCalls = [];
    process.env.EMAIL_PROVIDER = 'brevo'; process.env.BREVO_KEY = 'chiave-finta';
    global.fetch = async (url, opt) => { brevoCalls.push({ url, body: JSON.parse(opt.body) }); return { ok: true, status: 201, text: async () => '{}' }; };
    try {
      const realB = await call(Object.assign({}, base, { confirm: 'INVIA' }));
      t('comunicazione: con EMAIL_PROVIDER=brevo l\'invio reale passa da Brevo (2 iscritti, nessuna chiamata a Resend)', realB.code === 200 && realB.json.sent === 2 && sent.length === 0 && brevoCalls.length === 2 && brevoCalls.every(x => x.url === 'https://api.brevo.com/v3/smtp/email' && x.body.sender.email === 'info@valoreatteso.com' && x.body.sender.name === 'Valore Atteso' && !/TEST EMAIL|\[TEST\]/i.test(x.body.htmlContent + x.body.textContent + x.body.subject)));
      brevoCalls.length = 0;
      const testB = await call(Object.assign({}, base, { subject: '[TEST] ' + base.subject, test_email: 'info@valoreatteso.com' }));
      t('comunicazione: con Brevo la prova a info@ contiene la riga TEST e una sola email', testB.code === 200 && brevoCalls.length === 1 && brevoCalls[0].body.htmlContent.includes('TEST EMAIL, non inviata agli iscritti.'));
    } finally {
      global.fetch = oldFetch;
      if (oldEnv[0] === undefined) delete process.env.EMAIL_PROVIDER; else process.env.EMAIL_PROVIDER = oldEnv[0];
      if (oldEnv[1] === undefined) delete process.env.BREVO_KEY; else process.env.BREVO_KEY = oldEnv[1];
    }
    // Invio parziale e rifiuti: niente viene scartato in silenzio, e un secondo invio salta chi ha già ricevuto.
    {
      const many = Array.from({ length: 20 }, (_, i) => ({ email: 'utente' + i + '@example.com' }));
      subs.length = 0; many.forEach(x => subs.push(x));
      const e0 = [process.env.EMAIL_PROVIDER, process.env.BREVO_KEY], f0 = global.fetch;
      process.env.EMAIL_PROVIDER = 'brevo'; process.env.BREVO_KEY = 'chiave-finta';
      let inflight = 0, maxInflight = 0, rifiuta = new Set();
      const consegnate = [];
      global.fetch = async (url, opt) => {
        const b = JSON.parse(opt.body); const to = b.to[0].email;
        inflight++; maxInflight = Math.max(maxInflight, inflight);
        await new Promise(r => setTimeout(r, 5));
        inflight--;
        if (rifiuta.has(to)) return { ok: false, status: 400, text: async () => '{"message":"rifiutata di prova"}' };
        consegnate.push(to);
        return { ok: true, status: 201, text: async () => '{}' };
      };
      try {
        rifiuta = new Set(['utente3@example.com', 'utente7@example.com']);
        logged.length = 0; priorRuns = [];
        const r1 = await call(Object.assign({}, base, { confirm: 'INVIA' }));
        t('comunicazione: Brevo a blocchi piccoli (al massimo 8 richieste insieme)', maxInflight <= 8 && maxInflight >= 2);
        t('comunicazione: i rifiuti non spariscono: la risposta riporta inviate, rifiutate ed errori', r1.code === 200 && r1.json.sent === 18 && r1.json.failed === 2 && r1.json.remaining === 0 && Array.isArray(r1.json.errors) && r1.json.errors[0] && r1.json.errors[0].status === 400 && r1.json.errors[0].count === 2);
        t('comunicazione: il registro agent_runs ha sent/failed/errori e solo gli indirizzi consegnati', logged.length === 1 && logged[0].status === 'partial' && logged[0].data.sent === 18 && logged[0].data.failed === 2 && logged[0].data.sent_emails.length === 18 && !logged[0].data.sent_emails.includes('utente3@example.com') && !JSON.stringify(logged[0].data.errors).includes('@'));
        // secondo giro: stessa comunicazione, chi ha già ricevuto viene saltato (solo i 2 rifiutati riprovano)
        priorRuns = [{ data: logged[0].data }]; rifiuta = new Set(); consegnate.length = 0;
        const r2 = await call(Object.assign({}, base, { confirm: 'INVIA' }));
        t('comunicazione: il rilancio salta chi ha già ricevuto e invia solo ai mancanti', r2.code === 200 && r2.json.sent === 2 && r2.json.skipped === 18 && consegnate.sort().join() === 'utente3@example.com,utente7@example.com');
        // già tutti raggiunti: nessun invio
        priorRuns = [{ data: { subject: base.subject, sent_emails: many.map(x => x.email) } }]; consegnate.length = 0;
        const r3 = await call(Object.assign({}, base, { confirm: 'INVIA' }));
        t('comunicazione: se tutti hanno già ricevuto non parte nulla', r3.code === 200 && r3.json.sent === 0 && consegnate.length === 0);
        // esclusione manuale (es. elenco ricavato dai log Brevo)
        priorRuns = []; consegnate.length = 0;
        const r4 = await call(Object.assign({}, base, { confirm: 'INVIA', exclude_emails: ['UTENTE0@example.com', 'utente1@example.com'] }));
        t('comunicazione: exclude_emails salta gli indirizzi indicati (senza badare alle maiuscole)', r4.json.sent === 18 && r4.json.skipped === 2 && !consegnate.includes('utente0@example.com'));
        // 429 una volta poi ok: il retry recupera, nessun rifiuto
        let primo = true; consegnate.length = 0; subs.length = 0; subs.push({ email: 'solo@example.com' });
        global.fetch = async (url, opt) => { if (primo) { primo = false; return { ok: false, status: 429, text: async () => '{"code":"too_many_requests"}' }; } consegnate.push(JSON.parse(opt.body).to[0].email); return { ok: true, status: 201, text: async () => '{}' }; };
        const r5 = await call(Object.assign({}, base, { confirm: 'INVIA' }));
        t('comunicazione: su 429 Brevo riprova con pausa e poi consegna', r5.json.sent === 1 && r5.json.failed === 0 && consegnate.length === 1);
      } finally {
        global.fetch = f0;
        if (e0[0] === undefined) delete process.env.EMAIL_PROVIDER; else process.env.EMAIL_PROVIDER = e0[0];
        if (e0[1] === undefined) delete process.env.BREVO_KEY; else process.env.BREVO_KEY = e0[1];
      }
    }
    {
      const { sendViaBrevoDetailed } = require('../api/_lib/mailer');
      const k0 = process.env.BREVO_KEY, f1 = global.fetch; process.env.BREVO_KEY = 'chiave-finta';
      let chiamate = 0; global.fetch = async () => { chiamate++; return { ok: true, status: 201, text: async () => '{}' }; };
      try {
        const msgs = Array.from({ length: 30 }, (_, i) => ({ from: 'Valore Atteso <info@valoreatteso.com>', to: 'x' + i + '@example.com', subject: 's', html: 'h' }));
        const o = await sendViaBrevoDetailed(msgs, { chunk: 8, pauseMs: 0, deadline: Date.now() - 1 });
        t('mailer: oltre il tempo limite non parte altro e i destinatari rimasti sono riportati', o.sent === 0 && o.notAttempted.length === 30 && chiamate === 0);
        const o2 = await sendViaBrevoDetailed(msgs, { chunk: 8, pauseMs: 0 });
        t('mailer: 30 messaggi a blocchi da 8, tutti consegnati e nessuno perso', o2.sent === 30 && o2.failed === 0 && o2.notAttempted.length === 0 && chiamate === 30);
      } finally { global.fetch = f1; if (k0 === undefined) delete process.env.BREVO_KEY; else process.env.BREVO_KEY = k0; }
    }
    delete require.cache[adminPath];
  })());
  let threw = false; try { c.buildImageEmail({ subject: 's', imageUrl: 'https://evil.example/a.png' }); } catch (e) { threw = true; }
  t('comunicazione: un indirizzo immagine non valido blocca la costruzione', threw);
  const fsx = require('fs'), px = require('path');
  t('comunicazione: l\'immagine degli auguri esiste e pesa meno di 200 KB', fsx.existsSync(px.join(__dirname, '..', 'auguri', 'natale-2026.jpg')) && fsx.statSync(px.join(__dirname, '..', 'auguri', 'natale-2026.jpg')).size < 200 * 1024);
}

Promise.all(pending).then(() => {
  console.log(rows.join('\n'));
  console.log(`\n${pass} ok, ${fail} falliti`);
  process.exit(fail ? 1 : 0);
}).catch(e => { console.error(e); process.exit(1); });
