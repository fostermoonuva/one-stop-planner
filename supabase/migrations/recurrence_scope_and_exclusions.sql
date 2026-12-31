-- Migration: recurrence_scope_and_exclusions.sql
-- Adds nullable JSONB column excluded_dates for "Only this occurrence"
-- deletions/detaches on repeating events and tasks if standalone tables exist.

DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.tables
    WHERE table_schema = 'public' AND table_name = 'events'
  ) THEN
    ALTER TABLE public.events
      ADD COLUMN IF NOT EXISTS excluded_dates JSONB NOT NULL DEFAULT '[]'::jsonb;
  END IF;

  IF EXISTS (
    SELECT 1 FROM information_schema.tables
    WHERE table_schema = 'public' AND table_name = 'tasks'
  ) THEN
    ALTER TABLE public.tasks
      ADD COLUMN IF NOT EXISTS excluded_dates JSONB NOT NULL DEFAULT '[]'::jsonb;
  END IF;
END $$;
