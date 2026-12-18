-- Calendar Events Overhaul Migration
-- Run in Supabase SQL Editor if you use a normalized `public.events` table alongside `planner_data.data`.
-- (Note: One Stop Planner stores full event objects inside `public.planner_data.data`,
--  so all new fields work immediately without blocking on this migration.)

create table if not exists public.events (
  id text primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  title text not null,
  start_date date not null,
  end_date date,
  start_time text,
  end_time text,
  all_day boolean not null default false,
  repeat_rule jsonb,
  repeat_days integer[] not null default '{}',
  group_id text,
  location text,
  notes text,
  alert_option text,
  notification_times jsonb,
  alert_timestamp timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- If `public.events` already existed from an earlier schema, add missing columns & relax group_id nullability
alter table public.events add column if not exists end_date date;
alter table public.events add column if not exists all_day boolean not null default false;
alter table public.events add column if not exists repeat_rule jsonb;
alter table public.events add column if not exists location text;
alter table public.events add column if not exists notes text;
alter table public.events add column if not exists alert_option text;
alter table public.events add column if not exists notification_times jsonb;
alter table public.events add column if not exists alert_timestamp timestamptz;

do $$
begin
  if exists (
    select 1
    from information_schema.columns
    where table_schema = 'public'
      and table_name = 'events'
      and column_name = 'group_id'
      and is_nullable = 'NO'
  ) then
    alter table public.events alter column group_id drop not null;
  end if;
end $$;

alter table public.events enable row level security;

drop policy if exists "events_select_own" on public.events;
drop policy if exists "events_insert_own" on public.events;
drop policy if exists "events_update_own" on public.events;
drop policy if exists "events_delete_own" on public.events;

create policy "events_select_own"
  on public.events for select
  using (auth.uid() = user_id);

create policy "events_insert_own"
  on public.events for insert
  with check (auth.uid() = user_id);

create policy "events_update_own"
  on public.events for update
  using (auth.uid() = user_id);

create policy "events_delete_own"
  on public.events for delete
  using (auth.uid() = user_id);
