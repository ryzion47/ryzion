# Invoice & Quotation PDF Engine — Spec

**Status:** Plan (no code written yet)
**Date:** 2026-08-18
**Owner:** Riyaz

Generate branded PDFs for **quotations** and **invoices** with **jsPDF**, store them in
**Backblaze B2** under an `invoices/` module prefix, auto-produce them on **proposal signing**,
surface storage totals, and gate the automation to the **Growth plan**.

Decisions locked (2026-08-18):

1. **Server-side, shared renderer** — one jsPDF module in Node; automation and manual download
   share it.
2. **On signing, save both** — final signed quotation PDF _and_ the invoice PDF.
3. **Below Growth** — manual "Download PDF" works (server-generated, with logo); nothing is
   auto-saved to B2. Auto-save is the Growth upsell.

---

## 1. What already exists (build on it, not beside it)

| Concern              | Location                                                            | Notes                                                                                                                          |
| -------------------- | ------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------ |
| Quotations           | `crm_proposals` + `src/lib/proposals.functions.ts`                  | Full CRUD, versioning, public view                                                                                             |
| Signing hook         | `confirmProposalBooking()` — `src/lib/proposals.functions.ts:435`   | Sets `status=accepted`, `signed_at`, `signature_name`; creates project/calendar/invite. **Automation entry point.**            |
| Public proposal view | `src/routes/$studio_slug.proposal.$public_token.tsx`                | Where the client signs                                                                                                         |
| Invoices             | `invoices` table + `src/lib/finance.functions.ts`                   | `createInvoice` mints `INV-{year}-{0001}`                                                                                      |
| Invoice print page   | `src/routes/app.finance.invoices.$invoiceId.tsx:199`                | Currently `window.print()` — no jsPDF, no logo, no saved file                                                                  |
| B2 adapter           | `src/lib/storage-b2.server.ts`, `src/storage/provider.ts`           | `buildObjectKey()` comment already lists `"invoices"` as a module                                                              |
| Upload pipeline      | `src/lib/storage.functions.ts`                                      | `requestUploadUrl` → PUT → `finalizeUpload`; quota enforced; usage in `storage_usage_by_org` (`bytes_total`, `document_count`) |
| Owner logo           | `organizations.logo_url` = **B2 object key** (folder `branding`)    | Resolved by `src/lib/branding.functions.ts`                                                                                    |
| Growth gating        | `src/lib/pricing.config.ts` — `planMeetsMinimum(current, "GROWTH")` | `GROWTH` rank 3; used already in `settings.tsx`                                                                                |

**Not installed:** `jspdf`, `jspdf-autotable`. The only new dependency.

---

## 2. New dependency

Add to `package.json`:

- `jspdf`
- `jspdf-autotable` (line-item table)

Both run in Node, so the same renderer serves automation and manual download.

---

## 3. Shared PDF renderer — `src/lib/pdf/` (new)

- `document-templates.ts`
  - `renderQuotationPdf(data): Uint8Array` — logo, studio name/GSTIN, quote number, client
    block, line-item table, GST breakdown, totals, **signature block** (name + signed date) for
    signed copies.
  - `renderInvoicePdf(data): Uint8Array` — same header, invoice number, line items, GST, totals,
    **payment history**, balance due.
- `logo.ts` — sign a short-TTL GET on `organizations.logo_url`, fetch bytes, return a data URI
  for `doc.addImage()`. Falls back to studio name text when no logo set.

Both builders are pure (data in, bytes out) so they are trivially callable from any server fn.

---

## 4. Storage layout (B2, module `"invoices"`)

Reuse `buildObjectKey({ tenantId: orgId, module: "invoices", entity, entityId, filename })`:

- Quotation → `tenant/{orgId}/invoices/quotation/{proposalId}/QUO-{year}-{seq}.pdf`
- Invoice → `tenant/{orgId}/invoices/invoice/{invoiceId}/INV-{year}-{seq}.pdf`

New server fn `storeGeneratedPdf(orgId, objectKey, bytes)`:

1. Server-side PUT to B2 (not the client signed-URL flow — generation is server-side).
2. Insert a `storage_assets` row: `module:"invoices"`, `mime:"application/pdf"`, `bytes`,
   `entity`/`entity_id` set — so it counts in `storage_usage_by_org.document_count`.

---

## 5. Unique numbers

- Invoices: `INV-{year}-{0001}` already exists in `createInvoice`.
- Quotations: add `QUO-{year}-{0001}`, persisted on `crm_proposals` (new `quote_number` column —
  proposals currently have no human-facing number).

---

## 6. Migration (new columns)

- `crm_proposals`: `quote_number text`, `pdf_object_key text`, `pdf_generated_at timestamptz`.
- `invoices`: `pdf_object_key text`, `pdf_generated_at timestamptz`.

---

## 7. Automation wiring (Growth only)

Inside `confirmProposalBooking`, immediately after `status=accepted` is written:

1. Resolve org plan (context already available in the fn).
2. `if (planMeetsMinimum(plan, "GROWTH"))`:
   - Render **signed quotation PDF** (with signature name + date) → `storeGeneratedPdf` → save
     `crm_proposals.pdf_object_key`, `pdf_generated_at`.
   - Create the **invoice row** (signing already creates the project/budget) → render **invoice
     PDF** → `storeGeneratedPdf` → save `invoices.pdf_object_key`, `pdf_generated_at`.
3. Below Growth: skip both — signing still fully works, just no auto-saved artifacts.

Mirrors the existing graceful-degradation pattern in `sendInvoiceEmail`.

---

## 8. Manual download (all plans)

New server fns:

- `downloadInvoicePdf(invoiceId)` and `downloadQuotationPdf(proposalId)`:
  - If a stored `pdf_object_key` exists → return a short-TTL signed GET URL.
  - Else → generate on the fly, return bytes / signed URL (not stored below Growth).

UI: replace `window.print()` at `src/routes/app.finance.invoices.$invoiceId.tsx:199` with this
server call. Gives every plan a logo'd PDF the current print view lacks.

---

## 9. Storage totals surfacing

- `listStorageOverview` (`src/lib/storage.functions.ts`) already selects `module` and
  `document_count`. Add an **"Invoices & Quotations"** line — total bytes + doc count — by
  filtering `storage_assets` where `module='invoices'`.
- Show it on the Finance page and/or the Storage overview.

---

## 10. Build order

1. Add deps (`jspdf`, `jspdf-autotable`).
2. Migration: new columns on `crm_proposals` + `invoices`.
3. `src/lib/pdf/` renderer + logo helper.
4. `storeGeneratedPdf` server fn (B2 PUT + `storage_assets` row).
5. `QUO-` numbering on proposals.
6. Manual `downloadInvoicePdf` / `downloadQuotationPdf` + swap the print button.
7. Growth-gated auto-generate inside `confirmProposalBooking`.
8. Storage-total line in overview + Finance UI.

---

## 11. Open items / risks

- **jsPDF logo embedding** needs the logo as a data URI; verify B2 signed-GET fetch works in the
  server runtime (Node fetch is available).
- **`crm_proposals` has no `owner_id`** for finance scoping — invoice creation on signing uses the
  lead's `owner_id` (as the existing project-creation path already does).
- Confirm GST fields on the proposal (`gst_enabled`, `gst_rate`, `gst_amount`) map cleanly onto the
  invoice's `amount` / `tax_amount` split.
- Decide retention: regenerate-and-overwrite vs. version each PDF (proposals already version).
