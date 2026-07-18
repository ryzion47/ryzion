-- Auth Extension Migration
-- Tables: user_sessions, org_invitations, client_portal_invitations, audit_events, trusted_devices

-- 1. Create user_sessions table
CREATE TABLE IF NOT EXISTS public.user_sessions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  session_id TEXT NOT NULL UNIQUE,
  device_name TEXT,
  browser TEXT,
  os TEXT,
  ip_address TEXT,
  location TEXT,
  last_activity TIMESTAMPTZ NOT NULL DEFAULT now(),
  revoked BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE public.user_sessions ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Users can read own sessions" ON public.user_sessions FOR SELECT TO authenticated USING (auth.uid() = user_id);
CREATE POLICY "Users can insert own sessions" ON public.user_sessions FOR INSERT TO authenticated WITH CHECK (auth.uid() = user_id);
CREATE POLICY "Users can update own sessions" ON public.user_sessions FOR UPDATE TO authenticated USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
CREATE POLICY "Users can delete own sessions" ON public.user_sessions FOR DELETE TO authenticated USING (auth.uid() = user_id);
CREATE INDEX idx_user_sessions_user ON public.user_sessions(user_id);
CREATE INDEX idx_user_sessions_session_id ON public.user_sessions(session_id);

-- 2. Create org_invitations table
CREATE TABLE IF NOT EXISTS public.org_invitations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  email TEXT NOT NULL,
  organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  role public.org_role_enum NOT NULL DEFAULT 'employee',
  token TEXT NOT NULL UNIQUE,
  invited_by UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  accepted_at TIMESTAMPTZ,
  UNIQUE(email, organization_id)
);

ALTER TABLE public.org_invitations ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Admins read invitations for organization" ON public.org_invitations FOR SELECT TO authenticated
  USING (public.org_has_role(auth.uid(), organization_id, ARRAY['owner','admin']::public.org_role_enum[]));
CREATE POLICY "Admins manage invitations for organization" ON public.org_invitations FOR ALL TO authenticated
  USING (public.org_has_role(auth.uid(), organization_id, ARRAY['owner','admin']::public.org_role_enum[]))
  WITH CHECK (public.org_has_role(auth.uid(), organization_id, ARRAY['owner','admin']::public.org_role_enum[]));
CREATE INDEX idx_org_invitations_token ON public.org_invitations(token);

-- 3. Create client_portal_invitations table
CREATE TABLE IF NOT EXISTS public.client_portal_invitations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  email TEXT NOT NULL,
  organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  token TEXT NOT NULL UNIQUE,
  invited_by UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  accepted_at TIMESTAMPTZ,
  UNIQUE(email, organization_id)
);

ALTER TABLE public.client_portal_invitations ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Admins read client invitations" ON public.client_portal_invitations FOR SELECT TO authenticated
  USING (public.org_has_role(auth.uid(), organization_id, ARRAY['owner','admin']::public.org_role_enum[]));
CREATE POLICY "Admins manage client invitations" ON public.client_portal_invitations FOR ALL TO authenticated
  USING (public.org_has_role(auth.uid(), organization_id, ARRAY['owner','admin']::public.org_role_enum[]))
  WITH CHECK (public.org_has_role(auth.uid(), organization_id, ARRAY['owner','admin']::public.org_role_enum[]));
CREATE INDEX idx_client_invitations_token ON public.client_portal_invitations(token);

-- 4. Create audit_events table
CREATE TABLE IF NOT EXISTS public.audit_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  event_type TEXT NOT NULL,
  ip_address TEXT,
  user_agent TEXT,
  details JSONB DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE public.audit_events ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Users read own audit logs" ON public.audit_events FOR SELECT TO authenticated USING (auth.uid() = user_id);
CREATE POLICY "Superadmins read all audit logs" ON public.audit_events FOR SELECT TO authenticated
  USING (public.has_role(auth.uid(), 'superadmin'));
CREATE INDEX idx_audit_events_user ON public.audit_events(user_id);
CREATE INDEX idx_audit_events_created_at ON public.audit_events(created_at DESC);

-- 5. Create trusted_devices table
CREATE TABLE IF NOT EXISTS public.trusted_devices (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  device_key TEXT NOT NULL UNIQUE,
  device_name TEXT,
  last_used_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE public.trusted_devices ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Users manage own trusted devices" ON public.trusted_devices FOR ALL TO authenticated
  USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
CREATE INDEX idx_trusted_devices_user ON public.trusted_devices(user_id);

-- Grants
GRANT SELECT, INSERT, UPDATE, DELETE ON public.user_sessions TO authenticated, service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.org_invitations TO authenticated, service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.client_portal_invitations TO authenticated, service_role;
GRANT SELECT, INSERT ON public.audit_events TO authenticated, service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.trusted_devices TO authenticated, service_role;
