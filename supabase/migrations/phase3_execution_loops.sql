-- Phase 3: Turn Plans Into Action Migration
-- Run in Supabase SQL Editor if you maintain normalized tables alongside `planner_data.data`.
-- (One Stop Planner persists `dailyReflections`, task `durationMinutes`, and goal `budgetLink`
--  inside `public.planner_data.data` automatically.)

create table if not exists public.daily_reflections (
  id text primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  date date not null,
  mood integer not null check (mood between 1 and 5),
  highlight text not null default '',
  created_at timestamptz not null default now(),
  unique (user_id, date)
);

alter table public.daily_reflections enable row level security;

drop policy if exists "daily_reflections_own" on public.daily_reflections;
create policy "daily_reflections_own" on public.daily_reflections for all
  using (auth.uid() = user_id) with check (auth.uid() = user_id);
