# URL Routing — Ryzion

## Overview

Ryzion uses TanStack Router (file-based routing). Routes are defined under `src/routes/`.

## Route Hierarchy

```
/                     → Landing page (index.tsx)
/login                → Authentication (login.tsx)
/signup               → Registration (signup.tsx)
/reset-password       → Password recovery
/accept-invite        → Organization invite acceptance
/app/*                → B2B Studio CRM (authenticated)
/invitations/*        → B2C Wedding Client dashboard (authenticated)
/{public_slug}        → Public wedding website ($public_slug.tsx)
/api/public/*         → Server API routes
```

## Public Wedding URLs

Wedding invitation websites are served at root-level human-friendly URLs:

```
https://ryzion.app/asha-rohan
https://ryzion.app/priya-vikram-2026
```

### Route Resolution Order

TanStack Router matches static routes before dynamic parameters. The `$public_slug.tsx` catch-all route only activates when no static route matches:

1. `/login` → `login.tsx` ✅ (static match)
2. `/invitations` → `invitations.tsx` ✅ (static match)
3. `/asha-rohan` → `$public_slug.tsx` ✅ (dynamic param)

### Slug Constraints

| Rule               | Value                                                                                                                                                                                                                                                              |
| ------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Allowed characters | `a-z`, `0-9`, `-`                                                                                                                                                                                                                                                  |
| Min length         | 3                                                                                                                                                                                                                                                                  |
| Max length         | 50                                                                                                                                                                                                                                                                 |
| Reserved words     | `admin`, `api`, `app`, `auth`, `billing`, `builder`, `calendar`, `dashboard`, `gallery`, `guest`, `help`, `invitations`, `login`, `logout`, `onboarding`, `privacy`, `publish`, `reset-password`, `settings`, `signup`, `storage`, `support`, `templates`, `terms` |

### Database Column

The `public_slug` column on `invitation_accounts` stores the human-friendly URL slug. It has a unique index for fast lookups.

### Legacy Fallback

The `$public_slug.tsx` route first checks `public_slug`, then falls back to the legacy `slug` field (UUID-based) for backwards compatibility with existing shared links.
