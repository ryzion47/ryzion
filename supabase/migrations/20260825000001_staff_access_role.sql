-- Staff access-role label
--
-- Records which access preset the owner applied to a staff login (manager / hr), or 'custom'
-- once they fine-tune individual modules. Distinct from team_members.role, which is the free-text
-- job title (e.g. "Lead Photographer"). Null until a preset is chosen.

BEGIN;

ALTER TABLE public.team_members
  ADD COLUMN IF NOT EXISTS access_role text;

COMMIT;
