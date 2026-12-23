-- Budget Deficit Rollover & Credit Card Payment Due Date Migration
-- Run in Supabase SQL Editor: https://supabase.com/dashboard/project/_/sql
-- (One Stop Planner also persists these fields inside `planner_data.data`.)

do $$
begin
  if to_regclass('public.accounts') is not null then
    alter table public.accounts
      add column if not exists payment_due_day integer check (payment_due_day between 1 and 31);
  end if;
end $$;
