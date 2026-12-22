-- ReviewAudit report storage for Supabase (Postgres).
-- Run this once in the Supabase SQL editor (Singapore region recommended).
--
-- Security: Row Level Security is enabled with NO public policies, and the
-- anon/authenticated roles have no table privileges. Only the server-side
-- SUPABASE_SERVICE_ROLE_KEY can read or write reports.

create table if not exists public.reports (
  id text primary key,
  created_at timestamptz not null,
  business_name text not null,
  category text,
  score integer not null,
  grade text not null,
  engine text not null check (engine in ('ai', 'demo')),
  total integer not null,
  avg_rating numeric,
  report jsonb not null
);

create index if not exists reports_created_at_idx on public.reports (created_at desc);

alter table public.reports enable row level security;

revoke all on table public.reports from anon, authenticated;
grant select, insert, update, delete on table public.reports to service_role;
