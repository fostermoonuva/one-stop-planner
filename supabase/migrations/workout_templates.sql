-- Workout Templates, Calorie Overrides & Body Weight Preference Migration
-- Run this in Supabase: SQL Editor -> New query -> Run

-- Note: Workout templates, body_weight_lbs, and workout calories also auto-sync in public.planner_data (jsonb),
-- preserving full cross-device persistence even before running normalized table migrations.

-- ─── 1. Workout Templates Table ───────────────────────────────────────────────

create table if not exists public.workout_templates (
  id text not null,
  user_id uuid not null references auth.users (id) on delete cascade,
  name text not null,
  workout_type text not null default 'lift' check (workout_type in ('lift', 'cardio', 'stretch', 'sport')),
  exercises jsonb not null default '[]'::jsonb,
  cardio_data jsonb,
  stretches jsonb not null default '[]'::jsonb,
  sport_data jsonb,
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (user_id, id)
);

alter table public.workout_templates enable row level security;

drop policy if exists "workout_templates_select_own" on public.workout_templates;
drop policy if exists "workout_templates_insert_own" on public.workout_templates;
drop policy if exists "workout_templates_update_own" on public.workout_templates;
drop policy if exists "workout_templates_delete_own" on public.workout_templates;

create policy "workout_templates_select_own"
  on public.workout_templates for select
  using (auth.uid() = user_id);

create policy "workout_templates_insert_own"
  on public.workout_templates for insert
  with check (auth.uid() = user_id);

create policy "workout_templates_update_own"
  on public.workout_templates for update
  using (auth.uid() = user_id);

create policy "workout_templates_delete_own"
  on public.workout_templates for delete
  using (auth.uid() = user_id);

create index if not exists idx_workout_templates_user_type
  on public.workout_templates (user_id, workout_type);

-- ─── 2. Optional Calorie Burned Columns on workout_sessions ───────────────────

do $$
begin
  if exists (
    select 1 from information_schema.tables
    where table_schema = 'public' and table_name = 'workout_sessions'
  ) then
    alter table public.workout_sessions
      add column if not exists calories_burned integer,
      add column if not exists calories_manual boolean not null default false;
  end if;
end $$;

-- ─── 3. Optional Body Weight Column on user_notification_settings ─────────────

do $$
begin
  if exists (
    select 1 from information_schema.tables
    where table_schema = 'public' and table_name = 'user_notification_settings'
  ) then
    alter table public.user_notification_settings
      add column if not exists body_weight_lbs numeric;
  end if;
end $$;
