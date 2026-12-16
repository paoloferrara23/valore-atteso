# QA: completamento dati Club Intelligence (dicembre 2026)

Cartella esclusa dal deploy (`.vercelignore`). Migrazione: `sql/2026-12-16_club_intelligence_completamento_dati.sql` (rieseguibile, riempie solo campi vuoti, **non applicata**).

## Contenuto
- `tabella-controllo.md`: per ogni club e voce, valore inserito, valore della banca dati o pagina del PDF, fonte.
- `screenshot/`: classifica dei 15 club, scheda di Bologna con il conto economico e scheda di Lazio con la composizione dei ricavi, a 1280 e 375 px (dati simulati identici a quelli che avrà il database dopo la migrazione).
- `ci-prima.txt`, `ci-dopo.txt`, `ci-diff-solo-pagina.txt`, `ci-dati-dopo.json`: snapshot testuali prima/dopo con `node scripts/qa-ci-snapshot.js`. Con gli stessi dati la nuova pagina cambia solo: «Nessuna operazione registrata» nei 10 club senza operazioni e la capienza «· 0» che non compare più per Roma e Milan. Con i dati nuovi cambiano solo le schede dei 9 club.

## Campi rimasti n/d, con il motivo
| Campo | Club | Motivo |
|---|---|---|
| Tutte le voci A3 (13) | Lazio | PDF non ottenibile: l'host `mediaverse.sslazio.hiway.media` non è raggiungibile dalla sessione e la copia su Drive supera il limite di 10 MB del connettore |
| `attivita_correnti`, `passivita_correnti` (indicatore di liquidità) | tutti tranne Parma | non esposte come voci nei bilanci; Torino espone solo le passività correnti (91,97 milioni, p. 5) e Fiorentina solo il rapporto Co.Vi.So.C. dichiarato (0,735, p. 22) |
| `valore_produzione_prev` | Genoa | l'esercizio precedente è di 6 mesi (p. 14, 34): non confrontabile |
| `valore_produzione_prev` | Parma | durata dell'esercizio precedente non dichiarata in modo chiaro (p. 7) |
| `clubs.owner` | Lazio, Fiorentina, Udinese, Hellas Verona | il bilancio non nomina la proprietà (Fiorentina e Udinese: «socio unico» senza nome) o non è disponibile |
| `clubs.stadium` | Lazio, Sassuolo | Lazio: nessun documento; Sassuolo: il bilancio nomina solo lo «Stadio Ricci», non lo stadio di gara |
| `clubs.capacity` | 9 club + AS Roma + AC Milan | nessuna fonte ufficiale raggiungibile: i siti dei club non si risolvono dalla sessione (`ENOTFOUND`) e i bilanci non riportano la capienza |
| `clubs.founded` | 9 club | come sopra |

I valori di proprietà e stadio presenti vengono da bilanci ufficiali (pagina in tabella di controllo), non dai siti dei club.

## Club della Parte B esclusi (nessuna riga in `clubs` né in `club_financials`)
Como, Cagliari, Empoli, Lecce, Monza, Venezia.
- I siti ufficiali non sono raggiungibili dalla sessione (`getaddrinfo ENOTFOUND`) e la ricerca web ha restituito solo articoli di stampa e aggregatori, che per regola non sono fonte.
- Monza chiude l'esercizio al 31 dicembre: il solo documento ufficiale trovato è il bilancio al 31/12/2023, non quello 2024/25.
- Como: il pro-forma di gruppo della banca dati non va pubblicato; il bilancio civilistico ufficiale non è stato trovato.
- Cremonese non aggiunta (nel 2024/25 non era in Serie A).

## Note di lettura
- Bologna e Udinese sono PDF scansionati letti con OCR; i totali dei costi quadrano con le voci estratte.
- Voci a zero (Genoa svalutazioni; Bologna, Udinese, Sassuolo, Hellas accantonamenti; Sassuolo svalutazioni): voci assenti nel prospetto, con totale dei costi coerente.
- Le voci estratte dai PDF portano `pnl.dettaglio_fonte.da_ricontrollare = true` con le pagine.
