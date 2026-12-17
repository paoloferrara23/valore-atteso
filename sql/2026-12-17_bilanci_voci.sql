-- Banca dati bilanci in Supabase: copia del foglio Google «VA Banca dati bilanci» (schede Dati e Fonti).
-- Il foglio resta l'unica fonte di verità: si modifica lì, e scripts/sync-bilanci.js lo copia qui
-- (workflow .github/workflows/sync-bilanci.yml). Non modificare queste tabelle a mano: verrebbero sovrascritte.
-- Tabelle CHIUSE al pubblico: RLS attiva e nessuna policy, quindi la chiave pubblica non legge nulla;
-- le legge solo il server con la chiave di servizio (futuri strumenti MCP a pagamento).
-- Rieseguibile (create ... if not exists). MIGRAZIONE NON ANCORA APPLICATA.

create table if not exists bilanci_documenti (
  id_documento text primary key,
  club text not null,
  esercizio text not null,
  data_chiusura date,
  tipo_documento text,
  perimetro text,
  principi_contabili text,
  societa_emittente text,
  fonte text,
  url text,
  nome_file_drive text,
  link_drive text,
  stato_approvazione text,
  note text,
  synced_at timestamptz not null default now()
);

create table if not exists bilanci_voci (
  id_riga text primary key,
  club text not null,
  esercizio text not null,
  data_chiusura date,
  voce text,
  codice_voce text not null,
  valore numeric,
  unita text,
  valuta text,
  valore_euro numeric,
  perimetro text,
  principi_contabili text,
  documento_origine text,
  id_documento text,
  url text,
  pagina_documento text,
  data_prima_lettura timestamptz,
  lettore_1 text,
  valore_seconda_lettura numeric,
  data_seconda_lettura timestamptz,
  lettore_2 text,
  stato_verifica text not null check (stato_verifica in ('verificato', 'da verificare', 'non disponibile', 'superato', 'calcolato VA')),
  stato_dettaglio text,
  motivo_non_disponibile text,
  note_principi_contabili text,
  note text,
  definizione text,
  synced_at timestamptz not null default now()
);

create index if not exists bilanci_voci_club_esercizio_idx on bilanci_voci (club, esercizio);
create index if not exists bilanci_voci_codice_idx on bilanci_voci (codice_voce);

alter table bilanci_documenti enable row level security;
alter table bilanci_voci enable row level security;
revoke all on bilanci_documenti from anon, authenticated;
revoke all on bilanci_voci from anon, authenticated;
