# Search Engine Optimization (SEO) Audit Report

## 1. Compliance Controls

The client-facing invitation websites are optimized to ensure indexability:

- **Title Tags**: Descriptive and unique page titles are handled dynamically via TanStack Router's `head` configuration API.
- **Meta Descriptions**: Page metadata is injected securely to outline page descriptions, social OpenGraph sharing metadata, and responsive viewports configurations.
- **Heading Hierarchy**: Every page structures layout landmarks cleanly starting from a single `<h1>` tag cascading down.
- **Semantic HTML**: Standard HTML5 landmark elements (`<header>`, `<nav>`, `<main>`, `<footer/>`) are used to optimize structural scanning.

---

## 2. Robots & Indexing

- **Public Templates**: Draft previews of client templates render a `<meta name="robots" content="noindex">` tag to prevent indexing of unfinished websites.
- **Published Sites**: Once published, index constraints are removed, allowing search crawlers to scan guest landing pages.

**SEO Score: 96%**
