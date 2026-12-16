-- Club Intelligence: completamento dei club già in pagina che restano in Serie A 2026/27 (Lazio, Genoa, Parma, Fiorentina,
-- Torino, Bologna, Udinese, Sassuolo). Bilanci 2024-25 (esercizio solare: bilancio al 31/12/2025). L'Hellas Verona non è toccato.
-- Rieseguibile e non distruttivo: riempie SOLO campi vuoti. Nei campi jsonb le chiavi già presenti hanno la precedenza
-- (nuove || esistenti). Non modifica nessun valore già pubblicato. Non tocca subscribers, editions, newsletter.
-- La pagina /club-intelligence legge queste tabelle in diretta: l'esecuzione equivale a pubblicare.
-- I blocchi sono indipendenti: si possono eseguire uno alla volta.

-- ============================================================================================================
-- BLOCCO 1 · A1 altri ricavi e A2 conto economico (banca dati «VA Banca dati bilanci», righe verificate)
-- ============================================================================================================
-- A1: altri ricavi = ricavi totali - diritti TV - commerciali - gare - plusvalenze.
-- Lazio (IFRS): le plusvalenze sono fuori dai ricavi. La scheda le mostra fuori dalla composizione: diritti TV 94,47 + commerciali 20,88
-- + gare 22,89 + altri ricavi 7,80 = 146,04 (il totale). Prima la somma delle voci mostrate (con le plusvalenze 11,49) faceva 149,73.
update club_financials f
set revenue_other = v.altri_ricavi,
    notes = coalesce(f.notes, '') || v.nota
from (values
  ('lazio', 7.8::numeric, ' | altri ricavi: calcolati per differenza (ricavi totali meno diritti TV, commerciali e gare; le plusvalenze sono fuori dai ricavi nello schema IFRS)'),
  ('genoa', 41.48::numeric, ' | altri ricavi: calcolati per differenza (ricavi totali meno diritti TV, commerciali, gare e plusvalenze)'),
  ('parma', 7.95::numeric, ' | altri ricavi: calcolati per differenza (ricavi totali meno diritti TV, commerciali, gare e plusvalenze)'),
  ('fiorentina', 30.51::numeric, ' | altri ricavi: calcolati per differenza (ricavi totali meno diritti TV, commerciali, gare e plusvalenze)'),
  ('torino', 13.47::numeric, ' | altri ricavi: calcolati per differenza (ricavi totali meno diritti TV, commerciali, gare e plusvalenze)'),
  ('bologna', 11.34::numeric, ' | altri ricavi: calcolati per differenza (ricavi totali meno diritti TV, commerciali, gare e plusvalenze)'),
  ('udinese', 12.38::numeric, ' | altri ricavi: calcolati per differenza (ricavi totali meno diritti TV, commerciali, gare e plusvalenze)'),
  ('sassuolo', 23.1::numeric, ' | altri ricavi: calcolati per differenza (ricavi totali meno diritti TV, commerciali, gare e plusvalenze)')
) as v(slug, altri_ricavi, nota), clubs c
where c.slug = v.slug and f.club_id = c.id and f.season = '2024-25' and f.revenue_other is null;

-- A2: ebt, imposte (costo in positivo; negative = beneficio fiscale), reddito_netto. Controllo: ebt - imposte = reddito_netto
-- (Sassuolo: -38,78 contro -38,77 per arrotondamento delle fonti). costo_personale e ammortamenti dalle colonne wages e amortization già pubblicate.
-- Attenzione: nei club aggiunti il 16/12 la colonna amortization è il solo ammortamento dei diritti dei calciatori.
-- Lazio: plusvalenze_fuori_ricavi = true.
update club_financials f
set pnl = jsonb_build_object('costo_personale', f.wages, 'ammortamenti', f.amortization) || v.pnl::jsonb || coalesce(f.pnl, '{}'::jsonb)
from (values
  ('lazio', '{"ebt": -20.98, "imposte": -3.82, "reddito_netto": -17.16, "plusvalenze_fuori_ricavi": true}'),
  ('genoa', '{"ebt": -32.3, "imposte": 0.31, "reddito_netto": -32.61}'),
  ('parma', '{"ebt": 0.17, "imposte": 1.55, "reddito_netto": -1.38}'),
  ('fiorentina', '{"ebt": -17.71, "imposte": 5.52, "reddito_netto": -23.23}'),
  ('torino', '{"ebt": -15.38, "imposte": -2.28, "reddito_netto": -13.1}'),
  ('bologna', '{"ebt": 19.56, "imposte": 5.61, "reddito_netto": 13.95}'),
  ('udinese', '{"ebt": 4.0, "imposte": 1.08, "reddito_netto": 2.92}'),
  ('sassuolo', '{"ebt": -50.62, "imposte": -11.84, "reddito_netto": -38.77}')
) as v(slug, pnl), clubs c
where c.slug = v.slug and f.club_id = c.id and f.season = '2024-25';

-- ============================================================================================================
-- BLOCCO 2 · A3 voci di dettaglio ESTRATTE DAI PDF UFFICIALI: DA RICONTROLLARE PRIMA DELLA PRODUZIONE
-- ============================================================================================================
-- Fonte: bilanci ufficiali dei club (copie identiche per hash a quelle del Catalogo documenti). Pagine = indice di pagina del PDF.
-- Bologna e Udinese sono PDF scansionati letti con OCR; i totali dei costi quadrano con le voci estratte.
-- ammortamenti_totali = ammortamenti immateriali + materiali del conto economico (pnl.ammortamenti resta la colonna pubblicata).
-- Voci non esposte in modo chiaro: assenti (n/d). Saldo straordinario: voce non più prevista dall'OIC dal 2016. Lazio: nessuna voce
-- (PDF non ottenibile). attivita_correnti e passivita_correnti solo dove entrambe sono esposte (Parma).
update club_financials f
set pnl = v.pnl::jsonb || coalesce(f.pnl, '{}'::jsonb)
from (values
  ('genoa', '{"costo_materie": 3.03, "costo_servizi": 19.73, "affitti_noleggi": 2.88, "oneri_diversi": 9.66, "accantonamenti": 1.35, "svalutazioni": 0.0, "ammortamenti_totali": 53.28, "proventi_finanziari": 1.77, "oneri_finanziari": 7.79, "saldo_finanziaria": -6.08, "dettaglio_fonte": {"da_ricontrollare": true, "documento": "Genoa_2024-25_BilancioConsolidato_CONS.pdf (consolidato 30/06/2025, OIC)", "pagine_pdf": {"costo_materie": "6", "costo_servizi": "6", "affitti_noleggi": "6", "oneri_diversi": "19, 80", "accantonamenti": "6", "svalutazioni": "6", "ammortamenti_totali": "6", "proventi_finanziari": "7", "oneri_finanziari": "7", "saldo_finanziaria": "7"}}}'),
  ('parma', '{"costo_materie": 3.09, "costo_servizi": 24.31, "affitti_noleggi": 1.56, "oneri_diversi": 7.49, "accantonamenti": 3.08, "svalutazioni": 0.13, "ammortamenti_totali": 24.45, "proventi_finanziari": 0.03, "oneri_finanziari": 0.01, "saldo_finanziaria": 0.02, "attivita_correnti": 61.54, "passivita_correnti": 70.48, "dettaglio_fonte": {"da_ricontrollare": true, "documento": "Parma_2025_BilancioConsolidato_CONS.pdf (consolidato 31/12/2025, OIC)", "pagine_pdf": {"costo_materie": "16", "costo_servizi": "16", "affitti_noleggi": "16", "oneri_diversi": "16", "accantonamenti": "16", "svalutazioni": "16, 7", "ammortamenti_totali": "16, 7", "proventi_finanziari": "16", "oneri_finanziari": "16", "saldo_finanziaria": "16", "attivita_correnti": "6", "passivita_correnti": "6"}}}'),
  ('fiorentina', '{"costo_materie": 2.8, "costo_servizi": 35.43, "affitti_noleggi": 2.14, "oneri_diversi": 25.9, "accantonamenti": 0.75, "svalutazioni": 1.72, "ammortamenti_totali": 52.72, "proventi_finanziari": 3.97, "oneri_finanziari": 4.04, "saldo_finanziaria": -0.08, "valore_produzione_prev": 199.9, "dettaglio_fonte": {"da_ricontrollare": true, "documento": "Fiorentina_2024-25_BilancioEsercizio_SEP.pdf (separato 30/06/2025, OIC)", "pagine_pdf": {"costo_materie": "31", "costo_servizi": "31", "affitti_noleggi": "31", "oneri_diversi": "32", "accantonamenti": "32", "svalutazioni": "32", "ammortamenti_totali": "31, 32", "proventi_finanziari": "32", "oneri_finanziari": "32", "saldo_finanziaria": "32", "valore_produzione_prev": "31"}}}'),
  ('torino', '{"costo_materie": 1.72, "costo_servizi": 18.72, "affitti_noleggi": 1.77, "oneri_diversi": 4.9, "accantonamenti": 0.14, "svalutazioni": 4.34, "ammortamenti_totali": 34.53, "proventi_finanziari": 0.21, "oneri_finanziari": 3.06, "saldo_finanziaria": -2.85, "valore_produzione_prev": 134.54, "dettaglio_fonte": {"da_ricontrollare": true, "documento": "Torino_2025_BilancioEsercizio_SEP.pdf (separato 31/12/2025, OIC)", "pagine_pdf": {"costo_materie": "15", "costo_servizi": "15", "affitti_noleggi": "15", "oneri_diversi": "15", "accantonamenti": "15", "svalutazioni": "15", "ammortamenti_totali": "15", "proventi_finanziari": "15", "oneri_finanziari": "15", "saldo_finanziaria": "15", "valore_produzione_prev": "15"}}}'),
  ('bologna', '{"costo_materie": 1.96, "costo_servizi": 22.1, "affitti_noleggi": 4.34, "oneri_diversi": 43.19, "accantonamenti": 0.0, "svalutazioni": 8.95, "ammortamenti_totali": 36.94, "proventi_finanziari": 8.19, "oneri_finanziari": 11.16, "saldo_finanziaria": -2.96, "valore_produzione_prev": 127.8, "dettaglio_fonte": {"da_ricontrollare": true, "documento": "Bologna_2024-25_BilancioEsercizio_SEP.pdf (separato 30/06/2025, OIC; scansione, letta con OCR)", "pagine_pdf": {"costo_materie": "25", "costo_servizi": "25", "affitti_noleggi": "26", "oneri_diversi": "26", "accantonamenti": "26", "svalutazioni": "26", "ammortamenti_totali": "26", "proventi_finanziari": "26", "oneri_finanziari": "26", "saldo_finanziaria": "27", "valore_produzione_prev": "25"}}}'),
  ('udinese', '{"costo_materie": 2.95, "costo_servizi": 18.29, "affitti_noleggi": 1.04, "oneri_diversi": 14.45, "accantonamenti": 0.0, "svalutazioni": 3.78, "ammortamenti_totali": 48.05, "proventi_finanziari": 0.13, "oneri_finanziari": 7.55, "saldo_finanziaria": -6.99, "valore_produzione_prev": 120.87, "dettaglio_fonte": {"da_ricontrollare": true, "documento": "Udinese_2024-25_BilancioEsercizio_SEP.pdf (separato 30/06/2025, OIC; scansione, letta con OCR)", "pagine_pdf": {"costo_materie": "29", "costo_servizi": "29", "affitti_noleggi": "29", "oneri_diversi": "30", "accantonamenti": "30", "svalutazioni": "30", "ammortamenti_totali": "29, 30", "proventi_finanziari": "30", "oneri_finanziari": "30", "saldo_finanziaria": "30", "valore_produzione_prev": "29"}}}'),
  ('sassuolo', '{"costo_materie": 2.36, "costo_servizi": 17.58, "affitti_noleggi": 3.1, "oneri_diversi": 10.01, "accantonamenti": 0.0, "svalutazioni": 0.0, "ammortamenti_totali": 26.63, "proventi_finanziari": 1.96, "oneri_finanziari": 4.65, "saldo_finanziaria": -2.69, "valore_produzione_prev": 102.1, "dettaglio_fonte": {"da_ricontrollare": true, "documento": "Sassuolo_2025_BilancioEsercizio_SEP.pdf (separato 31/12/2025, OIC)", "pagine_pdf": {"costo_materie": "20", "costo_servizi": "20", "affitti_noleggi": "20", "oneri_diversi": "20", "accantonamenti": "20", "svalutazioni": "20", "ammortamenti_totali": "20", "proventi_finanziari": "20", "oneri_finanziari": "20", "saldo_finanziaria": "20", "valore_produzione_prev": "20"}}}')
) as v(slug, pnl), clubs c
where c.slug = v.slug and f.club_id = c.id and f.season = '2024-25';

-- ============================================================================================================
-- BLOCCO 3 · A4 anagrafica (clubs): solo da documenti ufficiali del club, solo se il campo è vuoto
-- ============================================================================================================
-- I siti dei club non erano raggiungibili da questa sessione: i valori vengono dai bilanci ufficiali (pagina in tabella di controllo).
-- Capienza e anno di fondazione: non trovati su fonte ufficiale, restano vuoti (la pagina mostra n/d). AS Roma e AC Milan: capienza non trovata.
update clubs c
set owner = coalesce(c.owner, v.owner),
    stadium = coalesce(c.stadium, v.stadium)
from (values
  ('genoa', 'Passion for Green Capital S.r.l. (Dan Viorel Sucu)', 'Stadio Luigi Ferraris'),
  ('parma', 'Krause Group Italia S.r.l. (99%)', 'Stadio Tardini'),
  ('fiorentina', null::text, 'Stadio Artemio Franchi'),
  ('torino', 'U.T. Communications S.p.A. (socio unico)', 'Stadio Olimpico Grande Torino'),
  ('bologna', 'BFC 1909 LUX SPV S.A. (controllante)', 'Stadio Dall''Ara'),
  ('udinese', null::text, 'Stadio Friuli - Dacia Arena'),
  ('sassuolo', 'Mapei S.p.A. (socio unico)', null::text)
) as v(slug, owner, stadium)
where c.slug = v.slug;

-- ============================================================================================================
-- Controllo finale
-- ============================================================================================================
do $$
begin
  if (select count(*) from club_financials f join clubs c on c.id = f.club_id
      where c.slug in ('lazio', 'genoa', 'parma', 'fiorentina', 'torino', 'bologna', 'udinese', 'sassuolo') and f.season = '2024-25' and f.revenue_other is not null and f.pnl->>'reddito_netto' is not null) <> 8 then
    raise exception 'club_intelligence: attesi 8 bilanci con altri ricavi e conto economico';
  end if;
end $$;
