-- Nutrition Module Overhaul Migration
-- Run this in Supabase: SQL Editor -> New query -> Run

-- Note: Existing meals, foods, saved meals, and macro goals also continue to auto-sync in
-- public.planner_data (jsonb), preserving 100% backward compatibility with existing calMeals.

-- ─── 1. Personal User Foods Library ───────────────────────────────────────────

create table if not exists public.user_foods (
  id text not null,
  user_id uuid not null references auth.users (id) on delete cascade,
  name text not null,
  category text not null default 'Snacks & Drinks',
  serving_unit text not null default '1 serving',
  calories integer not null default 0,
  protein integer not null default 0,
  carbs integer not null default 0,
  fat integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (user_id, id)
);

alter table public.user_foods enable row level security;

drop policy if exists "user_foods_select_own" on public.user_foods;
drop policy if exists "user_foods_insert_own" on public.user_foods;
drop policy if exists "user_foods_update_own" on public.user_foods;
drop policy if exists "user_foods_delete_own" on public.user_foods;

create policy "user_foods_select_own"
  on public.user_foods for select
  using (auth.uid() = user_id);

create policy "user_foods_insert_own"
  on public.user_foods for insert
  with check (auth.uid() = user_id);

create policy "user_foods_update_own"
  on public.user_foods for update
  using (auth.uid() = user_id);

create policy "user_foods_delete_own"
  on public.user_foods for delete
  using (auth.uid() = user_id);

create index if not exists idx_user_foods_user_name
  on public.user_foods (user_id, name);

-- ─── 2. Saved Meals (Multi-Item Combos) ───────────────────────────────────────

create table if not exists public.saved_meals (
  id text not null,
  user_id uuid not null references auth.users (id) on delete cascade,
  name text not null,
  items jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (user_id, id)
);

alter table public.saved_meals enable row level security;

drop policy if exists "saved_meals_select_own" on public.saved_meals;
drop policy if exists "saved_meals_insert_own" on public.saved_meals;
drop policy if exists "saved_meals_update_own" on public.saved_meals;
drop policy if exists "saved_meals_delete_own" on public.saved_meals;

create policy "saved_meals_select_own"
  on public.saved_meals for select
  using (auth.uid() = user_id);

create policy "saved_meals_insert_own"
  on public.saved_meals for insert
  with check (auth.uid() = user_id);

create policy "saved_meals_update_own"
  on public.saved_meals for update
  using (auth.uid() = user_id);

create policy "saved_meals_delete_own"
  on public.saved_meals for delete
  using (auth.uid() = user_id);

create index if not exists idx_saved_meals_user_id
  on public.saved_meals (user_id);

-- ─── 3. User Daily Nutrition & Macro Goals ────────────────────────────────────

create table if not exists public.nutrition_goals (
  user_id uuid primary key references auth.users (id) on delete cascade,
  calories integer not null default 2000,
  protein integer not null default 150,
  carbs integer not null default 250,
  fat integer not null default 70,
  mode text not null default 'maintain' check (mode in ('cut', 'maintain', 'lean_bulk', 'custom')),
  updated_at timestamptz not null default now()
);

alter table public.nutrition_goals enable row level security;

drop policy if exists "nutrition_goals_select_own" on public.nutrition_goals;
drop policy if exists "nutrition_goals_insert_own" on public.nutrition_goals;
drop policy if exists "nutrition_goals_update_own" on public.nutrition_goals;

create policy "nutrition_goals_select_own"
  on public.nutrition_goals for select
  using (auth.uid() = user_id);

create policy "nutrition_goals_insert_own"
  on public.nutrition_goals for insert
  with check (auth.uid() = user_id);

create policy "nutrition_goals_update_own"
  on public.nutrition_goals for update
  using (auth.uid() = user_id);
