-- Migration: Fix RLS grants for promotions table (previously missing).
-- The initial promotions migration enabled RLS + policies but did not GRANT
-- table privileges to service_role / anon / authenticated, so all writes
-- were blocked by Postgres role privileges (not RLS).
GRANT ALL ON public.promotions TO service_role;
GRANT SELECT ON public.promotions TO anon, authenticated;
