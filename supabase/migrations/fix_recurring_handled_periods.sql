-- Migration: fix_recurring_handled_periods.sql
-- Documents/ensures recurringTransactions items stored inside planner_data JSONB
-- support the handledPeriods map ({ [periodKey]: 'confirmed' | 'skipped' })
-- alongside legacy lastConfirmedMonth / postedMonths / skippedMonths.

DO $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM information_schema.tables
    WHERE table_schema = 'public' AND table_name = 'planner_data'
  ) THEN
    -- Ensure recurring_transactions column exists if stored separately
    IF EXISTS (
      SELECT 1
      FROM information_schema.columns
      WHERE table_schema = 'public'
        AND table_name = 'planner_data'
        AND column_name = 'data'
    ) THEN
      COMMENT ON COLUMN public.planner_data.data IS
        'Planner JSONB payload; recurringTransactions[].handledPeriods tracks confirmed/skipped periods.';
    END IF;
  END IF;

  IF EXISTS (
    SELECT 1
    FROM information_schema.tables
    WHERE table_schema = 'public' AND table_name = 'recurring_transactions'
  ) THEN
    ALTER TABLE public.recurring_transactions
      ADD COLUMN IF NOT EXISTS handled_periods JSONB NOT NULL DEFAULT '{}'::jsonb;
  END IF;
END $$;
