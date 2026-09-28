-- Pre-launch waitlist capture.
--
-- The coming-soon page (rendered on production when VITE_COMING_SOON=true) posts emails here via
-- the joinWaitlist server function, which writes with the service role. RLS is ON with NO policies
-- granted, so anon/authenticated clients can neither read nor write directly — the only path in is
-- the server function, and nobody can enumerate the signup list. Email is unique (case-folded by
-- the server before insert) so a double-submit is idempotent, not a duplicate row.

BEGIN;

create table if not exists public.waitlist_signups (
  id          uuid primary key default gen_random_uuid(),
  email       text not null unique,
  source      text,                       -- which form/page the signup came from (e.g. 'coming_soon')
  created_at  timestamptz not null default now()
);

alter table public.waitlist_signups enable row level security;

-- No policies on purpose: service-role (server function) bypasses RLS; everyone else is denied.
-- service_role still needs table-level privileges to read/write via PostgREST; anon/authenticated
-- get NO grant, so the only way in or out is the joinWaitlist server function.
GRANT ALL ON public.waitlist_signups TO service_role;

comment on table public.waitlist_signups is
  'Pre-launch early-access signups. Written only by the joinWaitlist server fn (service role); RLS denies all direct client access.';

COMMIT;
