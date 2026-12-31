-- Couple names saved with the separator stuck to a partner's name (QA 31 Dec, ISSUE-107).
--
-- Converting a lead to a portal client, and signing a proposal, split the couple's name at the
-- first space when they didn't recognise the separator. "Lakshmi × Arvind" stored the groom as
-- "× Arvind", and signing a proposal for "Priya & Rahul" stored "& Rahul", so the console and
-- the invitation read "Lakshmi & × Arvind". The app now splits these properly
-- (src/lib/couple-name.ts); this cleans the rows already saved.
--
-- Only names that start (groom) or end (bride) with a separator are touched, and running it
-- again changes nothing.

BEGIN;

UPDATE public.invitation_accounts
SET groom_name = COALESCE(
      NULLIF(btrim(regexp_replace(groom_name, '^\s*([&×✕+/]\s*|(and|x|weds)\s+)', '', 'i')), ''),
      'Groom'
    ),
    updated_at = now()
WHERE groom_name ~* '^\s*([&×✕+/]\s*|(and|x|weds)\s+)';

UPDATE public.invitation_accounts
SET bride_name = COALESCE(
      NULLIF(btrim(regexp_replace(bride_name, '\s*[&×✕+/]\s*$', '')), ''),
      'Bride'
    ),
    updated_at = now()
WHERE bride_name ~ '[&×✕+/]\s*$';

COMMIT;
