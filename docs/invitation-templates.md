# Adding an invitation template

Invitation templates are **data, not code**. A template is one entry in `WEBSITE_TEMPLATES`, and
optionally one new colour/font theme in `THEME_PRESETS` — both in
[`src/lib/builder-types.ts`](../src/lib/builder-types.ts). The marketplace card, the builder, the
Invitation Pro "second website" picker and the published site all read from those two lists, so
nothing else needs to change.

Every template is available to both plans: **Invitation** (₹499, one website) and **Invitation
Pro** (₹899, two independent websites). Mark a template `isPremium: true` to badge it as a Pro
design.

---

## 1. Decide what it's for

Pick the event it's designed around. `eventType` must be a code from
[`src/lib/event-types.ts`](../src/lib/event-types.ts):

`WEDDING` · `ENGAGEMENT` · `NIKAH` · `BIRTHDAY` · `ANNIVERSARY` · `BABY_SHOWER` ·
`NAMING_CEREMONY` · `HOUSEWARMING` · `GRADUATION` · `FESTIVAL` · `CORPORATE` · `CUSTOM`

The marketplace groups its filter chips by event type, so a new type shows up as a new chip
automatically. (Need a type that doesn't exist yet? Add it to `EVENT_TYPE_CONFIGS` first — its
labels drive the builder's field names, e.g. "Birthday Person" rather than "Bride Name".)

## 2. Reuse a theme, or add one

A theme is the colours, fonts, button shape and background effect. Reusing an existing preset is
fine — two templates can share a theme and differ only in sections. To add one, append to
`THEME_PRESETS`:

```ts
"lotus-pink": {
  preset: "lotus-pink",            // must equal the key
  colors: {
    background: "#fff7f8",         // page
    surface: "#fbe7ea",            // cards
    text: "#3b1f26",               // body copy
    muted: "#7c5a62",              // secondary copy
    primary: "#b23a5a",            // names' accent, buttons, highlights
    accent: "#3f7c74",             // dates, eyebrows
  },
  fonts: { display: "Cormorant Garamond", body: "Poppins" },
  buttonStyle: "pill",             // "pill" | "rounded" | "sharp"
  effect: "petals",                // "none" | "petals" | "confetti" | "fireworks"
},
```

**Rules the test suite enforces** (`src/tests/invitation-templates.test.ts`) — it fails the build
otherwise:

| Check | Minimum |
|---|---|
| `text` on `background` | 4.5 : 1 contrast |
| `text` on `surface` | 4.5 : 1 contrast |
| `primary` on `background` | 3 : 1 contrast |
| `fonts.display` | one of `DISPLAY_FONTS` |
| `fonts.body` | one of `BODY_FONTS` |

Use any WCAG contrast checker (e.g. webaim.org/resources/contrastchecker) while picking colours.
Fonts load from Google Fonts automatically; to offer a new font, add it to `DISPLAY_FONTS` /
`BODY_FONTS` first so it also appears in the builder's font picker.

### Ornate (illustrated) themes

A theme can opt into the illustrated layer with `ornament` (`"floral-arch"` — roses, arched
title frame, hanging lanterns, hearts; `"marigold-toran"` — marigolds, toran garland, temple
bells, diamonds). Leave it out for the plain card look every other design uses. Add
`colors.metallic` (the gold of frames, lanterns and the "&"; ≥ 3 : 1 on the background, asserted
by the tests). All artwork is inline SVG in `src/components/ryzion-app/builder/ornaments.tsx`,
coloured only from the theme variables. With an ornament on, the hero gets the arched frame,
headings get a script face and an ornamental rule, and `EVENTS` becomes an illustrated timeline:
each item has a date badge, an illustration (`icon`, one of `EVENT_ICONS`; `"auto"` guesses from
the name) and `slots: [{ label, time }]` where `time` is free text ("10:12 AM to 10:56 AM",
"Baad Maghrib", "–"). Items saved with a single `time` still work. Customers can also switch the
ornament style on any theme from **Site settings → Ornaments**.

## 3. Add the template

Append to `WEBSITE_TEMPLATES`:

```ts
{
  id: "tpl-lotus-wedding",         // unique, kebab-case, "tpl-" prefix
  name: "Lotus Blush",             // shown on the card
  eventType: "WEDDING",
  themePreset: "lotus-pink",
  isPremium: true,                 // optional — Pro badge
  preview: {                       // card sample content only; never written into a site
    names: "Isha & Dev",
    motif: "❋ ❋ ❋",                 // a few typographic symbols, not emoji
    tagline: "Together with their families",
    date: "February 20, 2027",
    venue: "Taj Falaknuma · Hyderabad",
  },
  sectionTypes: [
    "HERO", "COUNTDOWN", "COUPLE", "EVENTS", "VENUE", "MAP",
    "GALLERY", "RSVP", "BLESSINGS", "FOOTER",
  ],
},
```

`sectionTypes` is the starting layout; the couple can add, remove and reorder sections in the
builder. The test suite requires it to **start with `HERO`, include `RSVP`, and end with
`FOOTER`**. Available sections:

| Section | What it is |
|---|---|
| `HERO` | Names, date and the opening moment |
| `COUNTDOWN` | Live timer to the event |
| `COUPLE` | Introduce the couple / hosts |
| `STORY` | How it all happened (timeline) |
| `PARENTS` | "With the blessings of" |
| `FAMILY` | Family members by side |
| `EVENTS` | Each function: name, date, time, venue, dress code |
| `SCHEDULE` | Day-by-day programme |
| `VENUE` | Where it happens |
| `MAP` | Embedded Google Map |
| `ACCOMMODATION` | Hotels for guests |
| `TRAVEL` | Getting there |
| `GALLERY` | Photo grid |
| `VIDEOS` | Films, teasers & reels |
| `RSVP` | Guest responses (feeds the Guests & RSVP tabs) |
| `GIFTS` | Registry links |
| `UPI_QR` | Digital blessings via UPI |
| `BLESSINGS` | Wishes wall |
| `FAQ` | Questions & answers |
| `CONTACT` | Phone numbers |
| `FOOTER` | Hashtag & closing note |

Pick sections that suit the event — a housewarming doesn't need `COUPLE`; a naming ceremony
suits `PARENTS` and `BLESSINGS`.

## 4. Check it

```bash
npx vitest run src/tests/invitation-templates.test.ts
```

Then look at it for real on dev: **Templates** (the card), **Preview in builder**, **Use this
design**, fill in a few fields, **Publish**, and open the live URL. On the published page every
unedited placeholder ("Enter Venue", "Hotel Name"…) is hidden automatically
(`src/lib/publish-document.ts`), so check it reads well with real content, and with sections left
empty.

## Things that are automatic

- **Placeholders never reach guests.** Section defaults are editor prompts; the published page
  strips them and hides sections that were never filled in.
- **Switching designs keeps content.** `applyTemplateToDocument` carries the couple's text, photos
  and settings across templates.
- **Invitation Pro.** Each of the two websites picks its own template independently.
- **Existing sites are unaffected.** A site stores its own copy of its theme, so editing a preset
  only changes sites created (or re-themed) afterwards.
