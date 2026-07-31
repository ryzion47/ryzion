-- Fix notification INSERT RLS policy: restrict to superadmins only.
-- Previously used WITH CHECK (true) which allowed any authenticated user
-- to insert notifications for any user_id.

BEGIN;

DROP POLICY IF EXISTS "Superadmins create notifications" ON public.notifications;

CREATE POLICY "Superadmins create notifications"
  ON public.notifications
  FOR INSERT
  TO authenticated
  WITH CHECK (public.has_role(auth.uid(), 'superadmin'));

COMMIT;
