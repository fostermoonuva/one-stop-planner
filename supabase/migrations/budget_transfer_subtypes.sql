-- Budget Transfer Subtypes Migration
-- Run in Supabase SQL Editor: https://supabase.com/dashboard/project/_/sql
-- (One Stop Planner also stores full BudgetTransaction objects inside `planner_data.data`.)

do $$
begin
  if to_regclass('public.budget_transactions') is not null then
    alter table public.budget_transactions
      add column if not exists transfer_subtype text
      check (transfer_subtype in ('standard', 'tax_withholding', 'investment_tba', 'investment_other'));
  end if;
  if to_regclass('public.transactions') is not null then
    alter table public.transactions
      add column if not exists transfer_subtype text
      check (transfer_subtype in ('standard', 'tax_withholding', 'investment_tba', 'investment_other'));
  end if;
end $$;
