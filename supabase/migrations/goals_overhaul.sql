-- Goals & Habits Module Overhaul Migration
-- Run this in Supabase: SQL Editor -> New query -> Run

-- Note: Existing goals and goalLogs also continue to auto-sync in public.planner_data (jsonb),
-- preserving 100% backward compatibility with existing repeating habit goals.

-- ─── 1. Goals Table (Optional Normalized Mirror with Target/Milestone Support) ─

create table if not exists public.goals (
  id text not null,
  user_id uuid not null references auth.users (id) on delete cascade,
  title text not null,
  goal_type text not null default 'habit' check (goal_type in ('habit', 'target')),
  days integer[] not null default '{}',
  amount integer not null default 1,
  unit text not null default 'times',
  group_id text not null default '',
  target_mode text check (target_mode in ('numeric', 'milestones')),
  current_value numeric,
  target_value numeric,
  target_unit text,
  milestones jsonb not null default '[]'::jsonb,
  target_date text, -- YYYY-MM-DD
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (user_id, id)
);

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

create index if not exists idx_goals_user_type
  on public.goals (user_id, goal_type);

-- ─── 2. Goal Logs Table ───────────────────────────────────────────────────────

create table if not exists public.goal_logs (
  id text not null,
  user_id uuid not null references auth.users (id) on delete cascade,
  goal_id text not null,
  log_date text not null, -- YYYY-MM-DD
  created_at timestamptz not null default now(),
  primary key (user_id, id)
);

alter table public.goal_logs enable row level security;

drop policy if exists "goal_logs_select_own" on public.goal_logs;
drop policy if exists "goal_logs_insert_own" on public.goal_logs;
drop policy if exists "goal_logs_delete_own" on public.goal_logs;

create policy "goal_logs_select_own"
  on public.goal_logs for select
  using (auth.uid() = user_id);

create policy "goal_logs_insert_own"
  on public.goal_logs for insert
  with check (auth.uid() = user_id);

create policy "goal_logs_delete_own"
  on public.goal_logs for delete
  using (auth.uid() = user_id);

create index if not exists idx_goal_logs_user_date
  on public.goal_logs (user_id, log_date);
