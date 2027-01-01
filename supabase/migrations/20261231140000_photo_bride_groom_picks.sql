-- Bride and groom photo picks in the client gallery (31 Dec 2026).
--
-- The couple share one portal PIN, so a single star couldn't say who chose a photo. Each photo
-- now records the bride's pick and the groom's pick; a photo with both is "both chose".
--
-- `starred` stays "the client picked it" for everything that already reads it (folder counts,
-- the studio's "all selected" ZIP): a trigger sets it whenever a pick changes.
--
-- Existing stars don't say who made them, so they are counted as both: no selection is lost.
-- Safe to run more than once.

BEGIN;

ALTER TABLE public.storage_assets
  ADD COLUMN IF NOT EXISTS bride_pick BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS groom_pick BOOLEAN NOT NULL DEFAULT false;

CREATE OR REPLACE FUNCTION public.tg_storage_assets_sync_starred()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  NEW.starred := NEW.bride_pick OR NEW.groom_pick;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS storage_assets_sync_starred ON public.storage_assets;
CREATE TRIGGER storage_assets_sync_starred
BEFORE UPDATE OF bride_pick, groom_pick ON public.storage_assets
FOR EACH ROW EXECUTE FUNCTION public.tg_storage_assets_sync_starred();

UPDATE public.storage_assets
SET bride_pick = true,
    groom_pick = true
WHERE starred
  AND NOT bride_pick
  AND NOT groom_pick
  AND album_id IN (SELECT id FROM public.gallery_albums WHERE project_id IS NOT NULL);

COMMIT;
