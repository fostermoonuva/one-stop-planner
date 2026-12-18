-- Allow Uncategorized Budget Transactions
-- Run this in Supabase: SQL Editor -> New query -> Run

-- Safely drop any NOT NULL constraint on category_id in public.budget_transactions
-- (Note: planner_data jsonb also persists transactions without requiring a category)

do $$
begin
  if exists (
    select 1
    from information_schema.columns
    where table_schema = 'public'
      and table_name = 'budget_transactions'
      and column_name = 'category_id'
      and is_nullable = 'NO'
  ) then
    alter table public.budget_transactions alter column category_id drop not null;
  end if;
end $$;
