-- Migration: advanced_recurrence_events_tasks.sql
-- Adds nullable JSONB columns for unified advanced repeat rules (events & tasks)
-- and per-occurrence completion history (tasks) if standalone tables exist.

DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.tables
    WHERE table_schema = 'public' AND table_name = 'events'
  ) THEN
    ALTER TABLE public.events
      ADD COLUMN IF NOT EXISTS repeat_rule JSONB;
  END IF;

  IF EXISTS (
    SELECT 1 FROM information_schema.tables
    WHERE table_schema = 'public' AND table_name = 'tasks'
  ) THEN
    ALTER TABLE public.tasks
      ADD COLUMN IF NOT EXISTS repeat_rule JSONB,
      ADD COLUMN IF NOT EXISTS completed_dates JSONB NOT NULL DEFAULT '[]'::jsonb;
  END IF;

  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'planner_data' AND column_name = 'data'
  ) THEN
    COMMENT ON COLUMN public.planner_data.data IS
      'Planner JSONB payload; calEvents[].repeat, calTasks[].repeat, and calTasks[].completedDates store unified recurrence and per-occurrence completion.';
  END IF;
END $$;
