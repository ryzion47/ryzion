-- Invitation templates made in the Control Center (Templates tab) instead of in code.
--
-- A template is a website design plus sample content: the same theme + sections the builder saves
-- for a site, with a name, event type, Premium flag and the marketplace card preview. They're
-- created from a real site ("New from a website") or imported from an exported .json file, start
-- as drafts, and appear in the marketplace once published. Built-in templates still live in
-- src/lib/builder-types.ts; the app merges both lists.
--
-- Additive: the app treats a missing table as "no custom templates", so code can ship first.
-- RLS is on with no policies — only the server (service role) reads or writes this table; the
-- public marketplace gets published rows through a server function.

BEGIN;

CREATE TABLE IF NOT EXISTS public.invitation_templates (
  id          TEXT PRIMARY KEY CHECK (id ~ '^custom-[a-z0-9-]+$'),
  name        TEXT NOT NULL,
  event_type  TEXT NOT NULL,
  is_premium  BOOLEAN NOT NULL DEFAULT false,
  status      TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'published')),
  preview     JSONB NOT NULL,
  theme       JSONB NOT NULL,
  sections    JSONB NOT NULL,
  created_by  UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_invitation_templates_status
  ON public.invitation_templates (status);

ALTER TABLE public.invitation_templates ENABLE ROW LEVEL SECURITY;

COMMIT;
