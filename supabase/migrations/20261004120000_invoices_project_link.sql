-- Link an invoice to the project it bills.
--
-- Why: a studio's receivables lived in two unlinked places, `invoices` and each project's
-- payment plan (projects.notes.payments). The Finance page summed both, so an invoice raised
-- for a project double-counted outstanding, collections and GST, and the GST export listed the
-- same tax twice. With this link, an invoice attached to a project becomes that project's
-- record and the project's own plan is no longer counted (see src/lib/finance-ledger.ts).

begin;

alter table public.invoices
  add column if not exists project_id uuid references public.projects(id) on delete set null;

create index if not exists invoices_project_id_idx on public.invoices (project_id);

-- Conservative backfill: link only when the invoice's CRM lead maps to exactly one project
-- in the same organization. Anything ambiguous stays unlinked for the studio to attach
-- from the Finance page, so no invoice is ever attached to the wrong couple's project.
update public.invoices i
set project_id = p.id
from public.projects p
where i.project_id is null
  and i.lead_id is not null
  and p.lead_id = i.lead_id
  and p.organization_id = i.organization_id
  and (
    select count(*)
    from public.projects p2
    where p2.lead_id = i.lead_id
      and p2.organization_id = i.organization_id
  ) = 1;

commit;
