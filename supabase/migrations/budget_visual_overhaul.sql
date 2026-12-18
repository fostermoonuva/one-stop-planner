-- Budget Visual Overhaul Migration
-- Run in Supabase SQL Editor if you maintain normalized budget tables alongside `planner_data.data`.
-- (Note: One Stop Planner stores full `categories` and `budgetMetadata` inside `public.planner_data.data`,
--  so all new fields work immediately without blocking on this migration.)

create table if not exists public.budget_categories (
  id text primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  name text not null,
  color text not null default '#76ABAE',
  type text not null default 'expense' check (type in ('expense', 'income')),
  category_type text not null default 'flexible' check (category_type in ('fixed', 'flexible')),
  icon text,
  created_at timestamptz not null default now()
);

alter table public.budget_categories add column if not exists category_type text not null default 'flexible';

create table if not exists public.budget_month_plans (
  user_id uuid not null references auth.users (id) on delete cascade,
  month_key text not null, -- YYYY-MM
  expected_income numeric not null default 0,
  expected_tax numeric not null default 0,
  expected_invest numeric not null default 0,
  include_previous_surplus boolean not null default false,
  updated_at timestamptz not null default now(),
  primary key (user_id, month_key)
);

alter table public.budget_categories enable row level security;
alter table public.budget_month_plans enable row level security;

drop policy if exists "budget_categories_own" on public.budget_categories;
create policy "budget_categories_own"
  on public.budget_categories for all
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop policy if exists "budget_month_plans_own" on public.budget_month_plans;
create policy "budget_month_plans_own"
  on public.budget_month_plans for all
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);
