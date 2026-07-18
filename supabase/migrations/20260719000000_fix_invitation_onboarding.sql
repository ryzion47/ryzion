-- ==========================================
-- MIGRATION: Fix invitation onboarding backfill
-- Description: Ensures all INVITATION users have onboarded_at set
--              and have a corresponding invitation_accounts row.
-- ==========================================

-- 1. Backfill onboarded_at for INVITATION users who are missing it
UPDATE public.profiles
SET onboarded_at = NOW()
WHERE user_type = 'INVITATION'
  AND onboarded_at IS NULL;

-- 2. Create placeholder invitation_accounts rows for INVITATION users
--    who somehow have a profile but no invitation_accounts entry.
--    This uses a default slug based on user ID to guarantee uniqueness.
INSERT INTO public.invitation_accounts (user_id, bride_name, groom_name, event_date, slug, status, payment_status)
SELECT
  p.id,
  COALESCE(split_part(p.full_name, ' ', 1), 'Bride'),
  'Groom',
  (NOW() + INTERVAL '3 months')::date,
  'wedding-' || REPLACE(p.id::text, '-', '') ,
  'draft',
  'pending'
FROM public.profiles p
WHERE p.user_type = 'INVITATION'
  AND NOT EXISTS (
    SELECT 1 FROM public.invitation_accounts ia WHERE ia.user_id = p.id
  );
