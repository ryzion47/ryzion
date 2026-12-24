import { createFileRoute, Link, notFound, redirect } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useQuery } from "@tanstack/react-query";
import { getPublicInvitation } from "@/lib/invitation.functions";
import { SiteShell } from "@/components/ryzion-app/builder/site-shell";
import { SectionList } from "@/components/ryzion-app/builder/section-renderer";
import {
  WEBSITE_TEMPLATES,
  instantiateTemplate,
  syncDocumentWithAccount,
} from "@/lib/builder-types";
import { Heart, ArrowRight } from "lucide-react";
import { getHostname, detectDomainContext, getDomainUrl, shouldUseSubdomains } from "../lib/domain";

export const Route = createFileRoute("/$public_slug")({
  beforeLoad: ({ params, context }) => {
    const host = getHostname(context?.host);
    const domainContext = detectDomainContext(host);

    if (shouldUseSubdomains(host) && domainContext === "marketing") {
      const eventUrl = getDomainUrl("event", host);
      if (typeof window !== "undefined") {
        window.location.href = `${eventUrl}/${params.public_slug}`;
      } else {
        throw redirect({ href: `${eventUrl}/${params.public_slug}` });
      }
    }
  },
  // Every unknown top-level path lands on this route (/about, a typo). Look the invitation up
  // before rendering, so a missing one is a real 404 page with a 404 status, not "Wedding Not
  // Found" served as 200 that search engines index (QA 24 Dec, ISSUE-029). A lookup that fails
  // (network, database) is not a 404: the page renders and retries as before.
  loader: async ({ params }) => {
    let account: unknown;
    try {
      account = await getPublicInvitation({ data: { slug: params.public_slug } });
    } catch {
      return { account: undefined };
    }
    if (!account) throw notFound();
    return { account };
  },
  notFoundComponent: PageNotFound,
  // No loader data means the loader threw notFound(): title the 404 as one, and keep it unindexed.
  head: ({ params, loaderData }) =>
    !loaderData
      ? {
          meta: [{ title: "Page not found · Ryzion OS" }, { name: "robots", content: "noindex" }],
        }
      : {
          meta: [
            { title: `${params.public_slug} — Wedding Invitation | Ryzion OS` },
            {
              name: "description",
              content: `View the wedding invitation for ${params.public_slug} — powered by Ryzion OS.`,
            },
            {
              property: "og:title",
              content: `${params.public_slug} — Wedding Invitation`,
            },
            {
              property: "og:description",
              content: `View the wedding invitation for ${params.public_slug} — powered by Ryzion OS.`,
            },
            { property: "og:type", content: "website" },
            { name: "twitter:card", content: "summary_large_image" },
            { name: "robots", content: "index, follow" },
          ],
        },
  component: PublicWeddingPage,
});

type InvitationAccount = {
  id: string;
  bride_name: string;
  groom_name: string;
  event_date: string;
  slug: string;
  status: string;
  payment_status: string;
  selected_plan: string | null;
  public_slug: string | null;
  website_name: string | null;
  slug_status: string | null;
  published_at: string | null;
  story?: string | null;
  venue_address?: string | null;
  template_id?: string | null;
  builder_document?: any;
};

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

function PublicWeddingPage() {
  const { public_slug } = Route.useParams();
  const fetchInvitation = useServerFn(getPublicInvitation);
  const loaded = Route.useLoaderData();

  const {
    data: rawAccount,
    isLoading,
    error,
  } = useQuery({
    queryKey: ["public-invitation", public_slug],
    queryFn: () => fetchInvitation({ data: { slug: public_slug } }),
    // The loader already read it; no second round trip on first paint.
    initialData: loaded?.account ?? undefined,
  });

  const account = rawAccount as InvitationAccount | null;

  if (isLoading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#0a0a0b]">
        <div className="animate-pulse flex flex-col items-center gap-4">
          <Heart className="h-10 w-10 text-rose-400 animate-bounce" />
          <p className="text-sm text-white/40">Loading wedding invitation…</p>
        </div>
      </div>
    );
  }

  if (error || !account) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#0a0a0b] px-4">
        <div className="max-w-md text-center">
          <h1 className="text-6xl font-bold text-white/10">404</h1>
          <h2 className="mt-4 text-xl font-semibold text-white">Wedding Not Found</h2>
          <p className="mt-2 text-sm text-white/40">
            This wedding invitation page doesn't exist or hasn't been published yet.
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

  // If not published and not paid — show draft notice
  const isPublished = account.status === "published";
  const isPaid = account.payment_status === "paid";

  if (!isPublished && !isPaid) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#0a0a0b] px-4">
        <div className="max-w-md text-center">
          <Heart className="h-8 w-8 text-rose-400/40 mx-auto" />
          <h2 className="mt-4 text-xl font-semibold text-white">Coming Soon</h2>
          <p className="mt-2 text-sm text-white/40">
            This wedding website is currently being designed and will be live soon!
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

  // Load and unwrap builder document details
  let doc = account.builder_document as any;
  if (!doc || !doc.sections || doc.sections.length === 0) {
    const tplId = account.template_id || "classic";
    const tpl = WEBSITE_TEMPLATES.find((t) => t.id === tplId) || WEBSITE_TEMPLATES[0];
    doc = instantiateTemplate(tpl!);
  }

  // Ensure user saved names (Bride, Groom, Event Date, Venue) are synced to doc HERO & COUPLE sections
  doc = syncDocumentWithAccount(doc, account);

  const docData = account.builder_document as any;
  const isGroomSlug = docData?.groom_slug && docData.groom_slug === public_slug;
  const isBrideSlug = docData?.bride_slug && docData.bride_slug === public_slug;
  const viewType = isGroomSlug ? "groom" : isBrideSlug ? "bride" : "combined";

  return (
    <SiteShell document={doc} className="min-h-dvh" viewType={viewType}>
      <main>
        <SectionList
          sections={doc.sections}
          theme={doc.theme}
          slug={public_slug}
          whiteLabelEnabled={doc.settings?.whiteLabelEnabled}
          viewType={viewType}
        />
      </main>
    </SiteShell>
  );
}
