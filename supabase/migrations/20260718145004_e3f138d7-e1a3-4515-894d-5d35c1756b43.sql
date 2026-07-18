
-- =========================
-- Rate limiting (Postgres-backed, adapter-swappable)
-- =========================
CREATE TABLE IF NOT EXISTS public.rate_limits (
  bucket TEXT NOT NULL,
  key    TEXT NOT NULL,
  window_start TIMESTAMPTZ NOT NULL,
  count INTEGER NOT NULL DEFAULT 0,
  expires_at TIMESTAMPTZ NOT NULL,
  PRIMARY KEY (bucket, key, window_start)
);
CREATE INDEX IF NOT EXISTS rate_limits_expires_idx ON public.rate_limits(expires_at);

GRANT ALL ON public.rate_limits TO service_role;
ALTER TABLE public.rate_limits ENABLE ROW LEVEL SECURITY;
-- No public policies: only accessed via SECURITY DEFINER RPC.

-- Atomic "hit" — fixed-window counter. Returns allowed / remaining / reset_at / retry_after_seconds.
CREATE OR REPLACE FUNCTION public.rl_hit(
  _bucket TEXT,
  _key    TEXT,
  _limit  INTEGER,
  _window_seconds INTEGER
) RETURNS TABLE(allowed BOOLEAN, remaining INTEGER, reset_at TIMESTAMPTZ, retry_after INTEGER)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  _now TIMESTAMPTZ := now();
  _wstart TIMESTAMPTZ := to_timestamp(floor(extract(epoch FROM _now) / _window_seconds) * _window_seconds);
  _reset  TIMESTAMPTZ := _wstart + make_interval(secs => _window_seconds);
  _cnt INTEGER;
BEGIN
  INSERT INTO public.rate_limits(bucket, key, window_start, count, expires_at)
  VALUES (_bucket, _key, _wstart, 1, _reset + interval '1 hour')
  ON CONFLICT (bucket, key, window_start)
  DO UPDATE SET count = public.rate_limits.count + 1
  RETURNING count INTO _cnt;

  IF _cnt > _limit THEN
    RETURN QUERY SELECT
      FALSE,
      0,
      _reset,
      GREATEST(1, CEIL(EXTRACT(EPOCH FROM (_reset - _now)))::INTEGER);
  ELSE
    RETURN QUERY SELECT
      TRUE,
      GREATEST(0, _limit - _cnt),
      _reset,
      0;
  END IF;
END;
$$;

REVOKE ALL ON FUNCTION public.rl_hit(TEXT, TEXT, INTEGER, INTEGER) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.rl_hit(TEXT, TEXT, INTEGER, INTEGER) TO authenticated, anon, service_role;

-- Housekeeping: prune old buckets. Run manually or via pg_cron later.
CREATE OR REPLACE FUNCTION public.rl_prune() RETURNS INTEGER
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _n INTEGER;
BEGIN
  DELETE FROM public.rate_limits WHERE expires_at < now();
  GET DIAGNOSTICS _n = ROW_COUNT;
  RETURN _n;
END; $$;
REVOKE ALL ON FUNCTION public.rl_prune() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.rl_prune() TO service_role;

-- =========================
-- Security events (audit log for rate-limit violations + auth events)
-- =========================
CREATE TABLE IF NOT EXISTS public.security_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  event_type TEXT NOT NULL,      -- rate_limit_exceeded, login_failed, signup_blocked, etc.
  severity TEXT NOT NULL DEFAULT 'info', -- info | warn | critical
  ip TEXT,
  user_id UUID,
  email TEXT,
  bucket TEXT,
  route TEXT,
  detail JSONB NOT NULL DEFAULT '{}'::jsonb
);
CREATE INDEX IF NOT EXISTS security_events_created_idx ON public.security_events(created_at DESC);
CREATE INDEX IF NOT EXISTS security_events_type_idx ON public.security_events(event_type, created_at DESC);
CREATE INDEX IF NOT EXISTS security_events_ip_idx ON public.security_events(ip);

GRANT SELECT ON public.security_events TO authenticated;
GRANT ALL ON public.security_events TO service_role;
ALTER TABLE public.security_events ENABLE ROW LEVEL SECURITY;

-- Only superadmins can read.
CREATE POLICY "superadmins_read_security_events" ON public.security_events
FOR SELECT TO authenticated
USING (public.has_role(auth.uid(), 'superadmin'::app_role));
