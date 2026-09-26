-- Migration: 20260815010000_fix_match_guest_faces_rpc.sql
-- Fix: Remove non-existent thumb_path reference in match_guest_album_faces RPC

BEGIN;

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
