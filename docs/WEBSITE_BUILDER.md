# Website Builder — Ryzion

## Overview

The Website Builder is the primary design interface for B2C clients (Bride & Groom) to customize their wedding invitation website before publishing.

## Key Sections

### Website Identity Panel

A persistent configuration section at the top of the Builder that allows users to:

1. **Website Name** — The display title for their wedding website (e.g., "Asha & Rohan's Wedding")
2. **Public URL** — A human-friendly slug that resolves at `ryzion.app/{slug}` (e.g., `asha-rohan`)

#### URL Validation Rules

- Only lowercase `a-z`, digits `0-9`, and hyphens `-` are allowed
- Minimum 3 characters, maximum 50 characters
- Must start and end with a letter or number
- Reserved words are rejected (see [URL_ROUTING.md](./URL_ROUTING.md))
- Real-time availability checking with debounced server queries
- Automatic slug suggestions when a slug is taken

### Content Editor

- **Our Love Story** — Text area for the couple's story
- **Venue Location** — Address input for the wedding venue

### Live Preview

A mobile device frame showing a real-time preview of the wedding website with:

- Bride & Groom names
- Love story text
- Venue address
- Draft watermark overlay (for unpaid accounts)

## Watermark Behavior

| Status           | Watermark                                  |
| ---------------- | ------------------------------------------ |
| Unpaid (Draft)   | "DRAFT PREVIEW — Purchase ₹499 to Publish" |
| Paid (Published) | No watermark                               |

The watermark is a non-interactive overlay rendered inside the preview frame. It cannot be removed without purchasing a plan.

## Files

- Component: `src/components/ryzion-app/invitation-views.tsx` → `InvitationBuilder`
- Server functions: `src/lib/invitation.functions.ts`
- Route: `src/routes/invitations.builder.tsx`
