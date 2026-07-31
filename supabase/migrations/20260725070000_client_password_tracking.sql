-- Add client credential tracking columns to invitation_accounts
ALTER TABLE public.invitation_accounts
  ADD COLUMN IF NOT EXISTS initial_password TEXT,
  ADD COLUMN IF NOT EXISTS password_changed_by_client BOOLEAN DEFAULT FALSE;

-- Backfill existing invitation_accounts with a flag
-- (existing clients who already have accounts - we don't know their passwords)
UPDATE public.invitation_accounts
  SET password_changed_by_client = TRUE
  WHERE user_id IS NOT NULL
    AND initial_password IS NULL;
