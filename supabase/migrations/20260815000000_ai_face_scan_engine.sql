-- Migration: 20260815000000_ai_face_scan_engine.sql
-- Description: Sets up pgvector, face embeddings, HNSW index, and guest matching RPC function.

BEGIN;

-- 1. Enable pgvector extension for facial mathematical vector similarity search
CREATE EXTENSION IF NOT EXISTS vector;

-- 2. Create the gallery_face_embeddings table
CREATE TABLE IF NOT EXISTS public.gallery_face_embeddings (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
    album_id UUID NOT NULL REFERENCES public.gallery_albums(id) ON DELETE CASCADE,
    asset_id UUID NOT NULL REFERENCES public.storage_assets(id) ON DELETE CASCADE,
    bounding_box JSONB NOT NULL,
    embedding vector(512) NOT NULL,
    confidence FLOAT NOT NULL DEFAULT 1.0,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 3. Create high-speed HNSW index for sub-10ms Cosine Distance vector queries
CREATE INDEX IF NOT EXISTS idx_gallery_faces_hnsw 
ON public.gallery_face_embeddings 
USING hnsw (embedding vector_cosine_ops)
WITH (m = 16, ef_construction = 64);

-- 4. Composite index for ultra-fast event & tenant filtering
CREATE INDEX IF NOT EXISTS idx_gallery_faces_album_org 
ON public.gallery_face_embeddings (album_id, organization_id);

CREATE INDEX IF NOT EXISTS idx_gallery_faces_asset_id 
ON public.gallery_face_embeddings (asset_id);

-- 5. Add AI tracking columns to gallery_albums table
ALTER TABLE public.gallery_albums 
ADD COLUMN IF NOT EXISTS ai_indexing_status TEXT DEFAULT 'idle' 
  CHECK (ai_indexing_status IN ('idle', 'queued', 'processing', 'completed', 'failed')),
ADD COLUMN IF NOT EXISTS ai_indexed_photos_count INT DEFAULT 0,
ADD COLUMN IF NOT EXISTS ai_total_faces_count INT DEFAULT 0,
ADD COLUMN IF NOT EXISTS ai_last_scanned_at TIMESTAMPTZ;

-- 6. Audit & rate-limiting log for guest scans
CREATE TABLE IF NOT EXISTS public.gallery_face_scans_log (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
    album_id UUID NOT NULL REFERENCES public.gallery_albums(id) ON DELETE CASCADE,
    ip_hash TEXT,
    matched_photos_count INT NOT NULL DEFAULT 0,
    search_duration_ms INT NOT NULL DEFAULT 0,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 7. Grants for application access
GRANT ALL ON public.gallery_face_embeddings TO authenticated, service_role;
GRANT ALL ON public.gallery_face_scans_log TO authenticated, service_role;

-- 8. High-Performance Guest Face Matching RPC Function (Zero-Browse Privacy)
-- Returns ONLY photos where cosine similarity >= threshold (default 0.54)
CREATE OR REPLACE FUNCTION public.match_guest_album_faces(
    p_album_id UUID,
    p_query_embedding vector(512),
    p_match_threshold FLOAT DEFAULT 0.54,
    p_match_limit INT DEFAULT 200
)
RETURNS TABLE (
    asset_id UUID,
    similarity FLOAT,
    bounding_box JSONB,
    thumb_path TEXT,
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
        a.thumb_path,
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

-- 9. Enable Row Level Security (RLS)
ALTER TABLE public.gallery_face_embeddings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.gallery_face_scans_log ENABLE ROW LEVEL SECURITY;

-- Studio Roles Read Access within their Organization
CREATE POLICY "org members read face embeddings"
ON public.gallery_face_embeddings FOR SELECT TO authenticated
USING (
    organization_id = public.current_org()
    AND public.is_org_member(auth.uid(), organization_id)
);

CREATE POLICY "org staff write face embeddings"
ON public.gallery_face_embeddings FOR INSERT TO authenticated
WITH CHECK (
    organization_id = public.current_org()
    AND public.org_has_role(auth.uid(), organization_id, ARRAY['owner','admin','photographer','editor','manager']::public.org_role_enum[])
);

CREATE POLICY "org staff delete face embeddings"
ON public.gallery_face_embeddings FOR DELETE TO authenticated
USING (
    organization_id = public.current_org()
    AND public.org_has_role(auth.uid(), organization_id, ARRAY['owner','admin','photographer','editor','manager']::public.org_role_enum[])
);

COMMIT;
