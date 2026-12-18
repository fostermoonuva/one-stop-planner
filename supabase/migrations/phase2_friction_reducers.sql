-- Phase 2: Cut Daily Logging Friction Migration
-- Run in Supabase SQL Editor if you maintain normalized tables alongside `planner_data.data`.
-- (One Stop Planner persists `recurringTransactions` and `externalCalendarFeeds` inside
--  `public.planner_data.data` automatically, so all features work immediately.)

create table if not exists public.recurring_transactions (
  id text primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  title text not null,
  type text not null check (type in ('income', 'expense')),
  amount numeric not null check (amount >= 0),
  account_id text not null,
  category_id text,
  day_of_month integer not null check (day_of_month between 1 and 31),
  frequency text not null default 'monthly' check (frequency in ('monthly', 'biweekly', 'weekly')),
  active boolean not null default true,
  last_confirmed_month text,
  created_at timestamptz not null default now()
);

create table if not exists public.external_calendar_feeds (
  id text primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  label text not null,
  url text,
  color text not null default '#4D6D82',
  last_synced_at timestamptz,
  created_at timestamptz not null default now()
);

alter table public.recurring_transactions enable row level security;
alter table public.external_calendar_feeds enable row level security;

drop policy if exists "recurring_transactions_own" on public.recurring_transactions;
create policy "recurring_transactions_own" on public.recurring_transactions for all
  using (auth.uid() = user_id) with check (auth.uid() = user_id);

drop policy if exists "external_calendar_feeds_own" on public.external_calendar_feeds;
create policy "external_calendar_feeds_own" on public.external_calendar_feeds for all
  using (auth.uid() = user_id) with check (auth.uid() = user_id);
