-- Club Intelligence: i 6 club della Serie A 2026/27 che mancano in pagina (Cagliari, Como, Frosinone, Lecce, Monza, Venezia).
-- Compaiono con dati economici n/d: una riga club_financials con verified = false, tutti i numeri NULL e solo la nota.
-- La pagina non legge i numeri di una riga non verificata. Il passaggio a verified = true spetta a Paolo, con un bilancio ufficiale controllato.
-- Rieseguibile: insert ... on conflict. Non sovrascrive righe già compilate. Nessun numero da giornali, Wikipedia o Transfermarkt.
-- Include anche la nota sull'Atalanta (fonte in banca dati: progetto di bilancio consolidato). Non tocca subscribers, editions, newsletter.
-- Attenzione: la pagina legge queste tabelle in diretta, quindi l'esecuzione mette i club in produzione.

insert into clubs (slug, name, league, country, color_primary, color_secondary, sort_order)
values
  ('cagliari', 'Cagliari', 'Serie A', 'Italia', '#A6192E', '#3F6FCB', 16),
  ('como', 'Como', 'Serie A', 'Italia', '#1B6FB7', '#F4F4F4', 17),
  ('frosinone', 'Frosinone', 'Serie A', 'Italia', '#F2C230', '#3F6FCB', 18),
  ('lecce', 'Lecce', 'Serie A', 'Italia', '#F2C230', '#C1272D', 19),
  ('monza', 'Monza', 'Serie A', 'Italia', '#C1272D', '#F4F4F4', 20),
  ('venezia', 'Venezia', 'Serie A', 'Italia', '#1A1A1A', '#E8821E', 21)
on conflict (slug) do update set
  name = excluded.name,
  color_primary = excluded.color_primary,
  color_secondary = excluded.color_secondary,
  sort_order = excluded.sort_order;

insert into club_financials (club_id, season, source, source_date, verified, notes)
select c.id, '2024-25', v.source, null::date, false, v.notes
from (values
  ('cagliari', 'Banca dati VA: nessun bilancio 2024/25 registrato', 'bilancio non ancora in banca dati'),
  ('como', 'Banca dati VA: solo pro-forma di gruppo al 30/06/2025 (non confrontabile, stato «da verificare»): nessun numero pubblicato', 'bilancio civilistico non disponibile; esiste solo un pro-forma di gruppo, non confrontabile'),
  ('frosinone', 'Banca dati VA: nessun bilancio 2024/25 registrato', 'bilancio non ancora in banca dati'),
  ('lecce', 'Banca dati VA: nessun bilancio 2024/25 registrato', 'bilancio non ancora in banca dati'),
  ('monza', 'Banca dati VA: nessun bilancio 2024/25 registrato', 'bilancio non ancora in banca dati'),
  ('venezia', 'Banca dati VA: nessun bilancio 2024/25 registrato', 'bilancio non ancora in banca dati')
) as v(slug, source, notes)
join clubs c on c.slug = v.slug
on conflict (club_id, season) do nothing;

-- Atalanta: i valori pubblicati restano invariati; si aggiunge solo la nota sulla fonte.
update club_financials f
set notes = coalesce(f.notes, '') || ' | fonte in banca dati: progetto di bilancio consolidato, stato «da verificare»'
from clubs c
where c.slug = 'atalanta' and f.club_id = c.id and f.season = '2024-25'
  and coalesce(f.notes, '') not like '%progetto di bilancio%';

do $$
begin
  if (select count(*) from clubs where slug in ('cagliari', 'como', 'frosinone', 'lecce', 'monza', 'venezia')) <> 6 then
    raise exception 'club_intelligence: attesi 6 club';
  end if;
  if (select count(*) from club_financials f join clubs c on c.id = f.club_id where c.slug in ('cagliari', 'como', 'frosinone', 'lecce', 'monza', 'venezia') and f.season = '2024-25') <> 6 then
    raise exception 'club_intelligence: attese 6 righe senza dati';
  end if;
end $$;
