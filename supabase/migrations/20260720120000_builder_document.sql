-- Add builder_document column to invitation_accounts
ALTER TABLE public.invitation_accounts ADD COLUMN IF NOT EXISTS builder_document JSONB;
