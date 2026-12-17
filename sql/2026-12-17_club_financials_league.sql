-- Campionato in cui il club giocava in quella stagione (già applicata su Supabase il 17/12/2026).
alter table club_financials add column if not exists league text;
update club_financials set league = case when club_id in (select id from clubs where slug in ('sassuolo','frosinone')) then 'Serie B' else 'Serie A' end where season = '2024-25' and league is null;
update club_financials set league = 'Serie A' where season = '2025-26' and league is null;
