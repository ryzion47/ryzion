# SEO — Ryzion Wedding Pages

## Public Wedding Pages

Each published wedding website at `ryzion.app/{slug}` includes:

### Meta Tags

```html
<title>{slug} — Wedding Invitation | Ryzion</title>
<meta name="description" content="View the wedding invitation for {slug}" />
<meta property="og:title" content="{slug} — Wedding Invitation" />
<meta property="og:description" content="View the wedding invitation for {slug}" />
<meta property="og:type" content="website" />
<meta name="twitter:card" content="summary_large_image" />
<meta name="robots" content="index, follow" />
```

### Canonical URLs

Public pages are served at root-level paths:

```
https://ryzion.app/asha-rohan
```

No `/i/` prefix is exposed to search engines.

### Draft Pages

Unpaid/unpublished pages display a "Coming Soon" screen and are not indexed:

- No content is leaked
- No search engine indexing of draft content

### Future Enhancements

- Schema.org JSON-LD structured data for wedding events
- Dynamic OpenGraph images generated from the template
- Sitemap.xml auto-generation for published pages
- Post-publish 301 redirects when changing slugs
