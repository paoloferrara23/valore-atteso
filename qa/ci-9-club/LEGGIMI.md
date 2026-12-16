# QA: 9 nuovi club in Club Intelligence (dicembre 2026)

Contenuto della cartella (escluso dal deploy con `.vercelignore`):

- `tabella-controllo.md`: per ogni nuovo club, i valori della banca dati e quelli inseriti dalla migrazione (117 voci).
- `screenshot/`: classifica completa dei 15 club, scheda di un club sul bilancio separato (Fiorentina) e di uno sul consolidato (Lazio), a 1280 e 375 px. Dati simulati (nessuna richiesta reale a Supabase).
- `ci-dati-15-club.json`: le 3 tabelle (`clubs`, `club_financials`, `club_deals`) come le restituirebbe Supabase dopo la migrazione: i 6 club esistenti (identici a `qa/fase-4/ci-dati.json`) più i 9 nuovi.
- `ci-prima-6-club.txt`, `ci-dopo-6-club.txt`, `ci-diff-6-club-esistenti.txt`: prima/dopo con `node scripts/qa-ci-snapshot.js <sito> <uscita.txt> <dati.json>` sui soli 6 club esistenti. Le uniche differenze sono l'etichetta del perimetro nella testata di ogni club e, per Napoli (bilancio separato), il segno «sep.» e l'avviso sul perimetro. Nessun dato dei 6 club cambia.
- `ci-dopo-15-club.txt`: lo stesso snapshot con i 15 club.

La migrazione è `sql/2026-12-16_club_intelligence_serie_a_9_club.sql`. Rieseguibile (`insert ... on conflict`), tocca solo i 9 slug nuovi. La pagina legge le tabelle in diretta: eseguirla equivale a pubblicare i club.
