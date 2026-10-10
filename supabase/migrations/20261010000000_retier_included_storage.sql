-- Re-tier included storage per plan: Creator 100 GB / Studio 250 GB / Growth 500 GB.
-- (Enterprise stays unlimited/custom.)
--
-- plans.storage_included_gb is the authoritative, admin-editable source. It drives:
--   * the public pricing display (mergeBusinessPlans derives "N GB Included" from it), and
--   * new-signup provisioning (auth.functions.ts reads it to set studios.storage_gb).
--
-- Grandfathering is automatic: existing organizations already have studios.storage_gb set
-- (to 500) at their signup, and resolveStorageAllowanceMb() prefers that stored value over the
-- plan default — so current customers keep their 500 GB. Only NEW signups get the new tiers.
--
-- max_storage_mb is the fallback cap used when an org has no storage_gb row; keep it aligned.

begin;

UPDATE public.plans SET storage_included_gb = 100, max_storage_mb = 100 * 1024 WHERE code = 'CREATOR';
UPDATE public.plans SET storage_included_gb = 250, max_storage_mb = 250 * 1024 WHERE code = 'STUDIO';
UPDATE public.plans SET storage_included_gb = 500, max_storage_mb = 500 * 1024 WHERE code = 'GROWTH';

commit;
