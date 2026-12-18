-- Phase 1: Health & Energy Loop Migration
-- Run in Supabase SQL Editor if you maintain normalized tables alongside `planner_data.data`.
-- (One Stop Planner persists `sleepLogs`, `weightLogs`, and `hydrationLogs` inside `public.planner_data.data`
--  automatically, so all features work immediately without blocking on this migration.)

create table if not exists public.sleep_logs (
  id text primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  date date not null,
  hours numeric not null check (hours >= 0 and hours <= 24),
  quality integer not null check (quality between 1 and 5),
  bedtime text,
  wake_time text,
  notes text,
  created_at timestamptz not null default now()
);

create table if not exists public.weight_logs (
  id text primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  date date not null,
  weight numeric not null check (weight > 0),
  unit text not null default 'lbs' check (unit in ('lbs', 'kg')),
  notes text,
  created_at timestamptz not null default now()
);

create table if not exists public.hydration_logs (
  user_id uuid not null references auth.users (id) on delete cascade,
  date date not null,
  cups integer not null default 0 check (cups >= 0),
  goal_cups integer not null default 8 check (goal_cups > 0),
  updated_at timestamptz not null default now(),
  primary key (user_id, date)
);

alter table public.sleep_logs enable row level security;
alter table public.weight_logs enable row level security;
alter table public.hydration_logs enable row level security;

drop policy if exists "sleep_logs_own" on public.sleep_logs;
create policy "sleep_logs_own" on public.sleep_logs for all
  using (auth.uid() = user_id) with check (auth.uid() = user_id);

drop policy if exists "weight_logs_own" on public.weight_logs;
create policy "weight_logs_own" on public.weight_logs for all
  using (auth.uid() = user_id) with check (auth.uid() = user_id);

drop policy if exists "hydration_logs_own" on public.hydration_logs;
create policy "hydration_logs_own" on public.hydration_logs for all
  using (auth.uid() = user_id) with check (auth.uid() = user_id);
