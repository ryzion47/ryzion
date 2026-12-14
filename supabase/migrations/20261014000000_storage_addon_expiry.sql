-- Storage add-ons were sold as a one-time Razorpay order but granted PERMANENT storage:
-- confirmStorageAddonPurchase (and the signup path) set studios.storage_gb and nothing ever
-- renewed, re-charged or expired it, while Backblaze bills ~₹500/TB every month forever. This
-- makes the add-on cycle-bound instead.
--
-- storage_expires_at is the moment the purchased add-on lapses. When it is in the past, the
-- allowance resolver (resolveUserPermissions / resolveStorageAllowanceMb) ignores storage_gb
-- and falls back to the plan's included GB, and the existing upload quota gate takes over.
--
-- NULL means "never expires". Every existing row keeps NULL, so all current storage buyers are
-- grandfathered on the permanent allocation they already paid for — the cycle only applies to
-- purchases and renewals made from now on.
--
-- No GRANT to authenticated/anon: like storage_gb (20260808000000) this column is written only
-- as service_role, so an owner cannot forge their own storage expiry.
BEGIN;

ALTER TABLE public.studios
  ADD COLUMN IF NOT EXISTS storage_expires_at timestamptz;

COMMENT ON COLUMN public.studios.storage_expires_at IS
  'When the purchased storage add-on lapses. NULL = never expires (grandfathered / included-only). Service-role write only.';

COMMIT;
