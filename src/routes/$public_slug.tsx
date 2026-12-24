import { createFileRoute, Link, notFound, redirect } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useQuery } from "@tanstack/react-query";
import { getPublicInvitation, type PublicInvitationSite } from "@/lib/invitation.functions";
import { SiteShell } from "@/components/ryzion-app/builder/site-shell";
import { SectionList } from "@/components/ryzion-app/builder/section-renderer";
import { createDocumentForAccount, syncDocumentWithAccount } from "@/lib/builder-types";
import { toPublishedDocument } from "@/lib/publish-document";
import { Sparkles, ArrowRight } from "lucide-react";
import { getHostname, detectDomainContext, getDomainUrl, shouldUseSubdomains } from "../lib/domain";

export const Route = createFileRoute("/$public_slug")({
  beforeLoad: ({ params, context }) => {
    const host = getHostname(context?.host);
    const domainContext = detectDomainContext(host);

    // Invitation websites live at invitation.<domain>/<their-url>. A link on the bare marketing
    // domain is sent there. The invitation host itself (and the older event.<domain> links
    // already shared with guests) render the site directly.
    if (shouldUseSubdomains(host) && domainContext === "marketing") {
      const invitationUrl = getDomainUrl("invitation", host);
      if (typeof window !== "undefined") {
        window.location.href = `${invitationUrl}/${params.public_slug}`;
      } else {
        throw redirect({ href: `${invitationUrl}/${params.public_slug}` });
      }
    }
  },
  // Every unknown top-level path lands on this route (/about, a typo). Look the invitation up
  // before rendering, so a missing one is a real 404 page with a 404 status, not a "not found"
  // message served as 200 that search engines index (QA 24 Dec, ISSUE-029). A lookup that fails
  // (network, database) is not a 404: the page renders and retries as before.
  loader: async ({ params }) => {
    let site: PublicInvitationSite | null;
    try {
      site = await getPublicInvitation({ data: { slug: params.public_slug } });
    } catch {
      return { site: undefined };
    }
    if (!site) throw notFound();
    return { site };
  },
  notFoundComponent: PageNotFound,
  // Event-neutral: invitations are bought for weddings, birthdays, anniversaries and more.
  // No loader data means the loader threw notFound(): title the 404 as one, and keep it unindexed.
  head: ({ params, loaderData }) =>
    !loaderData
      ? {
          meta: [{ title: "Page not found · Ryzion OS" }, { name: "robots", content: "noindex" }],
        }
      : {
          meta: [
            { title: `${params.public_slug} — Invitation | Ryzion OS` },
            {
              name: "description",
              content: `You're invited — view the invitation for ${params.public_slug}, made with Ryzion OS.`,
            },
            { property: "og:title", content: `${params.public_slug} — You're invited` },
            {
              property: "og:description",
              content: `You're invited — view the invitation for ${params.public_slug}, made with Ryzion OS.`,
            },
            { property: "og:type", content: "website" },
            { name: "twitter:card", content: "summary_large_image" },
            { name: "robots", content: "index, follow" },
          ],
        },
  component: PublicInvitationPage,
});

/** A path that is neither an invitation nor an app page: worded for both kinds of visitor. */
function PageNotFound() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-[#0a0a0b] px-4">
      <div className="max-w-md text-center">
        <h1 className="text-6xl font-bold text-white/10">404</h1>
        <h2 className="mt-4 text-xl font-semibold text-white">Page not found</h2>
        <p className="mt-2 text-sm text-white/40">
          Check the address for a typo. If someone sent you an invitation link, ask them to share it
          again.
        </p>
        <div className="mt-6">
          <Link
            to="/"
            className="inline-flex items-center justify-center gap-2 rounded-xl bg-white px-5 py-2.5 text-sm font-medium text-black transition hover:bg-white/90"
          >
            Go to Ryzion OS <ArrowRight className="h-4 w-4" />
          </Link>
        </div>
      </div>
    </div>
  );
}

function PublicInvitationPage() {
  const { public_slug } = Route.useParams();
  const fetchInvitation = useServerFn(getPublicInvitation);
  const loaded = Route.useLoaderData();

  const { data, isLoading, error } = useQuery({
    queryKey: ["public-invitation", public_slug],
    queryFn: () => fetchInvitation({ data: { slug: public_slug } }),
    // The loader already read it; no second round trip on first paint.
    initialData: loaded?.site ?? undefined,
  });

  const site = data as PublicInvitationSite | null | undefined;

  if (isLoading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#0a0a0b]">
        <div className="flex animate-pulse flex-col items-center gap-4">
          <Sparkles className="h-8 w-8 text-white/40" />
          <p className="text-sm text-white/40">Loading invitation…</p>
        </div>
      </div>
    );
  }

  if (error || !site) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#0a0a0b] px-4">
        <div className="max-w-md text-center">
          <h1 className="text-6xl font-bold text-white/10">404</h1>
          <h2 className="mt-4 text-xl font-semibold text-white">Invitation not found</h2>
          <p className="mt-2 text-sm text-white/40">
            This invitation doesn't exist, or its link has changed.
          </p>
          <div className="mt-6">
            <Link
              to="/"
              className="inline-flex items-center justify-center gap-2 rounded-xl bg-white px-5 py-2.5 text-sm font-medium text-black transition hover:bg-white/90"
            >
              Go to Ryzion OS <ArrowRight className="h-4 w-4" />
            </Link>
          </div>
        </div>
      </div>
    );
  }

  if (!site.live) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#0a0a0b] px-4">
        <div className="max-w-md text-center">
          <Sparkles className="mx-auto h-8 w-8 text-white/30" />
          <h2 className="mt-4 text-xl font-semibold text-white">Coming soon</h2>
          <p className="mt-2 text-sm text-white/40">
            This invitation is still being put together and will be live soon.
          </p>
          <div className="mt-6">
            <Link
              to="/"
              className="inline-flex items-center gap-2 rounded-xl border border-white/10 px-5 py-2.5 text-sm font-medium text-white transition hover:bg-white/5"
            >
              Visit Ryzion OS
            </Link>
          </div>
        </div>
      </div>
    );
  }

  let doc = site.builder_document as any;
  if (!doc || !doc.sections || doc.sections.length === 0) {
    // Never saved: show what the builder opens with — the account's names on the default design
    // (getBuilderDocument). This used to fall back to WEBSITE_TEMPLATES[0], Royal Gold, a Premium
    // design, for any unknown template_id such as the old 'classic' — on a ₹499 site.
    doc = createDocumentForAccount(site);
  }

  // Website 1 is kept in step with the account's saved names, date and venue. Website 2 is an
  // independent site and shows exactly what was written for it.
  if (site.site === 1) doc = syncDocumentWithAccount(doc, site);

  // Guests never see editor prompts ("Enter Venue", "Hotel Name", sample schedules…).
  doc = toPublishedDocument(doc);

  return (
    <SiteShell document={doc} className="min-h-dvh">
      <main>
        <SectionList
          sections={doc.sections}
          theme={doc.theme}
          slug={public_slug}
          whiteLabelEnabled={doc.settings?.whiteLabelEnabled}
        />
      </main>
    </SiteShell>
  );
}
