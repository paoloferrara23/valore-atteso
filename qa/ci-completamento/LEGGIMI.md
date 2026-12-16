# QA: Club Intelligence, Serie A 2026/27 (dicembre 2026)

Cartella esclusa dal deploy (`.vercelignore`). Migrazioni (rieseguibili, **non applicate**):
- `sql/2026-12-16_club_intelligence_completamento_dati.sql`: completa 8 club già in pagina (Lazio, Genoa, Parma, Fiorentina, Torino, Bologna, Udinese, Sassuolo). Riempie solo campi vuoti.
- `sql/2026-12-16_club_intelligence_serie_a_2026_27_club_mancanti.sql`: aggiunge i 6 club mancanti (Cagliari, Como, Frosinone, Lecce, Monza, Venezia) con dati n/d e la nota sull'Atalanta.

## Contenuto
- `tabella-controllo.md`: club, voce, valore inserito, fonte (banca dati, PDF con pagina, calcolo).
- `screenshot/`: classifica a 1280 e 375 px con i club della Serie A 2026/27 (più l'Hellas Verona, ancora in pagina), scheda di un club senza bilancio (Como), conto economico di Bologna, composizione dei ricavi della Lazio.
- `ci-prima.txt`, `ci-dopo.txt`, `ci-diff-solo-pagina.txt`, `ci-dati-dopo.json`: snapshot testuali prima/dopo con `node scripts/qa-ci-snapshot.js`.

## Come ho fatto gli altri ricavi della Lazio
Nel bilancio IFRS le plusvalenze (11,49) sono fuori dai ricavi. La scheda ora mostra: diritti TV 94,47 + commerciali 20,88 + gare 22,89 + altri ricavi 7,80 = **146,04** (totale ricavi), e sotto, separate, le plusvalenze «fuori dai ricavi». Gli altri ricavi sono quindi il totale meno diritti TV, commerciali e gare (senza sottrarre le plusvalenze): 146,04 − 94,47 − 20,88 − 22,89 = 7,80. Prima la somma delle voci mostrate (con le plusvalenze) faceva 149,73. Lo stesso vale nel conto economico. Il valore 7,80 va inserito solo insieme a questa pagina: la migrazione e il codice vanno in produzione insieme.

## Campi rimasti n/d
| Campo | Club | Motivo |
|---|---|---|
| Tutte le voci A3 (13) | Lazio | PDF non ottenibile: l'host `mediaverse.sslazio.hiway.media` non è raggiungibile dalla sessione e la copia su Drive supera il limite di 10 MB del connettore |
| `attivita_correnti`, `passivita_correnti` (liquidità FIGC) | tutti tranne Parma | non esposte come voci; Torino espone solo le passività correnti (91,97 milioni, p. 5), Fiorentina solo il rapporto Co.Vi.So.C. dichiarato (0,735, p. 22) |
| `valore_produzione_prev` | Genoa | l'esercizio precedente è di 6 mesi (p. 14, 34) |
| `valore_produzione_prev` | Parma | durata dell'esercizio precedente non dichiarata in modo chiaro (p. 7) |
| `saldo_straordinaria` | tutti | voce non più prevista dall'OIC dal 2016; la Lazio è in IFRS |
| `net_debt` (posizione finanziaria netta) | Genoa, Parma, Udinese | non disponibile in banca dati (A5), lasciata n/d |
| `clubs.owner` | Lazio, Fiorentina, Udinese | il bilancio non nomina la proprietà («socio unico» senza nome) o non è disponibile |
| `clubs.stadium` | Lazio, Sassuolo | Lazio: nessun documento; Sassuolo: il bilancio nomina solo lo «Stadio Ricci», non lo stadio di gara |
| `clubs.capacity` | 8 club + AS Roma + AC Milan | nessuna fonte ufficiale raggiungibile: i siti dei club non si risolvono dalla sessione e i bilanci non riportano la capienza. La pagina mostra n/d, non «· 0» |
| `clubs.founded` | 8 club | come sopra |
| Tutti i dati economici | Cagliari, Como, Frosinone, Lecce, Monza, Venezia | nessun bilancio in banca dati (Como: solo pro-forma di gruppo «da verificare», non usato) |

Le proprietà e gli stadi presenti vengono da bilanci ufficiali (pagina in tabella di controllo), non dai siti dei club.

## Bilanci ufficiali trovati sui siti dei club (solo URL, nessun numero pubblicato)
- **Monza** (esercizio al 31 dicembre): pagina https://www.acmonza.com/it/informazioni-finanziarie/ con il bilancio al 31/12/2024 (https://www.acmonza.com/images/pages/docs/Monza-1912-NYtHS14sKbhOxvF.pdf) e i precedenti. Il bilancio al 31/12/2025 (quello che sarebbe il «2024/25») non risulta tra i documenti trovati.
- **Como**: https://comofootball.com/en/documenti-societari/ elenca il «Group Performance Consolidation Statement» al 30/06/2025 (pro-forma, https://comofootball.com/en/como-1907-group-performance-consolidation-statement-30.06.2025/) e il fascicolo di bilancio al 30/06/2024. Nessun bilancio civilistico al 30/06/2025 tra i documenti trovati.
- **Cagliari**: il sito riporta l'approvazione del bilancio al 30/06/2025 (https://cagliaricalcio.com/news/cagliari-calcio-passa-di-mano-approvato-bilancio-nuovo-cda-giulini-gupta/) ma non il documento.
- **Lecce, Frosinone, Venezia**: nessun bilancio 2024/25 trovato sui siti ufficiali.
- I siti non sono raggiungibili dalla sessione per scaricare i PDF (`ENOTFOUND`): gli URL sono emersi dalla ricerca, i documenti non sono stati letti.

## Parte C: controlli sui club già presenti (non corretti)
1. **Gestione calciatori in pagina contro plusvalenze in banca dati**: Inter 21,5 contro 14,37 (consolidato, p. 46); Roma 48,7 contro 29,89 (consolidato, p. 22); Milan 83,2 contro 55,90 (consolidato, p. 93). Confermato sul foglio.
2. **Posizione finanziaria netta del Milan**: in pagina debito 92,6; in banca dati, consolidato, cassa netta +2,59 (p. 81). Nel separato la banca dati ha un debito netto di 80,84 (p. 198).
3. **Ammortamenti**: nei 6 club storici la colonna `amortization` è il totale degli ammortamenti (es. Inter 82,1); nei club aggiunti dopo è solo l'ammortamento dei diritti dei calciatori (colonna AMM_DIR della banca dati; per Inter la banca dati ha 67,05, per Juventus 124,93). I totali estratti dai PDF sono in `pnl.ammortamenti_totali`.
4. **Juventus**: in pagina TV 177,4 e commerciali 115,9, valori che la banca dati conferma sul prospetto (p. 149: TV 177,39; commerciali 115,93 = sponsorizzazioni e pubblicità 105,62 + vendite e licenze 10,31). Ma la nota già pubblicata e `pnl.ricavi_ufficiali_2024_25` dicono che quella scomposizione «non è conforme al bilancio» e riportano altre voci (sponsorizzazioni 105,6; vendite 10,3; proventi gestione diritti 109,7; altri 61,2). Le due fonti interne non coincidono: va deciso quale tenere.
5. **Hellas Verona**: è in pagina ma non è nella Serie A 2026/27. Non l'ho toccato né completato: decide Paolo se toglierlo.

## Note di lettura
- Bologna e Udinese sono PDF scansionati letti con OCR; i totali dei costi quadrano con le voci estratte.
- Voci a zero (Genoa svalutazioni; Bologna, Udinese, Sassuolo accantonamenti; Sassuolo svalutazioni): voci assenti nel prospetto, con totale dei costi coerente.
- Le voci estratte dai PDF portano `pnl.dettaglio_fonte.da_ricontrollare = true` con le pagine.
- Un club senza bilancio ha una riga `club_financials` con `verified = false` e nessun numero: la pagina legge solo la nota.
