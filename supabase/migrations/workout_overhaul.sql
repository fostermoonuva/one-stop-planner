-- Workout Module Overhaul Migration
-- Run this in Supabase: SQL Editor -> New query -> Run

-- Note: Existing workouts and planner items also continue to auto-sync in public.planner_data (jsonb),
-- preserving 100% backward compatibility with existing logged sessions.

-- ─── 1. Hybrid Custom Exercise & Stretch Library ─────────────────────────────

create table if not exists public.exercise_library (
  id text not null,
  user_id uuid not null references auth.users (id) on delete cascade,
  kind text not null check (kind in ('lift', 'stretch')),
  name text not null,
  muscle_or_area text not null,
  default_equipment text,
  default_laterality text check (default_laterality in ('both', 'single')),
  default_hold_seconds integer,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (user_id, id)
);

alter table public.exercise_library enable row level security;

drop policy if exists "exercise_library_select_own" on public.exercise_library;
drop policy if exists "exercise_library_insert_own" on public.exercise_library;
drop policy if exists "exercise_library_update_own" on public.exercise_library;
drop policy if exists "exercise_library_delete_own" on public.exercise_library;

create policy "exercise_library_select_own"
  on public.exercise_library for select
  using (auth.uid() = user_id);

create policy "exercise_library_insert_own"
  on public.exercise_library for insert
  with check (auth.uid() = user_id);

create policy "exercise_library_update_own"
  on public.exercise_library for update
  using (auth.uid() = user_id);

create policy "exercise_library_delete_own"
  on public.exercise_library for delete
  using (auth.uid() = user_id);

create index if not exists idx_exercise_library_user_kind
  on public.exercise_library (user_id, kind);

-- ─── 2. Multi-Modality Workout Sessions (Optional Normalized Mirror) ──────────

create table if not exists public.workout_sessions (
  id text not null,
  user_id uuid not null references auth.users (id) on delete cascade,
  workout_type text not null default 'lift' check (workout_type in ('lift', 'cardio', 'stretch', 'sport')),
  name text not null,
  workout_date text not null, -- YYYY-MM-DD
  start_time text not null,   -- HH:MM
  end_time text not null,     -- HH:MM
  exercises jsonb not null default '[]'::jsonb,
  cardio_data jsonb,
  stretches jsonb not null default '[]'::jsonb,
  sport_data jsonb,
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (user_id, id)
);

alter table public.workout_sessions enable row level security;

drop policy if exists "workout_sessions_select_own" on public.workout_sessions;
drop policy if exists "workout_sessions_insert_own" on public.workout_sessions;
drop policy if exists "workout_sessions_update_own" on public.workout_sessions;
drop policy if exists "workout_sessions_delete_own" on public.workout_sessions;

create policy "workout_sessions_select_own"
  on public.workout_sessions for select
  using (auth.uid() = user_id);

create policy "workout_sessions_insert_own"
  on public.workout_sessions for insert
  with check (auth.uid() = user_id);

create policy "workout_sessions_update_own"
  on public.workout_sessions for update
  using (auth.uid() = user_id);

create policy "workout_sessions_delete_own"
  on public.workout_sessions for delete
  using (auth.uid() = user_id);

create index if not exists idx_workout_sessions_user_date
  on public.workout_sessions (user_id, workout_date desc);
