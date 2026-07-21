# Template Engine — Ryzion

## Separation of Concerns

The Ryzion Template Engine decouples **Invitation Content** from **Template Design**.

```
+--------------------------------------------------------+
|                   INVITATION CONTENT                   |
| (Bride & Groom, story, venue, date, public URL, etc.)  |
+--------------------------------------------------------+
                           ↓ (Piped into)
+--------------------------------------------------------+
|                    TEMPLATE DESIGN                     |
|    (Typography, background gradients, borders, cards)  |
+--------------------------------------------------------+
```

- **Invitation Content**: Stored in `invitation_accounts` table columns (`bride_name`, `groom_name`, `event_date`, `story`, `venue_address`). Changing templates never deletes this content.
- **Template Design**: Determined by the `template_id` configuration column on the account (e.g. `'classic'`, `'royal'`, `'floral'`).

## Unified Renderer (`WeddingRenderer`)

A shared React component, `WeddingRenderer`, accepts the invitation fields and active `templateId`. It applies distinct tailwind styles to render:

### 1. Classic Minimalist (`classic`)

- **Styling**: Solid linen background (`#FBF9F6`), serif names, slate typography, minimal dividers.
- **Aesthetic**: Traditional, clean, clean slate.

### 2. Royal Gold (`royal`)

- **Styling**: Luxury dark amber/gold background gradient, metallic gold borders, scripts, card border styles.
- **Aesthetic**: Elegant, luxurious, royal.

### 3. Blossom Pink (`floral`)

- **Styling**: Pastel blossom watercolor gradient backgrounds, floral grid details, wine/burgundy colored typography.
- **Aesthetic**: Whimsical, floral, romantic.

## Countdown & Date Formatting

The engine automatically formats event dates (`toLocaleDateString`) and mounts a real-time countdown showing remaining Days, Hours, and Minutes using the `useCountdown` React hook.
