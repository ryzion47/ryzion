# Adding an invitation template

There are two ways to add a template:

- **No code — design it, then import it (recommended).** Build a website in the builder, turn it
  into a template in the Control Center, publish it. Move it between environments with
  Export/Import. See [the no-code path](#the-no-code-path-control-center) below.
- **In code.** One entry in `WEBSITE_TEMPLATES`, and optionally one new colour/font theme in
  `THEME_PRESETS` — both in [`src/lib/builder-types.ts`](../src/lib/builder-types.ts). Sections
  1–4 below.

Both kinds show up together in the marketplace, the builder's Templates tab and the Invitation Pro
"second website" picker. Plans: **Invitation** (₹499, one website) and **Invitation Pro** (₹899,
two independent websites). A template marked Premium can only be used by Invitation Pro.

---

## The no-code path (Control Center)

Needs migration `supabase/migrations/20261019150000_invitation_templates.sql` on the environment
(run it in the Supabase SQL editor; the Templates tab tells you if it's missing).

### 1. Design the website

Use a **site you own for this** (e.g. a test invitation account on dev) — not a customer's, since
its content becomes the template's sample content. In the builder:

- Pick the closest theme, then adjust colours, fonts, button style, effect and ornament.
- Add, order and fill the sections the way you want a customer to receive them. Write real-looking
  sample text (story, events, FAQ…): customers who pick the template **get this content** as a
  starting point.
- Keep the Hero first and the Footer last, and include an RSVP section.
- Upload photos through the builder (they go to Ryzion storage). Images linked from other websites
  are refused on import.

Names, date and venue don't matter — every customer's own values are filled into the Hero, Couple,
Countdown and Footer hashtag.

### 2. Turn it into a template

Control Center → **Templates** → **New from a website**. Enter the site's URL name (the part after
`invitation.ryzionos.com/`), a template name, event type (marketplace filter), Premium on/off, and
the marketplace card's sample text. It's checked (structure, readable colours, allowed fonts and
images) and saved as a **Draft** — invisible to customers.

### 3. Preview and publish

**Preview** shows the template full-screen with its sample content. **Publish** puts it in the
marketplace; **Unpublish** takes it out again (sites already using it keep working).

### 4. Move it to testing / production

**Export** downloads `custom-<name>.ryzion-template.json`. On the other environment: Control
Center → Templates → **Import file**, then Preview and Publish there. Photos keep pointing at the
storage they were uploaded to, so upload them on prod if dev storage may be cleaned up.

The file is plain JSON:

```json
{
  "format": "ryzion-invitation-template",
  "version": 1,
  "template": {
    "name": "Lotus Dawn",
    "eventType": "WEDDING",
    "isPremium": false,
    "preview": { "names": "…", "motif": "…", "tagline": "…", "date": "…", "venue": "…" },
    "theme": { "preset": "floral", "colors": { … }, "fonts": { … }, … },
    "sections": [ { "type": "HERO", "data": { … }, "style": { … }, … }, … ]
  }
}
```

You can hand-edit it (e.g. tweak a colour) and import it again; it goes through the same checks.
Format and checks live in [`src/lib/template-format.ts`](../src/lib/template-format.ts).

### What happens when a customer picks one

The template's layout and sample sections replace their design, but **nothing they wrote is
lost**: a section of the same type they've filled in keeps their content, and sections they wrote
that the template doesn't have are kept too. Untouched seeded sections are dropped.

A template that websites use can't be deleted (Premium pricing depends on it) — unpublish it.

---

## The code path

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
