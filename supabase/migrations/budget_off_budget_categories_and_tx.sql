-- Off-Budget Categories (Per-Month) & Per-Transaction "Exclude from Monthly Budget"
-- Run in Supabase SQL Editor: https://supabase.com/dashboard/project/_/sql
-- (One Stop Planner also stores full Category and BudgetTransaction objects inside `planner_data.data`.)

do $$
begin
  if to_regclass('public.budget_categories') is not null then
    alter table public.budget_categories
      add column if not exists exclude_from_budget boolean default false;
  end if;
  if to_regclass('public.categories') is not null then
    alter table public.categories
      add column if not exists exclude_from_budget boolean default false;
  end if;
  if to_regclass('public.budget_transactions') is not null then
    alter table public.budget_transactions
      add column if not exists exclude_from_budget boolean default false;
  end if;
  if to_regclass('public.transactions') is not null then
    alter table public.transactions
      add column if not exists exclude_from_budget boolean default false;
  end if;
end $$;
