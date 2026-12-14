-- Invitation QA fixes (22 Oct 2026, docs/QA_INVITATIONS_2026-10-22.md). Safe to re-run.
-- The app works before this runs (it falls back where needed); this makes the data right.

BEGIN;

-- M9 · A guest who RSVPs on the public page never chooses a side, so `side` must allow "not set".
-- It was NOT NULL DEFAULT 'Bride', which recorded every such guest as the bride's — meaningless
-- for a birthday, and wrong for half a wedding. The CHECK constraint still limits real values to
-- 'Bride' / 'Groom' / 'Both' (a NULL passes a CHECK).
ALTER TABLE public.wedding_guests ALTER COLUMN side DROP NOT NULL;
ALTER TABLE public.wedding_guests ALTER COLUMN side DROP DEFAULT;

-- M5 · New invitation accounts got template_id 'classic' (admin-created ones 'premium-gold'):
-- neither is a real design, so no design showed as active. New accounts start on the default
-- Standard design, which is what the builder opens a new site with.
ALTER TABLE public.invitation_accounts ALTER COLUMN template_id SET DEFAULT 'tpl-minimal-wedding';

-- Existing rows: a site not built yet will start from the default design; for a built site the
-- design is unknown, so it is cleared rather than guessed (the builder records it on the next
-- design change).
UPDATE public.invitation_accounts
SET template_id = CASE WHEN builder_document IS NULL THEN 'tpl-minimal-wedding' ELSE NULL END
WHERE template_id IN ('classic', 'premium-gold');

COMMIT;
