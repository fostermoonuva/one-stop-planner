-- Flexible Weekly Goals & Nutrition Net-Calorie Preference Migration
-- Run in Supabase SQL Editor if you maintain a normalized `public.goals` table alongside `planner_data.data`.
-- (Note: One Stop Planner persists full `calGoals` and `nutritionGoals` inside `public.planner_data.data`,
--  so all new fields work immediately without blocking on this migration.)

create table if not exists public.goals (
  id text primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  title text not null,
  goal_type text not null default 'habit' check (goal_type in ('habit', 'target')),
  frequency_type text not null default 'specific_days' check (frequency_type in ('specific_days', 'weekly_target')),
  weekly_target_days integer check (weekly_target_days between 1 and 7),
  days integer[] not null default '{}',
  amount numeric not null default 1,
  unit text not null default 'times',
  group_id text,
  target_mode text,
  current_value numeric,
  target_value numeric,
  target_unit text,
  milestones jsonb,
  target_date date,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.goals add column if not exists frequency_type text not null default 'specific_days';
alter table public.goals add column if not exists weekly_target_days integer;

alter table public.goals enable row level security;

drop policy if exists "goals_select_own" on public.goals;
drop policy if exists "goals_insert_own" on public.goals;
drop policy if exists "goals_update_own" on public.goals;
drop policy if exists "goals_delete_own" on public.goals;

create policy "goals_select_own"
  on public.goals for select
  using (auth.uid() = user_id);

create policy "goals_insert_own"
  on public.goals for insert
  with check (auth.uid() = user_id);

create policy "goals_update_own"
  on public.goals for update
  using (auth.uid() = user_id);

create policy "goals_delete_own"
  on public.goals for delete
  using (auth.uid() = user_id);
