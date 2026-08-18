-- Staff logins for team members
--
-- A team_members row is a roster entry. When a studio invites a member with an email, we also
-- create a real auth account so the member can log into the workspace (with the 'staff' role,
-- so module-access governs what they see). This column links the roster row to that account;
-- it stays null for roster-only members (no email, or below the Studio plan).

BEGIN;

ALTER TABLE public.team_members
  ADD COLUMN IF NOT EXISTS user_id uuid REFERENCES auth.users(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS team_members_user_idx ON public.team_members(user_id);

COMMIT;
