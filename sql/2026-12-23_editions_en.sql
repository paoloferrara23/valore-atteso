-- Versione inglese delle edizioni: una colonna jsonb `en` con titolo, sottotitolo, apertura, tag, sezioni e SEO tradotti.
-- La scrive scripts/translate-editions.js (workflow edition-pages) con la chiave di servizio; il testo italiano non si tocca.
-- Non va aggiunta al grant della chiave pubblica: le pagine /en/edition-N sono statiche, le legge solo il generatore.
-- Rieseguibile: non fa nulla se la colonna esiste già.
alter table public.editions add column if not exists en jsonb;
comment on column public.editions.en is 'Traduzione inglese dell''edizione: {title, subtitle, opener, tags, sections, seo_title, seo_description, source_hash, model, translated_at}. Scritta da scripts/translate-editions.js.';
