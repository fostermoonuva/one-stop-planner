-- Auto-Completing Repeating Habits ("Zero-Tap Habits")
-- Run in Supabase SQL Editor: https://supabase.com/dashboard/project/_/sql
-- (One Stop Planner also stores full CalGoal objects including `autoRule` inside `planner_data.data`.)

do $$
begin
  if to_regclass('public.goals') is not null then
    alter table public.goals
      add column if not exists auto_rule jsonb;
  end if;
end $$;
