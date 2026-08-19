-- Staff punch in / punch out
--
-- team_attendance already carries a daily status the owner sets. These columns add the
-- self-service clock: when a staff member punches in/out from their own login we stamp the
-- timestamps here, keeping the one-row-per-(member, day) shape. Hours = check_out_at - check_in_at.

BEGIN;

ALTER TABLE public.team_attendance
  ADD COLUMN IF NOT EXISTS check_in_at  timestamptz,
  ADD COLUMN IF NOT EXISTS check_out_at timestamptz;

COMMIT;
