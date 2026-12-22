-- Phase 1: Interconnected Health, Adaptive Deficit, Alcohol Tracking & Food Budget
-- Run in Supabase SQL Editor: https://supabase.com/dashboard/project/_/sql
-- Note: One Stop Planner also persists bodyProfile & alcoholLogs inside `planner_data.data`
-- with offline queue support, so the app works immediately even before running this migration.

create table if not exists public.body_profiles (
  user_id uuid primary key references auth.users (id) on delete cascade,
  height_cm numeric not null default 178,
  age integer not null default 26,
  sex text not null default 'male' check (sex in ('male', 'female')),
  activity_level text not null default 'moderate' check (activity_level in ('sedentary', 'light', 'moderate', 'active', 'very_active')),
  goal_mode text not null default 'cut' check (goal_mode in ('cut', 'maintain', 'lean_bulk')),
  goal_weight_lbs numeric not null default 170,
  weekly_pace_lbs numeric not null default -0.75,
  adaptive_enabled boolean not null default true,
  updated_at timestamptz not null default now()
);

alter table public.body_profiles enable row level security;

drop policy if exists "body_profiles_select_own" on public.body_profiles;
drop policy if exists "body_profiles_upsert_own" on public.body_profiles;
drop policy if exists "body_profiles_update_own" on public.body_profiles;

create policy "body_profiles_select_own"
  on public.body_profiles for select
  using (auth.uid() = user_id);

create policy "body_profiles_upsert_own"
  on public.body_profiles for insert
  with check (auth.uid() = user_id);

create policy "body_profiles_update_own"
  on public.body_profiles for update
  using (auth.uid() = user_id);

create table if not exists public.alcohol_logs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  date date not null,
  drinks numeric not null default 1,
  estimated_calories integer not null default 120,
  drink_type text,
  notes text,
  created_at timestamptz not null default now()
);

alter table public.alcohol_logs enable row level security;

drop policy if exists "alcohol_logs_select_own" on public.alcohol_logs;
drop policy if exists "alcohol_logs_insert_own" on public.alcohol_logs;
drop policy if exists "alcohol_logs_update_own" on public.alcohol_logs;
drop policy if exists "alcohol_logs_delete_own" on public.alcohol_logs;

create policy "alcohol_logs_select_own"
  on public.alcohol_logs for select
  using (auth.uid() = user_id);

create policy "alcohol_logs_insert_own"
  on public.alcohol_logs for insert
  with check (auth.uid() = user_id);

create policy "alcohol_logs_update_own"
  on public.alcohol_logs for update
  using (auth.uid() = user_id);

create policy "alcohol_logs_delete_own"
  on public.alcohol_logs for delete
  using (auth.uid() = user_id);

create index if not exists idx_alcohol_logs_user_date
  on public.alcohol_logs (user_id, date desc);
