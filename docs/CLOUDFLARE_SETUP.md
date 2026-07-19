# CLOUDFLARE_SETUP

## DNS zone

1. Cloudflare Dashboard → **Add site** → enter root domain.
2. Update nameservers at Cloudflare Registrar (if bought elsewhere, transfer or update NS).
3. Records:

| Type  | Name | Value                  | Proxy                                              |
| ----- | ---- | ---------------------- | -------------------------------------------------- |
| CNAME | app  | `cname.vercel-dns.com` | ⚠️ DNS-only until Vercel issues cert, then Proxied |
| CNAME | www  | `cname.vercel-dns.com` | Proxied                                            |

## SSL / TLS

- Mode: **Full (strict)**.
- Always Use HTTPS: **ON**.
- Automatic HTTPS Rewrites: **ON**.
- Minimum TLS: **1.2**.

## Speed

- **Brotli**: ON.
- **Auto Minify** (JS/CSS/HTML): OFF (Vercel already minifies).
- **Early Hints**: ON.
- **HTTP/3 (QUIC)**: ON.

## Caching — Cache Rules

| Rule          | Match                                                             | Action                                              |
| ------------- | ----------------------------------------------------------------- | --------------------------------------------------- |
| Static assets | `URI Path matches "^/assets/.*"`                                  | Cache eligible, Edge TTL 1 year, Browser TTL 1 year |
| Images        | `URI Path matches ".*\\.(png\|jpg\|jpeg\|webp\|avif\|svg\|ico)$"` | Cache eligible, Edge TTL 30 days                    |
| Fonts         | `URI Path matches ".*\\.(woff2)$"`                                | Cache eligible, Edge TTL 1 year                     |
| API bypass    | `URI Path starts with "/api/"`                                    | Bypass cache                                        |
| Auth bypass   | `URI Path starts with "/app/"` or `starts_with "/auth"`           | Bypass cache                                        |

## Security

- **WAF → Managed Rules**: Cloudflare Managed Ruleset ON.
- **Bot Fight Mode**: ON.
- **Rate limiting**: 100 req/min per IP on `/api/*`.
- Security headers already emitted by `vercel.json`.

## Page Rules (legacy — only if Cache Rules unavailable)

1. `*app.ryzion.com/api/*` → Cache Level: Bypass
2. `*app.ryzion.com/assets/*` → Edge Cache TTL: 1 month

## Verification

```bash
curl -I https://app.ryzion.com
# expect: server: cloudflare, cf-cache-status: HIT/DYNAMIC, strict-transport-security
```
