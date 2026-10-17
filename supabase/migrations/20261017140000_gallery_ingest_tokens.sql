-- Migration: 20261017140000_gallery_ingest_tokens.sql
-- Description: Per-album upload tokens for camera-to-cloud ingest.
--
-- Every upload path today (requestUploadUrl / finalizeUpload) needs a signed-in Supabase
-- session. A camera's FTP bridge or a watch-folder uploader at an event venue has no session,
-- so it cannot use them. An ingest token is the headless credential for that case:
--
--   * scoped to ONE album, so a leaked token can only add photos to that one event;
--   * short-lived (expires_at is required) and revocable (revoked_at);
--   * stored only as a SHA-256 hash. The plaintext is shown to the studio once, at creation.
--
-- Uploads made with a token are owned by the studio user who created it (created_by), so
-- storage quota, audit and the derivative/face-index pipelines treat them exactly like a
-- browser upload by that user.

BEGIN;

CREATE TABLE IF NOT EXISTS public.gallery_ingest_tokens (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  album_id UUID NOT NULL REFERENCES public.gallery_albums(id) ON DELETE CASCADE,
  created_by UUID NOT NULL,
  label TEXT NOT NULL DEFAULT 'Camera',
  -- First characters of the token, safe to display so a studio can tell tokens apart.
  token_prefix TEXT NOT NULL,
  -- SHA-256 hex of the full token. A random 32-byte token needs no slow hash: there is
  -- nothing to brute-force, and an exact-match lookup on the hash stays a single index hit.
  token_hash TEXT NOT NULL UNIQUE,
  expires_at TIMESTAMPTZ NOT NULL,
  revoked_at TIMESTAMPTZ,
  last_used_at TIMESTAMPTZ,
  upload_count INT NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS gallery_ingest_tokens_album_idx
  ON public.gallery_ingest_tokens(album_id);

GRANT SELECT ON public.gallery_ingest_tokens TO authenticated;
GRANT ALL ON public.gallery_ingest_tokens TO service_role;

ALTER TABLE public.gallery_ingest_tokens ENABLE ROW LEVEL SECURITY;

-- Studio members can see their own org's tokens (never the hash — the server fns select
-- explicit columns). Creating, revoking and resolving tokens all happen in server code as
-- service_role, so there is deliberately no INSERT/UPDATE/DELETE policy for users.
CREATE POLICY "org members read ingest tokens"
  ON public.gallery_ingest_tokens FOR SELECT TO authenticated
  USING (
    organization_id = public.current_org()
    AND public.is_org_member(auth.uid(), organization_id)
  );

-- Counts an upload against a token atomically, so two cameras uploading at once cannot lose
-- an increment the way a read-then-write from the server would.
CREATE OR REPLACE FUNCTION public.bump_ingest_token_usage(_token UUID)
RETURNS VOID
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
  UPDATE public.gallery_ingest_tokens
     SET upload_count = upload_count + 1,
         last_used_at = now()
   WHERE id = _token;
$$;

REVOKE ALL ON FUNCTION public.bump_ingest_token_usage(UUID) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.bump_ingest_token_usage(UUID) TO service_role;

COMMIT;
