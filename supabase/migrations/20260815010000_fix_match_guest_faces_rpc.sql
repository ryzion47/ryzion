-- Migration: 20260815010000_fix_match_guest_faces_rpc.sql
-- Fix: Remove non-existent thumb_path reference in match_guest_album_faces RPC

BEGIN;

-- The previous migration (20260815000000_ai_face_scan_engine) creates this function
-- with a `thumb_path` column in its RETURNS TABLE. This migration removes that column,
-- which changes the return type — and Postgres refuses to do that via CREATE OR REPLACE
-- (ERROR 42P13: cannot change return type of existing function). Drop it first so a
-- fresh, in-order apply succeeds. IF EXISTS keeps this safe when the function is absent.
DROP FUNCTION IF EXISTS public.match_guest_album_faces(uuid, vector, double precision, integer);

CREATE OR REPLACE FUNCTION public.match_guest_album_faces(
    p_album_id UUID,
    p_query_embedding vector(512),
    p_match_threshold FLOAT DEFAULT 0.45,
    p_match_limit INT DEFAULT 200
)
RETURNS TABLE (
    asset_id UUID,
    similarity FLOAT,
    bounding_box JSONB,
    original_path TEXT
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
    RETURN QUERY
    SELECT 
        e.asset_id,
        (1 - (e.embedding <=> p_query_embedding))::FLOAT AS similarity,
        e.bounding_box,
        a.path AS original_path
    FROM public.gallery_face_embeddings e
    JOIN public.storage_assets a ON a.id = e.asset_id
    WHERE e.album_id = p_album_id
      AND (1 - (e.embedding <=> p_query_embedding)) >= p_match_threshold
    ORDER BY similarity DESC
    LIMIT p_match_limit;
END;
$$;

GRANT EXECUTE ON FUNCTION public.match_guest_album_faces(UUID, vector(512), FLOAT, INT) TO anon, authenticated, service_role;

COMMIT;
