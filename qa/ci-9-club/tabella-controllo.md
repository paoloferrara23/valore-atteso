# Tabella di controllo: 9 club Club Intelligence, 2024-25

Confronto tra i valori della banca dati («VA Banca dati bilanci», scheda «Dati», solo righe `verificato`, perimetro indicato) e i valori nella migrazione `sql/2026-12-16_club_intelligence_serie_a_9_club.sql`.
Valori in milioni di euro. «n.d.» = dato non disponibile, inserito come NULL (non stimato). Il valore del foglio è convertito dall'unità della riga (euro, migliaia, milioni) e arrotondato a 2 decimali.

## Lazio (consolidato)

| Voce | Banca dati | Colonna | Inserito | Esito |
|---|---:|---|---:|:---:|
| Ricavi totali | 146,04 | `revenue_total` | 146,04 | ✓ |
| Diritti TV | 94,47 | `revenue_broadcast` | 94,47 | ✓ |
| Commerciali | 20,88 | `revenue_commercial` | 20,88 | ✓ |
| Gare | 22,89 | `revenue_matchday` | 22,89 | ✓ |
| Plusvalenze | 11,49 | `player_trading_income` | 11,49 | ✓ |
| Costo personale | -98,19 | `wages (valore assoluto)` | 98,19 | ✓ |
| Amm. diritti calciatori | -34,25 | `amortization (valore assoluto)` | 34,25 | ✓ |
| EBITDA | 8,52 | `ebitda` | 8,52 | ✓ |
| EBIT | -16,82 | `ebit` | -16,82 | ✓ |
| Risultato netto | -17,16 | `net_result` | -17,16 | ✓ |
| Indebitamento finanziario netto | -66,30 | `net_debt (segno cambiato)` | 66,30 | ✓ |
| Patrimonio netto | -16,83 | `equity` | -16,83 | ✓ |
| Valore netto diritti calciatori | 109,67 | `pnl.valore_netto_diritti_calciatori` | 109,67 | ✓ |

## Genoa (consolidato)

| Voce | Banca dati | Colonna | Inserito | Esito |
|---|---:|---|---:|:---:|
| Ricavi totali | 128,00 | `revenue_total` | 128,00 | ✓ |
| Diritti TV | 43,97 | `revenue_broadcast` | 43,97 | ✓ |
| Commerciali | 13,71 | `revenue_commercial` | 13,71 | ✓ |
| Gare | 8,06 | `revenue_matchday` | 8,06 | ✓ |
| Plusvalenze | 20,78 | `player_trading_income` | 20,78 | ✓ |
| Costo personale | -63,73 | `wages (valore assoluto)` | 63,73 | ✓ |
| Amm. diritti calciatori | -45,56 | `amortization (valore assoluto)` | 45,56 | ✓ |
| EBITDA | 28,42 | `ebitda` | 28,42 | ✓ |
| EBIT | -26,21 | `ebit` | -26,21 | ✓ |
| Risultato netto | -32,61 | `net_result` | -32,61 | ✓ |
| Indebitamento finanziario netto | n.d. | `net_debt (segno cambiato)` | n.d. | ✓ |
| Patrimonio netto | -8,74 | `equity` | -8,74 | ✓ |
| Valore netto diritti calciatori | 68,44 | `pnl.valore_netto_diritti_calciatori` | 68,44 | ✓ |

## Parma (consolidato)

| Voce | Banca dati | Colonna | Inserito | Esito |
|---|---:|---|---:|:---:|
| Ricavi totali | 125,57 | `revenue_total` | 125,57 | ✓ |
| Diritti TV | 30,70 | `revenue_broadcast` | 30,70 | ✓ |
| Commerciali | 11,78 | `revenue_commercial` | 11,78 | ✓ |
| Gare | 5,69 | `revenue_matchday` | 5,69 | ✓ |
| Plusvalenze | 69,45 | `player_trading_income` | 69,45 | ✓ |
| Costo personale | -61,16 | `wages (valore assoluto)` | 61,16 | ✓ |
| Amm. diritti calciatori | -21,90 | `amortization (valore assoluto)` | 21,90 | ✓ |
| EBITDA | 27,80 | `ebitda` | 27,80 | ✓ |
| EBIT | 0,14 | `ebit` | 0,14 | ✓ |
| Risultato netto | -1,38 | `net_result` | -1,38 | ✓ |
| Indebitamento finanziario netto | n.d. | `net_debt (segno cambiato)` | n.d. | ✓ |
| Patrimonio netto | 31,13 | `equity` | 31,13 | ✓ |
| Valore netto diritti calciatori | n.d. | `pnl.valore_netto_diritti_calciatori` | n.d. | ✓ |

## Fiorentina (separato)

| Voce | Banca dati | Colonna | Inserito | Esito |
|---|---:|---|---:|:---:|
| Ricavi totali | 198,61 | `revenue_total` | 198,61 | ✓ |
| Diritti TV | 54,77 | `revenue_broadcast` | 54,77 | ✓ |
| Commerciali | 45,83 | `revenue_commercial` | 45,83 | ✓ |
| Gare | 11,28 | `revenue_matchday` | 11,28 | ✓ |
| Plusvalenze | 56,22 | `player_trading_income` | 56,22 | ✓ |
| Costo personale | -94,71 | `wages (valore assoluto)` | 94,71 | ✓ |
| Amm. diritti calciatori | -40,86 | `amortization (valore assoluto)` | 40,86 | ✓ |
| EBITDA | 37,56 | `ebitda` | 37,56 | ✓ |
| EBIT | -17,63 | `ebit` | -17,63 | ✓ |
| Risultato netto | -23,23 | `net_result` | -23,23 | ✓ |
| Indebitamento finanziario netto | 7,30 | `net_debt (segno cambiato)` | -7,30 | ✓ |
| Patrimonio netto | 268,84 | `equity` | 268,84 | ✓ |
| Valore netto diritti calciatori | 141,81 | `pnl.valore_netto_diritti_calciatori` | 141,81 | ✓ |

## Torino (separato)

| Voce | Banca dati | Colonna | Inserito | Esito |
|---|---:|---|---:|:---:|
| Ricavi totali | 122,50 | `revenue_total` | 122,50 | ✓ |
| Diritti TV | 41,99 | `revenue_broadcast` | 41,99 | ✓ |
| Commerciali | 17,14 | `revenue_commercial` | 17,14 | ✓ |
| Gare | 6,92 | `revenue_matchday` | 6,92 | ✓ |
| Plusvalenze | 42,98 | `player_trading_income` | 42,98 | ✓ |
| Costo personale | -68,90 | `wages (valore assoluto)` | 68,90 | ✓ |
| Amm. diritti calciatori | -34,46 | `amortization (valore assoluto)` | 34,46 | ✓ |
| EBITDA | 26,49 | `ebitda` | 26,49 | ✓ |
| EBIT | -12,53 | `ebit` | -12,53 | ✓ |
| Risultato netto | -13,10 | `net_result` | -13,10 | ✓ |
| Indebitamento finanziario netto | -42,60 | `net_debt (segno cambiato)` | 42,60 | ✓ |
| Patrimonio netto | 9,31 | `equity` | 9,31 | ✓ |
| Valore netto diritti calciatori | 58,57 | `pnl.valore_netto_diritti_calciatori` | 58,57 | ✓ |

## Bologna (separato)

| Voce | Banca dati | Colonna | Inserito | Esito |
|---|---:|---|---:|:---:|
| Ricavi totali | 224,16 | `revenue_total` | 224,16 | ✓ |
| Diritti TV | 90,64 | `revenue_broadcast` | 90,64 | ✓ |
| Commerciali | 28,00 | `revenue_commercial` | 28,00 | ✓ |
| Gare | 16,76 | `revenue_matchday` | 16,76 | ✓ |
| Plusvalenze | 77,42 | `player_trading_income` | 77,42 | ✓ |
| Costo personale | -84,12 | `wages (valore assoluto)` | 84,12 | ✓ |
| Amm. diritti calciatori | -40,67 | `amortization (valore assoluto)` | 40,67 | ✓ |
| EBITDA | 63,51 | `ebitda` | 63,51 | ✓ |
| EBIT | 22,57 | `ebit` | 22,57 | ✓ |
| Risultato netto | 13,95 | `net_result` | 13,95 | ✓ |
| Indebitamento finanziario netto | -18,81 | `net_debt (segno cambiato)` | 18,81 | ✓ |
| Patrimonio netto | 34,45 | `equity` | 34,45 | ✓ |
| Valore netto diritti calciatori | 98,58 | `pnl.valore_netto_diritti_calciatori` | 98,58 | ✓ |

## Udinese (separato)

| Voce | Banca dati | Colonna | Inserito | Esito |
|---|---:|---|---:|:---:|
| Ricavi totali | 141,70 | `revenue_total` | 141,70 | ✓ |
| Diritti TV | 36,96 | `revenue_broadcast` | 36,96 | ✓ |
| Commerciali | 10,64 | `revenue_commercial` | 10,64 | ✓ |
| Gare | 9,40 | `revenue_matchday` | 9,40 | ✓ |
| Plusvalenze | 72,32 | `player_trading_income` | 72,32 | ✓ |
| Costo personale | -42,14 | `wages (valore assoluto)` | 42,14 | ✓ |
| Amm. diritti calciatori | -36,50 | `amortization (valore assoluto)` | 36,50 | ✓ |
| EBITDA | 62,83 | `ebitda` | 62,83 | ✓ |
| EBIT | 11,00 | `ebit` | 11,00 | ✓ |
| Risultato netto | 2,92 | `net_result` | 2,92 | ✓ |
| Indebitamento finanziario netto | n.d. | `net_debt (segno cambiato)` | n.d. | ✓ |
| Patrimonio netto | 115,05 | `equity` | 115,05 | ✓ |
| Valore netto diritti calciatori | 43,03 | `pnl.valore_netto_diritti_calciatori` | 43,03 | ✓ |

## Sassuolo (separato)

| Voce | Banca dati | Colonna | Inserito | Esito |
|---|---:|---|---:|:---:|
| Ricavi totali | 70,70 | `revenue_total` | 70,70 | ✓ |
| Diritti TV | 16,205 | `revenue_broadcast` | 16,20 | ≈ |
| Commerciali | 26,79 | `revenue_commercial` | 26,79 | ✓ |
| Gare | 2,23 | `revenue_matchday` | 2,23 | ✓ |
| Plusvalenze | 2,38 | `player_trading_income` | 2,38 | ✓ |
| Costo personale | -59,09 | `wages (valore assoluto)` | 59,09 | ✓ |
| Amm. diritti calciatori | -25,85 | `amortization (valore assoluto)` | 25,85 | ✓ |
| EBITDA | -21,44 | `ebitda` | -21,44 | ✓ |
| EBIT | -47,92 | `ebit` | -47,92 | ✓ |
| Risultato netto | -38,77 | `net_result` | -38,77 | ✓ |
| Indebitamento finanziario netto | -56,66 | `net_debt (segno cambiato)` | 56,66 | ✓ |
| Patrimonio netto | 25,76 | `equity` | 25,76 | ✓ |
| Valore netto diritti calciatori | 56,94 | `pnl.valore_netto_diritti_calciatori` | 56,94 | ✓ |

## Hellas Verona (separato)

| Voce | Banca dati | Colonna | Inserito | Esito |
|---|---:|---|---:|:---:|
| Ricavi totali | 101,59 | `revenue_total` | 101,59 | ✓ |
| Diritti TV | 33,45 | `revenue_broadcast` | 33,45 | ✓ |
| Commerciali | 15,02 | `revenue_commercial` | 15,02 | ✓ |
| Gare | 5,51 | `revenue_matchday` | 5,51 | ✓ |
| Plusvalenze | 31,55 | `player_trading_income` | 31,55 | ✓ |
| Costo personale | -43,34 | `wages (valore assoluto)` | 43,34 | ✓ |
| Amm. diritti calciatori | -18,19 | `amortization (valore assoluto)` | 18,19 | ✓ |
| EBITDA | 20,70 | `ebitda` | 20,70 | ✓ |
| EBIT | -0,81 | `ebit` | -0,81 | ✓ |
| Risultato netto | -4,72 | `net_result` | -4,72 | ✓ |
| Indebitamento finanziario netto | -89,27 | `net_debt (segno cambiato)` | 89,27 | ✓ |
| Patrimonio netto | -6,95 | `equity` | -6,95 | ✓ |
| Valore netto diritti calciatori | 27,07 | `pnl.valore_netto_diritti_calciatori` | 27,07 | ✓ |

## Esito

- Valori controllati: 117. Coincidenti: 116. Arrotondamento di mezzo centesimo (≈): 1. Differenti: 0.
- Dati non disponibili (NULL, non stimati): indebitamento finanziario netto di Genoa, Udinese, Parma; valore netto dei diritti calciatori di Parma.
- Segni: costo personale e ammortamenti salvati in valore assoluto; net_debt = indebitamento della banca dati cambiato di segno (Fiorentina +7,30 diventa -7,30, cassa netta).

## Note

- Sassuolo, Diritti TV: nel foglio 16.205 migliaia di euro (16,205 milioni); inserito 16,20 come da tabella consegnata. Differenza di 0,005 milioni dovuta all'arrotondamento. La pagina mostra comunque «€16,2M».
- Lazio, EBITDA: nel foglio la cella è salvata come orario (08:52:00); il valore atteso è 8,52 milioni e coincide con quello inserito. Da correggere nel foglio.
