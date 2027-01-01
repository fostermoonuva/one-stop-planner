-- Exclude from Monthly Budget (Off-Budget / Sinking Fund Expenses)
-- Run in Supabase SQL Editor: https://supabase.com/dashboard/project/_/sql
-- (One Stop Planner also stores full BudgetTransaction objects inside `planner_data.data`.)

do $$
begin
  if to_regclass('public.budget_transactions') is not null then
    alter table public.budget_transactions
      add column if not exists exclude_from_budget boolean default false;
  end if;
  if to_regclass('public.transactions') is not null then
    alter table public.transactions
      add column if not exists exclude_from_budget boolean default false;
  end if;
end $$;
