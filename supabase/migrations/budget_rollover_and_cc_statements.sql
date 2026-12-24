-- Adds credit card statement cycle tracking fields to public.accounts.
-- Safe to run multiple times (idempotent).

ALTER TABLE IF EXISTS public.accounts
  ADD COLUMN IF NOT EXISTS statement_close_day INTEGER,
  ADD COLUMN IF NOT EXISTS payment_due_day INTEGER,
  ADD COLUMN IF NOT EXISTS paid_bill_months JSONB DEFAULT '{}'::jsonb;
