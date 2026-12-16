-- Club Intelligence: aggiunge 9 club di Serie A (stagione 2024-25) dalla banca dati «VA Banca dati bilanci».
-- Fonte: Google Sheet «VA Banca dati bilanci», scheda «Dati», solo righe con stato_verifica = «verificato».
-- Club: Lazio, Genoa, Parma (consolidato); Fiorentina, Torino, Bologna, Udinese, Sassuolo, Hellas Verona (separato).
-- Valori in milioni di euro. NULL = dato non disponibile (non stimato).
-- Segni: costo del personale e ammortamenti in valore assoluto; net_debt = indebitamento finanziario netto della banca dati
-- cambiato di segno (debito positivo, cassa netta negativa).
-- Rieseguibile: insert ... on conflict. Tocca solo questi 9 slug; i 6 club esistenti non vengono modificati.
-- Attenzione: la pagina /club-intelligence legge queste tabelle in diretta, quindi l'esecuzione mette i club in produzione.

insert into clubs (slug, name, full_name, league, country, color_primary, color_secondary, sort_order)
values
  ('lazio', 'Lazio', 'S.S. Lazio S.p.A.', 'Serie A', 'Italia', '#87D8F7', '#FFFFFF', 7),
  ('genoa', 'Genoa', 'Genoa Cricket and Football Club S.p.A.', 'Serie A', 'Italia', '#B5122A', '#2A5CAA', 8),
  ('parma', 'Parma', 'Parma Calcio 1913 S.r.l.', 'Serie A', 'Italia', '#F5C400', '#2B4DA0', 9),
  ('fiorentina', 'Fiorentina', 'ACF Fiorentina S.r.l.', 'Serie A', 'Italia', '#7A3FB0', '#F4F4F4', 10),
  ('torino', 'Torino', 'Torino Football Club S.p.A.', 'Serie A', 'Italia', '#A3213F', '#F4F4F4', 11),
  ('bologna', 'Bologna', 'Bologna F.C. 1909 S.p.A.', 'Serie A', 'Italia', '#C1272D', '#4A6FC4', 12),
  ('udinese', 'Udinese', 'Udinese Calcio S.p.A.', 'Serie A', 'Italia', '#1A1A1A', '#F4F4F4', 13),
  ('sassuolo', 'Sassuolo', 'U.S. Sassuolo Calcio S.r.l.', 'Serie A', 'Italia', '#1FA65A', '#F4F4F4', 14),
  ('hellas-verona', 'Hellas Verona', 'Hellas Verona Football Club S.p.A.', 'Serie A', 'Italia', '#F2C230', '#3F6FCB', 15)
on conflict (slug) do update set
  name = excluded.name,
  full_name = excluded.full_name,
  color_primary = excluded.color_primary,
  color_secondary = excluded.color_secondary,
  sort_order = excluded.sort_order;
-- owner, stadium, capacity, founded restano vuoti: da compilare solo con dati verificati su fonte ufficiale.

insert into club_financials (club_id, season, revenue_total, revenue_broadcast, revenue_commercial, revenue_matchday,
  player_trading_income, wages, amortization, ebitda, ebit, net_result, net_debt, equity, source, source_date, verified, notes, pnl)
select c.id, '2024-25', v.revenue_total, v.revenue_broadcast, v.revenue_commercial, v.revenue_matchday,
  v.player_trading_income, v.wages, v.amortization, v.ebitda, v.ebit, v.net_result, v.net_debt, v.equity,
  v.source, null::date, true, v.notes, v.pnl::jsonb
from (values
  ('lazio', 146.04::numeric, 94.47::numeric, 20.88::numeric, 22.89::numeric, 11.49::numeric, 98.19::numeric, 34.25::numeric, 8.52::numeric, -16.82::numeric, -17.16::numeric, 66.3::numeric, -16.83::numeric, 'Relazione finanziaria annuale S.S. Lazio S.p.A. al 30/06/2025, Parte II bilancio consolidato di gruppo (IFRS) · perimetro: consolidato', 'Perimetro consolidato di gruppo (IFRS); la stessa Relazione finanziaria annuale contiene anche il bilancio separato. I ricavi del conto economico IFRS non includono le plusvalenze, esposte in una riga a parte. EBITDA e indebitamento finanziario netto sono quelli indicati dal club nella relazione sulla gestione (definizione del club; l''EBITDA è prima dei proventi da cessione contratti calciatori). Patrimonio netto negativo.', '{"perimetro": "consolidato", "valore_netto_diritti_calciatori": 109.67}'),
  ('genoa', 128.0::numeric, 43.97::numeric, 13.71::numeric, 8.06::numeric, 20.78::numeric, 63.73::numeric, 45.56::numeric, 28.42::numeric, -26.21::numeric, -32.61::numeric, null::numeric, -8.74::numeric, 'Bilancio consolidato Gruppo Genoa CFC al 30/06/2025 (OIC) · perimetro: consolidato', 'Perimetro consolidato di gruppo (Genoa Cricket and Football Club S.p.A. e controllate). Il valore della produzione include le plusvalenze. EBITDA = MOL del gruppo (definizione del club). Indebitamento finanziario netto non disponibile. Patrimonio netto negativo.', '{"perimetro": "consolidato", "valore_netto_diritti_calciatori": 68.44}'),
  ('parma', 125.57::numeric, 30.7::numeric, 11.78::numeric, 5.69::numeric, 69.45::numeric, 61.16::numeric, 21.9::numeric, 27.8::numeric, 0.14::numeric, -1.38::numeric, null::numeric, 31.13::numeric, 'Bilancio consolidato Gruppo Parma Calcio 1913 al 31/12/2025 (OIC) · perimetro: consolidato', 'Bilancio al 31/12/2025 (esercizio solare), usato come stagione 2024/25 per i club con esercizio solare. Perimetro consolidato di gruppo. I ricavi includono le plusvalenze da cessione diritti calciatori. Diritti audiovisivi su due semestri, entrambi in Serie A. EBITDA = definizione del club (accantonamenti esclusi dal margine). Indebitamento finanziario netto e valore netto dei diritti calciatori non disponibili.', '{"perimetro": "consolidato"}'),
  ('fiorentina', 198.61::numeric, 54.77::numeric, 45.83::numeric, 11.28::numeric, 56.22::numeric, 94.71::numeric, 40.86::numeric, 37.56::numeric, -17.63::numeric, -23.23::numeric, -7.3::numeric, 268.84::numeric, 'Bilancio d''esercizio ACF Fiorentina S.r.l. al 30/06/2025 (OIC) · perimetro: separato', 'Perimetro: bilancio separato. I ricavi includono le plusvalenze. EBITDA = definizione del club (prospetto riclassificato della relazione sulla gestione). Posizione finanziaria netta: il club indica un saldo positivo di circa 7,3 milioni (cassa netta, nessun debito finanziario), valore arrotondato nel testo.', '{"perimetro": "separato", "valore_netto_diritti_calciatori": 141.81}'),
  ('torino', 122.5::numeric, 41.99::numeric, 17.14::numeric, 6.92::numeric, 42.98::numeric, 68.9::numeric, 34.46::numeric, 26.49::numeric, -12.53::numeric, -13.1::numeric, 42.6::numeric, 9.31::numeric, 'Bilancio d''esercizio Torino Football Club S.p.A. al 31/12/2025 (OIC) · perimetro: separato', 'Bilancio al 31/12/2025 (esercizio solare), usato come stagione 2024/25 per i club con esercizio solare. Perimetro: bilancio separato. I ricavi includono le plusvalenze. EBITDA = margine operativo lordo del club: gestione ordinaria −9,8 milioni più gestione calciatori +36,3 milioni.', '{"perimetro": "separato", "valore_netto_diritti_calciatori": 58.57}'),
  ('bologna', 224.16::numeric, 90.64::numeric, 28.0::numeric, 16.76::numeric, 77.42::numeric, 84.12::numeric, 40.67::numeric, 63.51::numeric, 22.57::numeric, 13.95::numeric, 18.81::numeric, 34.45::numeric, 'Bilancio d''esercizio Bologna F.C. 1909 S.p.A. al 30/06/2025 (OIC) · perimetro: separato', 'Perimetro: bilancio separato; il club dichiara di non redigere più il consolidato. I ricavi includono le plusvalenze. EBITDA = definizione del club, comprensivo della gestione calciatori. Posizione finanziaria netta indicata dal club nella relazione sulla gestione.', '{"perimetro": "separato", "valore_netto_diritti_calciatori": 98.58}'),
  ('udinese', 141.7::numeric, 36.96::numeric, 10.64::numeric, 9.4::numeric, 72.32::numeric, 42.14::numeric, 36.5::numeric, 62.83::numeric, 11.0::numeric, 2.92::numeric, null::numeric, 115.05::numeric, 'Bilancio d''esercizio Udinese Calcio S.p.A. al 30/06/2025 (OIC) · perimetro: separato', 'Perimetro: bilancio separato. EBITDA = margine operativo lordo del club: include le plusvalenze da gestione calciatori; a valori omogenei il club indica −46,0 milioni. Indebitamento finanziario netto non esposto come voce: non disponibile.', '{"perimetro": "separato", "valore_netto_diritti_calciatori": 43.03}'),
  ('sassuolo', 70.7::numeric, 16.2::numeric, 26.79::numeric, 2.23::numeric, 2.38::numeric, 59.09::numeric, 25.85::numeric, -21.44::numeric, -47.92::numeric, -38.77::numeric, 56.66::numeric, 25.76::numeric, 'Bilancio d''esercizio U.S. Sassuolo Calcio S.r.l. al 31/12/2025 (OIC) · perimetro: separato', 'Bilancio al 31/12/2025 (esercizio solare), usato come stagione 2024/25 per i club con esercizio solare. Perimetro: bilancio separato. L''esercizio copre 6 mesi in Serie B e 6 in Serie A: i diritti televisivi riflettono mezzo esercizio in B. I ricavi includono le plusvalenze. Indebitamento finanziario netto = definizione del club, include il debito verso la controllante Mapei per cash pooling.', '{"perimetro": "separato", "valore_netto_diritti_calciatori": 56.94}'),
  ('hellas-verona', 101.59::numeric, 33.45::numeric, 15.02::numeric, 5.51::numeric, 31.55::numeric, 43.34::numeric, 18.19::numeric, 20.7::numeric, -0.81::numeric, -4.72::numeric, 89.27::numeric, -6.95::numeric, 'Bilancio d''esercizio Hellas Verona Football Club S.p.A. al 30/06/2025 (OIC) · perimetro: separato', 'Perimetro: bilancio separato (consolidato non redatto: partecipazioni irrilevanti). I ricavi includono le plusvalenze da cessione diritti calciatori. EBITDA e posizione finanziaria netta sono quelli indicati dal club nella relazione sulla gestione.', '{"perimetro": "separato", "valore_netto_diritti_calciatori": 27.07}')
) as v(slug, revenue_total, revenue_broadcast, revenue_commercial, revenue_matchday, player_trading_income,
  wages, amortization, ebitda, ebit, net_result, net_debt, equity, source, notes, pnl)
join clubs c on c.slug = v.slug
on conflict (club_id, season) do update set
  revenue_total = excluded.revenue_total,
  revenue_broadcast = excluded.revenue_broadcast,
  revenue_commercial = excluded.revenue_commercial,
  revenue_matchday = excluded.revenue_matchday,
  player_trading_income = excluded.player_trading_income,
  wages = excluded.wages,
  amortization = excluded.amortization,
  ebitda = excluded.ebitda,
  ebit = excluded.ebit,
  net_result = excluded.net_result,
  net_debt = excluded.net_debt,
  equity = excluded.equity,
  source = excluded.source,
  source_date = excluded.source_date,
  verified = excluded.verified,
  notes = excluded.notes,
  pnl = excluded.pnl,
  updated_at = now();

-- Controllo finale: devono esserci 9 club e 9 bilanci 2024-25 verificati tra questi slug.
do $$
begin
  if (select count(*) from clubs where slug in ('lazio', 'genoa', 'parma', 'fiorentina', 'torino', 'bologna', 'udinese', 'sassuolo', 'hellas-verona')) <> 9 then
    raise exception 'club_intelligence: attesi 9 club';
  end if;
  if (select count(*) from club_financials f join clubs c on c.id = f.club_id
      where c.slug in ('lazio', 'genoa', 'parma', 'fiorentina', 'torino', 'bologna', 'udinese', 'sassuolo', 'hellas-verona') and f.season = '2024-25' and f.verified) <> 9 then
    raise exception 'club_intelligence: attesi 9 bilanci 2024-25 verificati';
  end if;
end $$;
