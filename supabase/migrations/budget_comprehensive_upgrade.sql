-- Consolidated idempotent migration for Comprehensive Budget Upgrade:
-- Chained Rollover, Credit Card Statement Cycles, Recurring Posting Locks,
-- and Bill vs. Discretionary Category Classification.

ALTER TABLE IF EXISTS public.accounts
  ADD COLUMN IF NOT EXISTS statement_close_day INTEGER,
  ADD COLUMN IF NOT EXISTS payment_due_day INTEGER,
  ADD COLUMN IF NOT EXISTS paid_bill_months JSONB DEFAULT '{}'::jsonb;

ALTER TABLE IF EXISTS public.recurring_transactions
  ADD COLUMN IF NOT EXISTS posted_months JSONB DEFAULT '{}'::jsonb,
  ADD COLUMN IF NOT EXISTS skipped_months JSONB DEFAULT '{}'::jsonb;

ALTER TABLE IF EXISTS public.budget_transactions
  ADD COLUMN IF NOT EXISTS recurring_id TEXT;

ALTER TABLE IF EXISTS public.categories
  ADD COLUMN IF NOT EXISTS category_type TEXT DEFAULT 'flexible';
