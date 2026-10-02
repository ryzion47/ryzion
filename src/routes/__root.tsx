import { Analytics } from "@vercel/analytics/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  Outlet,
  Link,
  createRootRouteWithContext,
  useRouter,
  HeadContent,
  Scripts,
  type ErrorComponentProps,
} from "@tanstack/react-router";
import { useEffect, type ReactNode } from "react";

import appCss from "../styles.css?url";
import { reportError } from "../lib/error-reporting";
import { EnvBanner } from "../components/env-banner";
import { CookieConsentBanner } from "../components/ryzion/cookie-consent-banner";
import { Toaster } from "../components/ui/sonner";
import { ConfirmProvider } from "../components/ui/confirm";
import { getHostname, detectDomainContext } from "../lib/domain";
import { getRootDomain } from "../lib/env";
import { getRequestHost } from "../lib/auth.functions";

function NotFoundComponent() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4">
      <div className="max-w-md text-center">
        <h1 className="text-7xl font-bold text-foreground">404</h1>
        <h2 className="mt-4 text-xl font-semibold text-foreground">Page not found</h2>
        <p className="mt-2 text-sm text-muted-foreground">
          The page you're looking for doesn't exist or has been moved.
        </p>
        <div className="mt-6">
          <Link
            to="/"
            className="inline-flex items-center justify-center rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90"
          >
            Go home
          </Link>
        </div>
      </div>
    </div>
  );
}

function ErrorComponent({ error, reset }: ErrorComponentProps) {
  // The router's errorComponent now types `error` as `unknown` (it can be
  // anything thrown), so normalise to an Error before reading message/stack.
  const err = error instanceof Error ? error : new Error(String(error));
  console.error(err);
  const router = useRouter();
  useEffect(() => {
    reportError(err, { boundary: "tanstack_root_error_component" });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [error]);

  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4">
      <div className="max-w-xl text-center">
        <h1 className="text-xl font-semibold tracking-tight text-foreground">
          This page didn't load
        </h1>
        <p className="mt-2 text-sm text-muted-foreground">
          Something went wrong on our end. You can try refreshing or head back home.
        </p>

        {/* Debug details for troubleshooting */}
        <div className="mt-4 text-left bg-zinc-900 border border-zinc-800 rounded-lg p-3 text-xs font-mono text-rose-400 overflow-auto max-h-60">
          <p className="font-bold mb-1">Error: {err?.message || "Unknown error"}</p>
          <pre className="text-[10px] text-zinc-400 whitespace-pre-wrap">{err?.stack}</pre>
        </div>

        <div className="mt-6 flex flex-wrap justify-center gap-2">
          <button
            onClick={() => {
              router.invalidate();
              reset();
            }}
            className="inline-flex items-center justify-center rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90"
          >
            Try again
          </button>
          <a
            href="/"
            className="inline-flex items-center justify-center rounded-md border border-input bg-background px-4 py-2 text-sm font-medium text-foreground transition-colors hover:bg-accent"
          >
            Go home
          </a>
        </div>
      </div>
    </div>
  );
}

export const Route = createRootRouteWithContext<{ queryClient: QueryClient }>()({
  beforeLoad: async ({ location }) => {
    let host = "";
    if (typeof window !== "undefined") {
      host = window.location.host;
    } else {
      host = await getRequestHost();
    }
    return {
      host: host.split(":")[0],
      // Request path, captured here so head() can build a self-referencing
      // canonical + og:url. pathname excludes query/hash, which is exactly
      // what should be canonicalised.
      path: location.pathname,
    };
  },
  head: (match: any) => {
    const context = match.context;
    const host = context?.host || getHostname();
    const domainContext = detectDomainContext(host);

    // og:image must be absolute — crawlers do not resolve relative paths, and a
    // relative one silently yields no card at all. Prefer the real request host
    // so a link shared from dev previews dev.
    //
    // Deliberately NOT derived from `host` above: getHostname() falls back to
    // LEGACY_DEFAULT_BASE when VITE_BASE_DOMAIN is unset, which still resolves to
    // the retired ryzionos.com — that fallback put the old domain into og:image on
    // every unconfigured render. A stale card is not a visible failure, so it
    // would have gone unnoticed. Fall back to the canonical apex instead.
    const ogOrigin = context?.host ? `https://${context.host}` : `https://${getRootDomain()}`;
    // Self-referencing canonical + og:url from the real request host and path.
    const canonicalUrl = `${ogOrigin}${context?.path ?? "/"}`;

    let title = "Ryzion OS — AI-powered CRM & Event Management Platform";
    let description =
      "Ryzion OS is the AI-powered operating system for the event industry (weddings included) — photography studios, planners, venues, decorators, and caterers.";

    // Branch on the detected domain context (previously compared the context
    // OBJECT to these strings, so it never matched and every surface fell back
    // to the default marketing title).
    if (domainContext === "app") {
      title = "CRM Workspace · Ryzion OS";
      description =
        "Access your Ryzion OS CRM workspace to manage leads, invoices, calendars, and clients.";
    } else if (domainContext === "studio") {
      title = "Studio Dashboard · Ryzion OS";
      description =
        "Manage your photography or design studio with Ryzion OS's AI-powered dashboard.";
    } else if (domainContext === "client") {
      title = "Client Portal · Ryzion OS";
      description =
        "Access your studio client portal to view galleries, download photos/videos, sign contracts, and pay invoices.";
    } else if (domainContext === "invitation") {
      title = "Invitation Builder · Ryzion OS";
      description =
        "Design, build, and publish your custom digital event invitations and wedding websites.";
    } else if (domainContext === "docs") {
      title = "Documentation · Ryzion OS";
      description = "Read guide docs and developer API references for Ryzion OS.";
    } else if (domainContext === "status") {
      title = "System Status · Ryzion OS";
      description = "Check real-time uptime status and system response statistics for Ryzion OS.";
    } else if (domainContext === "event") {
      title = "Event Portal · Ryzion OS";
      description =
        "View custom event websites, RSVP details, guest directories, and seating layouts.";
    }

    return {
      meta: [
        { charSet: "utf-8" },
        { name: "viewport", content: "width=device-width, initial-scale=1" },
        { title },
        { name: "description", content: description },
        { name: "author", content: "Ryzion OS" },
        { property: "og:title", content: title },
        { property: "og:description", content: description },
        { property: "og:type", content: "website" },
        { property: "og:url", content: canonicalUrl },
        { property: "og:site_name", content: "Ryzion OS" },
        { property: "og:image", content: `${ogOrigin}/og.png` },
        { property: "og:image:width", content: "1200" },
        { property: "og:image:height", content: "630" },
        { property: "og:image:type", content: "image/png" },
        {
          property: "og:image:alt",
          content: "Ryzion OS — one platform for every event business",
        },
        // summary_large_image was already declared but had no image to show, so
        // every share rendered as a bare link.
        { name: "twitter:card", content: "summary_large_image" },
        { name: "twitter:title", content: title },
        { name: "twitter:description", content: description },
        { name: "twitter:image", content: `${ogOrigin}/og.png` },
        { name: "theme-color", content: "#4A5BE0" },
      ],
      links: [
        { rel: "canonical", href: canonicalUrl },
        { rel: "stylesheet", href: appCss },
        { rel: "icon", href: "/favicon.ico", sizes: "48x48 32x32 16x16" },
        { rel: "icon", href: "/favicon.svg", type: "image/svg+xml" },
        { rel: "apple-touch-icon", href: "/apple-touch-icon.png", sizes: "180x180" },
        { rel: "manifest", href: "/manifest.json" },
        { rel: "preconnect", href: "https://fonts.googleapis.com" },
        { rel: "preconnect", href: "https://fonts.gstatic.com", crossOrigin: "anonymous" },
        {
          rel: "stylesheet",
          href: "https://fonts.googleapis.com/css2?family=Inter:wght@300;400;500;600;700;800;900&family=Instrument+Serif:ital@0;1&display=swap",
        },
      ],
    };
  },
  shellComponent: RootShell,
  component: RootComponent,
  notFoundComponent: NotFoundComponent,
  errorComponent: ErrorComponent,
});

// Site-wide structured data. Kept to the apex origin so the graph is stable
// regardless of which host served the request, and deliberately free of any
// figures we can't stand behind (no invented price or rating).
function structuredData() {
  const origin = `https://${getRootDomain()}`;
  const graph = [
    {
      "@type": "Organization",
      "@id": `${origin}/#organization`,
      name: "Ryzion OS",
      url: origin,
      logo: `${origin}/icon-512.png`,
      description:
        "The event business operating system — one platform for wedding planners, photography studios, videographers, decorators, and event agencies.",
      sameAs: ["https://instagram.com/ryzionos", "https://youtube.com/@ryzionos"],
    },
    {
      "@type": "WebSite",
      "@id": `${origin}/#website`,
      name: "Ryzion OS",
      url: origin,
      publisher: { "@id": `${origin}/#organization` },
    },
    {
      "@type": "SoftwareApplication",
      name: "Ryzion OS",
      applicationCategory: "BusinessApplication",
      operatingSystem: "Web",
      url: origin,
      description:
        "Run your entire event business from one place: clients, proposals, invoices, invites, guest portals, galleries, calendar, and team.",
      publisher: { "@id": `${origin}/#organization` },
    },
  ];
  return JSON.stringify({ "@context": "https://schema.org", "@graph": graph });
}

function RootShell({ children }: { children: ReactNode }) {
  return (
    <html lang="en" className="dark" suppressHydrationWarning>
      <head>
        <HeadContent />
        <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: structuredData() }} />
      </head>
      <body>
        {children}
        <Scripts />
      </body>
    </html>
  );
}

function RootComponent() {
  const { queryClient } = Route.useRouteContext();

  return (
    <QueryClientProvider client={queryClient}>
      <ConfirmProvider>
        <EnvBanner />
        <Toaster position="bottom-right" theme="dark" />
        {/* Required: nested routes render here. Removing <Outlet /> breaks all child routes. */}
        <Outlet />
        {/* Root-level so the consent gate covers the marketing site, the workspace and
            every published event site alike — a banner mounted per-layout would miss
            exactly the public pages that strangers land on. Renders nothing until the
            client confirms no decision is on file. */}
        <CookieConsentBanner />
        {/* Vercel Web Analytics — cookieless, first-party (/_vercel/insights/*), a no-op off
            production so dev/preview record nothing. Needs no CSP allowance beyond 'self'. */}
        <Analytics />
      </ConfirmProvider>
    </QueryClientProvider>
  );
}
