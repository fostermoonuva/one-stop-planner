-- Budget Recurring Transaction Day Scheduling Migration
-- Run in Supabase SQL Editor: https://supabase.com/dashboard/project/_/sql
-- (One Stop Planner also stores full RecurringTransaction objects inside `planner_data.data`.)

do $$
begin
  if to_regclass('public.recurring_transactions') is not null then
    alter table public.recurring_transactions
      add column if not exists day_of_week integer check (day_of_week between 0 and 6);
    alter table public.recurring_transactions
      add column if not exists start_date date;
  end if;
end $$;
