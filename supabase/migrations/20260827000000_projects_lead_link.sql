-- Link a project to the CRM lead (client) it was created for.
--
-- Why: the logged-in client portal (getAlbumPhotos) had no way to tell which
-- photos belong to which client, so it returned EVERY image in the studio's
-- organization — one couple could see every other couple's private gallery.
-- Photos are organised as project -> gallery_albums(project_id) -> storage_assets(album_id),
-- but nothing tied a client to their project. This adds that link so the portal
-- can scope to the client's own project chain.

begin;

alter table public.projects
  add column if not exists lead_id uuid references public.crm_leads(id) on delete set null;

create index if not exists projects_lead_id_idx on public.projects (lead_id);

-- Best-effort backfill for projects auto-created before this link existed.
-- Deliberately conservative: link ONLY when exactly one lead matches on owner +
-- name + event date. Anything ambiguous is left null on purpose — the portal
-- then shows no photos for that client (safe) until the studio re-associates,
-- rather than risk surfacing the wrong client's gallery.
update public.projects p
set lead_id = l.id
from public.crm_leads l
where p.lead_id is null
  and l.owner_id = p.owner_id
  and l.couple_name is not null
  and l.couple_name = p.name
  and coalesce(l.wedding_date::text, '') = coalesce(p.event_date::text, '')
  and (
    select count(*)
    from public.crm_leads l2
    where l2.owner_id = p.owner_id
      and l2.couple_name = p.name
      and coalesce(l2.wedding_date::text, '') = coalesce(p.event_date::text, '')
  ) = 1;

commit;
