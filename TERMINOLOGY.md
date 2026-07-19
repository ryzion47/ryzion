# Terminology Migration — Wedding → Event

Ryzion is an event-industry OS. Wedding is one `event_type` among many.
This doc is the **single source of truth** for the rename. If a term
isn't listed here, don't rename it.

## 1. UI copy map

Applied everywhere except:

- Marketing site sections that specifically pitch weddings.
- Wedding-specific templates (invitation designs, checklist presets) —
  those keep their names because they _are_ wedding-specific.

| Old (Wedding)      | New (Event)        |
| ------------------ | ------------------ |
| Wedding            | Event              |
| Bride              | Primary Client     |
| Groom              | Secondary Client   |
| Wedding Date       | Event Date         |
| Wedding Gallery    | Event Gallery      |
| Wedding Website    | Event Website      |
| Wedding Invitation | Digital Invitation |
| Wedding Timeline   | Event Timeline     |
| Wedding Team       | Event Team         |
| Wedding Package    | Service Package    |
| Wedding Vendors    | Event Vendors      |
| Wedding Planner    | Event Planner      |
| Wedding CRM        | Event CRM          |
| Wedding Management | Event Management   |
| Wedding Client     | Client             |
| Wedding Lead       | Lead               |
| Wedding Booking    | Event Booking      |
| Wedding Contract   | Service Agreement  |
| Wedding Album      | Gallery Album      |
| Wedding Story      | Event Story        |
| Wedding Checklist  | Event Checklist    |
| Wedding Guests     | Guests             |
| Wedding Tasks      | Event Tasks        |
| Wedding Services   | Event Services     |
| Weddings/month     | Events/month       |
| Wedding volume     | Event volume       |

## 2. Event types (enum)

New Postgres enum `event_type_enum` with 25 values. `wedding` is the
default for every existing row.

```
wedding, birthday, corporate, conference, exhibition, concert, festival,
religious, sports, private_party, product_launch, award_ceremony,
fashion_show, workshop, seminar, networking, graduation, school, college,
baby_shower, anniversary, engagement, retirement, housewarming, custom
```

Every event-bearing table gets `event_type event_type_enum not null default 'wedding'`.

Tables affected: `projects`, `crm_leads`, `calendar_events`,
`wedding_invites` (renamed logically to "Event Invitations" in UI, table
name kept), `gallery_albums`, `builder_sites`.

## 3. Database column rename

Two-phase to keep zero downtime:

**Phase A (this migration)** — add generic columns, backfill, keep old
as aliases via generated columns.

| Table             | Old col        | New col                 |
| ----------------- | -------------- | ----------------------- |
| `projects`        | `wedding_date` | `event_date`            |
| `crm_leads`       | `wedding_date` | `event_date`            |
| `wedding_invites` | `bride_name`   | `primary_client_name`   |
| `wedding_invites` | `groom_name`   | `secondary_client_name` |
| `wedding_invites` | `wedding_date` | `event_date`            |
| `builder_sites`   | `wedding_date` | `event_date`            |

Old columns become `GENERATED ALWAYS AS (event_date) STORED` so existing
reads keep working.

**Phase B (later release)** — drop the old columns after the client
code stops reading them.

## 4. Route + component renames

| Old                          | New                | Reason                                      |
| ---------------------------- | ------------------ | ------------------------------------------- |
| `/app/invites`               | `/app/invitations` | remove wedding-only flavor; keep redirect   |
| `wedding-*` template folders | `event-*`          | only where wedding isn't the actual subject |

Component filenames stay as-is where they read naturally (`gallery.tsx`,
`crm.tsx`). Files with literal "wedding" in the name are renamed only if
they contain no wedding-specific logic.

## 5. Backward compatibility

- Wedding invitation templates: unchanged, listed under
  "Digital Invitations → Wedding" category.
- Wedding website builder sections: unchanged, listed under Event Types
  → Wedding.
- Existing rows: all backfilled to `event_type = 'wedding'`. No user
  action required.
- Existing wedding-only businesses see the same workflow with slightly
  more inclusive copy. No feature removed.
- Wedding-specific AI prompts continue to work; the AI copilot receives
  the `event_type` as context so it can adapt tone for corporate/birthday/etc.

## 6. Search & docs

`README.md` and marketing homepage tagline update from "wedding industry"
→ "event industry (including weddings)". Meta descriptions on
`__root.tsx` updated in the same slice.

## 7. What we deliberately do NOT rename

- `wedding_invites` table name (kept to avoid a destructive migration;
  UI label becomes "Event Invitations").
- Historical audit rows, invoice line items, PDF templates already sent
  to clients.
- Marketing customer testimonials that mention weddings.
