-- Initialize storage bucket for Ryzion media assets
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'ryzion-media',
  'ryzion-media',
  true,
  524288000, -- 500 MB limit
  ARRAY[
    'image/jpeg',
    'image/png',
    'image/webp',
    'image/avif',
    'image/gif',
    'application/pdf',
    'video/mp4',
    'video/webm',
    'audio/mpeg',
    'audio/wav'
  ]
)
ON CONFLICT (id) DO UPDATE SET public = true;

-- Enable RLS & create permissive policies for ryzion-media storage objects
CREATE POLICY "Public select on ryzion-media"
  ON storage.objects FOR SELECT
  USING (bucket_id = 'ryzion-media');

CREATE POLICY "Authenticated upload on ryzion-media"
  ON storage.objects FOR INSERT
  TO authenticated
  WITH CHECK (bucket_id = 'ryzion-media');

CREATE POLICY "Authenticated delete/update on ryzion-media"
  ON storage.objects FOR ALL
  TO authenticated
  USING (bucket_id = 'ryzion-media');
