-- Migration: 20260817000000_dpdp_consent_and_rights.sql
--
-- DPDP Act 2023 (India) compliance substrate: consent receipts and data-principal
-- rights requests.
--
-- Section 6(1) requires consent to be "free, specific, informed, unconditional and
-- unambiguous with a clear affirmative action". Section 6(3) requires the Data
-- Fiduciary to be able to *demonstrate* that notice was given and consent obtained.
-- A checkbox in React demonstrates nothing once the page unloads — so every
-- affirmative action gets a durable receipt here, stamped with the version of the
-- notice that was on screen at the time.
--
-- Two tables, deliberately separate:
--   consent_records       — what a person agreed to, and when they withdrew it.
--   data_rights_requests  — what a person has asked us to do about it (s.11–13).

-- ---------------------------------------------------------------------------
-- 1. Consent receipts
-- ---------------------------------------------------------------------------
BEGIN;

CREATE TABLE IF NOT EXISTS public.consent_records (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

  -- Who consented. A Data Principal here is often NOT a registered user: wedding
  -- guests, RSVP responders and gallery visitors never create an account, so
  -- user_id is nullable and the contact fields carry the identity instead.
  user_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  subject_kind TEXT NOT NULL CHECK (
    subject_kind IN ('user', 'guest', 'client', 'lead', 'visitor')
  ),
  subject_email TEXT,
  subject_phone TEXT,
  subject_ref TEXT,           -- opaque local id (wedding_guests.id, album id, …)

  -- Whose workspace the consent was collected inside, when that is known. Null for
  -- consent given to Ryzion OS itself (signup, cookie banner on the marketing site).
  organization_id UUID REFERENCES public.organizations(id) ON DELETE SET NULL,

  -- WHAT was agreed to. One row per purpose — never a single "I agree to everything"
  -- row, because s.6(1) consent must be specific and withdrawable per purpose.
  purpose TEXT NOT NULL,
  granted BOOLEAN NOT NULL,

  -- Provenance, so a receipt can be reconstructed years later.
  notice_version TEXT NOT NULL,      -- version of the privacy notice displayed
  collection_point TEXT NOT NULL,    -- 'signup', 'rsvp', 'face_scan', 'cookie_banner', …
  ip_hash TEXT,                      -- salted hash, never the raw address
  user_agent TEXT,

  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  withdrawn_at TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_consent_records_user ON public.consent_records (user_id);
CREATE INDEX IF NOT EXISTS idx_consent_records_email ON public.consent_records (lower(subject_email));
CREATE INDEX IF NOT EXISTS idx_consent_records_org ON public.consent_records (organization_id);
CREATE INDEX IF NOT EXISTS idx_consent_records_purpose ON public.consent_records (purpose, created_at DESC);

-- ---------------------------------------------------------------------------
-- 2. Data-principal rights requests (s.11 access, s.12 correction/erasure,
--    s.13 grievance redressal, plus consent withdrawal under s.6(4))
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.data_rights_requests (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

  request_type TEXT NOT NULL CHECK (
    request_type IN ('access', 'correction', 'erasure', 'withdraw_consent', 'nominate', 'grievance')
  ),

  -- The requester. Unauthenticated by design: a wedding guest whose photo was
  -- face-indexed has no account to log into, and requiring one would put the right
  -- behind the very processing they object to.
  user_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  full_name TEXT NOT NULL,
  email TEXT NOT NULL,
  phone TEXT,

  -- Which business the request concerns. Ryzion OS is a Data Processor for most
  -- guest/client data (the studio is the Fiduciary), so routing matters: some
  -- requests we answer, some we forward.
  organization_id UUID REFERENCES public.organizations(id) ON DELETE SET NULL,
  relates_to TEXT,           -- free text: event name, studio name, album link

  details TEXT,
  status TEXT NOT NULL DEFAULT 'received' CHECK (
    status IN ('received', 'verifying', 'in_progress', 'completed', 'rejected', 'forwarded')
  ),
  resolution_notes TEXT,

  -- Statutory clock. DPDP does not fix a number in the Act itself; the Rules set
  -- the response period, so the default here is our published commitment (30 days)
  -- and must be re-checked against the notified Rules before launch.
  due_at TIMESTAMPTZ NOT NULL DEFAULT (now() + INTERVAL '30 days'),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  resolved_at TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_rights_requests_status ON public.data_rights_requests (status, due_at);
CREATE INDEX IF NOT EXISTS idx_rights_requests_email ON public.data_rights_requests (lower(email));

-- ---------------------------------------------------------------------------
-- 3. Row-level security
--
-- The shape that matters: anon may INSERT (public forms must work for people with
-- no account) but may never SELECT. A consent ledger that the anon key can read
-- back is a directory of every guest's email and every purpose they refused —
-- worse than not keeping one.
-- ---------------------------------------------------------------------------
ALTER TABLE public.consent_records ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.data_rights_requests ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "anon may record consent" ON public.consent_records;
CREATE POLICY "anon may record consent" ON public.consent_records
  FOR INSERT TO anon, authenticated WITH CHECK (true);

DROP POLICY IF EXISTS "principals read own consent" ON public.consent_records;
CREATE POLICY "principals read own consent" ON public.consent_records
  FOR SELECT TO authenticated
  USING (user_id = auth.uid());

-- A studio may audit consent collected inside its own workspace — it is the Data
-- Fiduciary for that data and has to be able to prove the consent exists.
DROP POLICY IF EXISTS "org members read org consent" ON public.consent_records;
CREATE POLICY "org members read org consent" ON public.consent_records
  FOR SELECT TO authenticated
  USING (
    organization_id IS NOT NULL
    AND organization_id IN (
      SELECT current_organization_id FROM public.profiles WHERE id = auth.uid()
    )
  );

DROP POLICY IF EXISTS "anon may file rights request" ON public.data_rights_requests;
CREATE POLICY "anon may file rights request" ON public.data_rights_requests
  FOR INSERT TO anon, authenticated WITH CHECK (true);

DROP POLICY IF EXISTS "principals read own rights requests" ON public.data_rights_requests;
CREATE POLICY "principals read own rights requests" ON public.data_rights_requests
  FOR SELECT TO authenticated
  USING (user_id = auth.uid());

-- ---------------------------------------------------------------------------
-- 4. Grants
--
-- INSERT only for anon. No SELECT, no UPDATE, no DELETE — a Data Principal must
-- not be able to edit or delete their own consent history either, or the ledger
-- stops being evidence. Withdrawal is a new row plus a withdrawn_at stamp written
-- by the service role, not a deletion.
-- ---------------------------------------------------------------------------
GRANT INSERT ON public.consent_records TO anon;
GRANT SELECT, INSERT ON public.consent_records TO authenticated;
GRANT ALL ON public.consent_records TO service_role;

GRANT INSERT ON public.data_rights_requests TO anon;
GRANT SELECT, INSERT ON public.data_rights_requests TO authenticated;
GRANT ALL ON public.data_rights_requests TO service_role;

COMMENT ON TABLE public.consent_records IS
  'DPDP s.6 consent receipts. Append-only: withdrawal stamps withdrawn_at, never deletes.';
COMMENT ON TABLE public.data_rights_requests IS
  'DPDP s.11-13 data principal requests. Anon-insertable so guests without accounts can file.';

COMMIT;
