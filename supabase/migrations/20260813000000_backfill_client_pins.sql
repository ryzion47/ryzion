-- ============================================================================
-- F2 backfill — replace weak / default client-portal PINs
-- ============================================================================
-- The client portal (getClientProjectDetails, toggleClientPhotoStar) is an
-- unauthenticated, RLS-bypassing path whose only lock is a PIN stored in
-- projects.notes (JSON, in a TEXT column). Every project was seeded with the
-- shared default "0000" — a publicly-known code guarding a couple's gallery.
--
-- New projects now get a strong server-generated 6-digit PIN at creation
-- (createProject / withServerPin). This re-keys the projects that already exist:
-- any row whose embedded client_pin is missing, too short, a single repeated
-- digit (0000, 111111…), or an obvious sequence gets a fresh random PIN.
--
-- The new PIN is derived from gen_random_uuid() (v4, CSPRNG-backed) rather than
-- random(), so the values are not drawn from a predictable session PRNG.
--
-- Idempotent: re-running finds the rewritten PINs strong and skips them. Rows
-- whose notes are not valid JSON are left untouched — the app adds a PIN the next
-- time that project is saved.
-- ============================================================================

BEGIN;

DO $$
DECLARE
  r        RECORD;
  j        jsonb;
  pin      text;
  new_pin  text;
BEGIN
  FOR r IN SELECT id, notes FROM public.projects WHERE notes IS NOT NULL LOOP
    -- Safely parse; skip anything that is not a JSON object.
    BEGIN
      j := r.notes::jsonb;
    EXCEPTION WHEN others THEN
      CONTINUE;
    END;
    IF j IS NULL OR jsonb_typeof(j) <> 'object' THEN
      CONTINUE;
    END IF;

    pin := j->>'client_pin';

    -- Weak = missing, under 4 chars, all one digit, or a known sequential run.
    IF pin IS NULL
       OR length(pin) < 4
       OR pin ~ '^(.)\1*$'
       OR pin IN ('1234','123456','4321','654321','0123','012345') THEN

      -- 6 crypto-seeded digits: first 32 bits of a v4 UUID, mod 1,000,000.
      new_pin := lpad(
        (abs(('x' || substr(replace(gen_random_uuid()::text, '-', ''), 1, 8))::bit(32)::int)
          % 1000000)::text,
        6, '0'
      );

      UPDATE public.projects
      SET notes = (j || jsonb_build_object('client_pin', new_pin))::text
      WHERE id = r.id;
    END IF;
  END LOOP;
END $$;

COMMIT;

-- ============================================================================
-- AFTER RUNNING
-- ============================================================================
-- No project should be left on a guessable PIN:
--
--   SELECT count(*) FROM public.projects
--   WHERE (notes::jsonb->>'client_pin') IS NULL
--      OR length(notes::jsonb->>'client_pin') < 4
--      OR (notes::jsonb->>'client_pin') ~ '^(.)\1*$'
--      OR (notes::jsonb->>'client_pin') IN ('1234','123456','4321','654321','0123','012345');
--
-- Expect 0 (ignoring rows whose notes are not JSON). Studios see the new PIN on the
-- project's portal settings and share it with their client.
-- ============================================================================
