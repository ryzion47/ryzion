-- ============================================================================
-- Drop the vestigial projects.client_pin column
-- ============================================================================
-- The client-portal PIN is stored in the project's `notes` JSON (notes.client_pin) and
-- everything reads/writes it there: saveProjectNotes writes notes.client_pin, and
-- assertClientPin() reads notes.client_pin. The separate `projects.client_pin` COLUMN is
-- never read or written by any code path — it held stale values (e.g. '0000' while the real
-- PIN was '111222'), which is exactly the kind of second source of truth that misleads later.
--
-- No code references the column (only the generated Supabase types list it), so dropping it
-- is safe. Idempotent via IF EXISTS.
-- ============================================================================

BEGIN;

ALTER TABLE public.projects DROP COLUMN IF EXISTS client_pin;

COMMIT;
