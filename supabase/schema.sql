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

-- ---------------------------------------------------------------------------
-- Shared rate-limit buckets (used when Upstash Redis is not configured).
-- ---------------------------------------------------------------------------
create table if not exists public.rate_limits (
  key text primary key,
  count integer not null check (count >= 0),
  reset_at timestamptz not null
);

create index if not exists rate_limits_reset_at_idx on public.rate_limits (reset_at);

alter table public.rate_limits enable row level security;

revoke all on table public.rate_limits from anon, authenticated;
grant select, insert, update, delete on table public.rate_limits to service_role;

create or replace function public.check_rate_limit(p_key text, p_limit integer, p_window_sec integer)
returns table (allowed boolean, remaining integer, retry_after integer)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_now timestamptz := now();
  v_limit integer := greatest(1, coalesce(p_limit, 1));
  v_window integer := greatest(1, coalesce(p_window_sec, 1));
  v_count integer;
  v_reset timestamptz;
begin
  insert into public.rate_limits as rl (key, count, reset_at)
  values (p_key, 1, v_now + make_interval(secs => v_window))
  on conflict (key) do update
    set count = case when rl.reset_at <= v_now then 1 else rl.count + 1 end,
        reset_at = case when rl.reset_at <= v_now then v_now + make_interval(secs => v_window) else rl.reset_at end
  returning rl.count, rl.reset_at into v_count, v_reset;

  if random() < 0.02 then
    delete from public.rate_limits where reset_at < v_now - interval '1 day';
  end if;

  return query
  select
    v_count <= v_limit,
    greatest(0, v_limit - v_count),
    case when v_count <= v_limit then 0 else greatest(1, ceil(extract(epoch from (v_reset - v_now)))::integer) end;
end;
$$;

revoke all on function public.check_rate_limit(text, integer, integer) from public, anon, authenticated;
grant execute on function public.check_rate_limit(text, integer, integer) to service_role;
