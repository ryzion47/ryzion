import { useEffect, useMemo, useRef, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import {
  LayoutTemplate,
  Check,
  Loader2,
  ExternalLink,
  Plus,
  Trash2,
  ArrowUp,
  ArrowDown,
  Images,
  User,
  Mail,
  Eye,
  EyeOff,
} from "lucide-react";
import { Globe } from "lucide-react";
import { Layout } from "./shell";
import {
  getMyPortfolio,
  checkPortfolioSlug,
  savePortfolio,
  setCustomDomain,
  verifyCustomDomain,
} from "@/lib/portfolio.functions";
import { listAlbums } from "@/lib/gallery.functions";
import { slugRejectionText, type SlugRejection } from "@/lib/portfolio-slug";

/* eslint-disable @typescript-eslint/no-explicit-any */

type Section = {
  id: string;
  title: string;
  kind: "gallery" | "about" | "contact";
  album_id?: string | null;
};

const uid = () => Math.random().toString(36).slice(2, 10);

/**
 * Studio Portfolio editor (/app/portfolio). Builds the public site rendered by
 * getPublicPortfolio: address (slug) with a live availability check, basics, about/contact,
 * and an ordered list of gallery sections each pointing at one of the studio's albums. Publish
 * requires a slug; a preview link opens the live page.
 */
export function PortfolioEditor() {
  const loadFn = useServerFn(getMyPortfolio);
  const checkSlugFn = useServerFn(checkPortfolioSlug);
  const saveFn = useServerFn(savePortfolio);
  const albumsFn = useServerFn(listAlbums);
  const setDomainFn = useServerFn(setCustomDomain);
  const verifyDomainFn = useServerFn(verifyCustomDomain);

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [albums, setAlbums] = useState<any[]>([]);

  const [slug, setSlug] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [tagline, setTagline] = useState("");
  const [aboutMd, setAboutMd] = useState("");
  const [contactEmail, setContactEmail] = useState("");
  const [contactPhone, setContactPhone] = useState("");
  const [socials, setSocials] = useState<Record<string, string>>({});
  const [sections, setSections] = useState<Section[]>([]);
  const [isPublished, setIsPublished] = useState(false);

  const [slugState, setSlugState] = useState<{
    checking: boolean;
    available: boolean | null;
    reason: SlugRejection | "taken" | null;
  }>({ checking: false, available: null, reason: null });

  // Custom domain (a studio's own domain, e.g. studio.com).
  const [customDomain, setCustomDomainInput] = useState("");
  const [domainVerified, setDomainVerified] = useState(false);
  const [domainDns, setDomainDns] = useState<{
    txtName: string;
    txtValue: string;
    cnameName: string;
    cnameTarget: string;
  } | null>(null);
  const [domainBusy, setDomainBusy] = useState(false);

  useEffect(() => {
    (async () => {
      try {
        const [res, albs] = await Promise.all([loadFn(), albumsFn()]);
        const site = (res as any).site;
        setSlug(site.slug ?? (res as any).suggestedSlug ?? "");
        setDisplayName(site.display_name ?? "");
        setTagline(site.tagline ?? "");
        setAboutMd(site.about_md ?? "");
        setContactEmail(site.contact_email ?? "");
        setContactPhone(site.contact_phone ?? "");
        setSocials(site.socials ?? {});
        setSections(Array.isArray(site.sections) ? site.sections : []);
        setIsPublished(!!site.is_published);
        setCustomDomainInput(site.custom_domain ?? "");
        setDomainVerified(!!site.custom_domain_verified);
        setAlbums(Array.isArray(albs) ? albs : []);
      } catch (err: any) {
        toast.error(err.message || "Could not load your portfolio.");
      } finally {
        setLoading(false);
      }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Debounced slug availability check.
  const slugTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => {
    if (!slug) {
      setSlugState({ checking: false, available: null, reason: null });
      return;
    }
    setSlugState((s) => ({ ...s, checking: true }));
    if (slugTimer.current) clearTimeout(slugTimer.current);
    slugTimer.current = setTimeout(async () => {
      try {
        const res: any = await checkSlugFn({ data: { slug } });
        setSlugState({ checking: false, available: res.available, reason: res.reason ?? null });
        // Keep the canonical (normalized) slug the server returned.
        if (res.slug && res.slug !== slug) setSlug(res.slug);
      } catch {
        setSlugState({ checking: false, available: null, reason: null });
      }
    }, 400);
    return () => {
      if (slugTimer.current) clearTimeout(slugTimer.current);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [slug]);

  const origin = typeof window !== "undefined" ? window.location.origin : "";
  const previewUrl = slug ? `${origin}/p/${slug}` : "";

  const albumById = useMemo(() => new Map(albums.map((a) => [a.id, a])), [albums]);

  const addSection = (kind: Section["kind"]) =>
    setSections((s) => [
      ...s,
      {
        id: uid(),
        kind,
        title: kind === "gallery" ? "" : kind === "about" ? "About" : "Get in touch",
        album_id: null,
      },
    ]);
  const removeSection = (id: string) => setSections((s) => s.filter((x) => x.id !== id));
  const moveSection = (id: string, dir: -1 | 1) =>
    setSections((s) => {
      const i = s.findIndex((x) => x.id === id);
      const j = i + dir;
      if (i < 0 || j < 0 || j >= s.length) return s;
      const next = [...s];
      [next[i], next[j]] = [next[j], next[i]];
      return next;
    });
  const patchSection = (id: string, patch: Partial<Section>) =>
    setSections((s) => s.map((x) => (x.id === id ? { ...x, ...patch } : x)));

  const save = async (publish?: boolean) => {
    const nextPublished = publish ?? isPublished;
    if (nextPublished && (!slug || slugState.available === false)) {
      toast.error("Choose an available site address before publishing.");
      return;
    }
    setSaving(true);
    try {
      const res: any = await saveFn({
        data: {
          slug: slug || null,
          displayName: displayName || null,
          tagline: tagline || null,
          aboutMd: aboutMd || null,
          contactEmail: contactEmail || null,
          contactPhone: contactPhone || null,
          socials,
          sections,
          isPublished: nextPublished,
        },
      });
      setIsPublished(!!res.site?.is_published);
      toast.success(publish === true ? "Portfolio published!" : "Saved.");
    } catch (err: any) {
      toast.error(err.message || "Could not save.");
    } finally {
      setSaving(false);
    }
  };

  const saveDomain = async () => {
    setDomainBusy(true);
    try {
      const res: any = await setDomainFn({ data: { domain: customDomain } });
      if (res.cleared) {
        setDomainDns(null);
        setDomainVerified(false);
        toast.success("Custom domain removed.");
      } else {
        setDomainDns(res.dns);
        setDomainVerified(false);
        toast.success("Domain saved — add the DNS records, then Verify.");
      }
    } catch (err: any) {
      toast.error(err.message || "Could not save the domain.");
    } finally {
      setDomainBusy(false);
    }
  };

  const verifyDomain = async () => {
    setDomainBusy(true);
    try {
      const res: any = await verifyDomainFn();
      if (res.verified) {
        setDomainVerified(true);
        toast.success("Domain verified! Your portfolio now serves on it.");
      } else {
        toast.error(
          res.reason === "no_record"
            ? "No TXT record found yet — DNS can take a few minutes to propagate."
            : "The TXT record doesn't match. Check the value and try again.",
        );
      }
    } catch (err: any) {
      toast.error(err.message || "Verification failed.");
    } finally {
      setDomainBusy(false);
    }
  };

  if (loading) {
    return (
      <Layout activePath="/app/portfolio" breadcrumb={["Studio", "Portfolio"]}>
        <div className="flex items-center gap-2 p-10 text-sm text-white/50">
          <Loader2 className="h-4 w-4 animate-spin" /> Loading your portfolio…
        </div>
      </Layout>
    );
  }

  const slugHint = slugState.checking
    ? "Checking…"
    : slugState.available === true
      ? "Available"
      : slugState.reason === "taken"
        ? "That address is taken."
        : slugState.reason
          ? slugRejectionText(slugState.reason as SlugRejection)
          : "";

  const inputCls =
    "w-full rounded-xl border border-white/10 bg-black/40 px-3 py-2.5 text-sm text-white placeholder-white/25 focus:border-[var(--op-brand)] focus:outline-none";
  const cardCls = "rounded-3xl border border-white/10 bg-white/[0.03] p-6 backdrop-blur-xl";

  return (
    <Layout activePath="/app/portfolio" breadcrumb={["Studio", "Portfolio"]}>
      <div className="mx-auto max-w-4xl space-y-6">
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="flex items-center gap-2 text-2xl font-bold">
              <LayoutTemplate className="h-6 w-6 text-[#a8bcff]" /> Portfolio Site
            </h1>
            <p className="mt-1 text-xs text-white/50">
              Your public business portfolio. Photos and videos, free to view and download.
            </p>
          </div>
          <div className="flex items-center gap-2">
            {previewUrl && (
              <a
                href={previewUrl}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1.5 rounded-xl border border-white/10 bg-white/5 px-3 py-2 text-xs font-semibold text-white/70 hover:text-white"
              >
                <ExternalLink className="h-3.5 w-3.5" /> Preview
              </a>
            )}
            <button
              onClick={() => save(!isPublished)}
              disabled={saving}
              className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-semibold transition disabled:opacity-50 ${
                isPublished
                  ? "border-amber-500/40 bg-amber-500/15 text-amber-200"
                  : "border-emerald-500/40 bg-emerald-500/15 text-emerald-200"
              }`}
            >
              {isPublished ? (
                <>
                  <EyeOff className="h-3.5 w-3.5" /> Unpublish
                </>
              ) : (
                <>
                  <Eye className="h-3.5 w-3.5" /> Publish
                </>
              )}
            </button>
            <button
              onClick={() => save()}
              disabled={saving}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--op-brand)] px-4 py-2 text-xs font-bold text-white transition hover:opacity-90 disabled:opacity-50"
            >
              {saving ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Check className="h-3.5 w-3.5" />
              )}{" "}
              Save
            </button>
          </div>
        </div>

        {isPublished && (
          <div className="rounded-2xl border border-emerald-500/20 bg-emerald-500/[0.06] px-4 py-2.5 text-xs text-emerald-300">
            Live at{" "}
            <a href={previewUrl} target="_blank" rel="noreferrer" className="font-mono underline">
              {previewUrl}
            </a>
          </div>
        )}

        {/* Address */}
        <div className={cardCls}>
          <label className="mb-1.5 block text-xs font-semibold text-white/70">Site address</label>
          <div className="flex items-center gap-2">
            <span className="text-sm text-white/30">ryzionos.com/p/</span>
            <input
              value={slug}
              onChange={(e) => setSlug(e.target.value.toLowerCase())}
              placeholder="your-studio-name"
              className={`${inputCls} font-mono`}
            />
          </div>
          {slug && (
            <p
              className={`mt-1.5 text-[11px] ${
                slugState.available === true
                  ? "text-emerald-400"
                  : slugState.checking
                    ? "text-white/40"
                    : "text-amber-400"
              }`}
            >
              {slugHint}
            </p>
          )}
          <p className="mt-1 text-[10px] text-white/30">
            Lowercase letters, numbers and hyphens. This becomes your public web address.
          </p>
        </div>

        {/* Custom domain */}
        <div className={cardCls}>
          <div className="mb-1.5 flex items-center gap-2">
            <Globe className="h-4 w-4 text-white/50" />
            <label className="text-xs font-semibold text-white/70">Custom domain</label>
            {domainVerified && (
              <span className="rounded-full bg-emerald-500/15 px-2 py-0.5 text-[10px] font-bold text-emerald-300">
                Verified
              </span>
            )}
          </div>
          <p className="mb-3 text-[10px] text-white/30">
            Use your own domain (e.g. yourstudio.com) instead of a ryzionos.com address. Optional.
          </p>
          <div className="flex gap-2">
            <input
              value={customDomain}
              onChange={(e) => setCustomDomainInput(e.target.value)}
              placeholder="yourstudio.com"
              className={`${inputCls} font-mono`}
            />
            <button
              onClick={saveDomain}
              disabled={domainBusy}
              className="shrink-0 rounded-xl border border-white/10 bg-white/5 px-3 py-2 text-xs font-semibold text-white/70 hover:text-white disabled:opacity-50"
            >
              Save domain
            </button>
          </div>

          {domainDns && !domainVerified && (
            <div className="mt-3 space-y-2 rounded-2xl border border-white/10 bg-black/30 p-4 text-[11px]">
              <p className="text-white/60">
                Add these two records at your DNS provider, then click Verify:
              </p>
              <div className="space-y-2 font-mono text-[10px] text-white/70">
                <div className="rounded-lg bg-white/5 p-2">
                  <span className="text-white/40">TXT</span> {domainDns.txtName} ={" "}
                  <span className="text-emerald-300">{domainDns.txtValue}</span>
                </div>
                <div className="rounded-lg bg-white/5 p-2">
                  <span className="text-white/40">CNAME</span> {domainDns.cnameName} →{" "}
                  <span className="text-emerald-300">{domainDns.cnameTarget}</span>
                </div>
              </div>
              <button
                onClick={verifyDomain}
                disabled={domainBusy}
                className="mt-1 inline-flex items-center gap-1.5 rounded-lg bg-[var(--op-brand)] px-3 py-1.5 text-[11px] font-bold text-white hover:opacity-90 disabled:opacity-50"
              >
                {domainBusy ? <Loader2 className="h-3 w-3 animate-spin" /> : null} Verify domain
              </button>
            </div>
          )}
          {customDomain && !domainDns && !domainVerified && (
            <button
              onClick={verifyDomain}
              disabled={domainBusy}
              className="mt-3 inline-flex items-center gap-1.5 rounded-lg border border-white/10 bg-white/5 px-3 py-1.5 text-[11px] font-semibold text-white/70 hover:text-white disabled:opacity-50"
            >
              {domainBusy ? <Loader2 className="h-3 w-3 animate-spin" /> : null} Verify domain
            </button>
          )}
        </div>

        {/* Basics */}
        <div className={`${cardCls} space-y-4`}>
          <h2 className="text-sm font-semibold text-white/80">Basics</h2>
          <div>
            <label className="mb-1 block text-[11px] text-white/40">Display name</label>
            <input
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              placeholder="Anjali Photography"
              className={inputCls}
            />
          </div>
          <div>
            <label className="mb-1 block text-[11px] text-white/40">Tagline</label>
            <input
              value={tagline}
              onChange={(e) => setTagline(e.target.value)}
              placeholder="Timeless wedding photography in Hyderabad"
              className={inputCls}
            />
          </div>
        </div>

        {/* About + Contact */}
        <div className={`${cardCls} space-y-4`}>
          <h2 className="text-sm font-semibold text-white/80">About & contact</h2>
          <div>
            <label className="mb-1 block text-[11px] text-white/40">About</label>
            <textarea
              value={aboutMd}
              onChange={(e) => setAboutMd(e.target.value)}
              rows={4}
              placeholder="A few lines about your studio…"
              className={inputCls}
            />
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-[11px] text-white/40">Contact email</label>
              <input
                value={contactEmail}
                onChange={(e) => setContactEmail(e.target.value)}
                placeholder="hello@studio.com"
                className={inputCls}
              />
            </div>
            <div>
              <label className="mb-1 block text-[11px] text-white/40">Contact phone</label>
              <input
                value={contactPhone}
                onChange={(e) => setContactPhone(e.target.value)}
                placeholder="+91 …"
                className={inputCls}
              />
            </div>
            <div>
              <label className="mb-1 block text-[11px] text-white/40">Instagram</label>
              <input
                value={socials.instagram ?? ""}
                onChange={(e) => setSocials((s) => ({ ...s, instagram: e.target.value }))}
                placeholder="https://instagram.com/…"
                className={inputCls}
              />
            </div>
            <div>
              <label className="mb-1 block text-[11px] text-white/40">Website</label>
              <input
                value={socials.website ?? ""}
                onChange={(e) => setSocials((s) => ({ ...s, website: e.target.value }))}
                placeholder="https://…"
                className={inputCls}
              />
            </div>
          </div>
        </div>

        {/* Sections */}
        <div className={`${cardCls} space-y-4`}>
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-white/80">Sections</h2>
            <div className="flex gap-2">
              <button
                onClick={() => addSection("gallery")}
                className="inline-flex items-center gap-1 rounded-lg border border-white/10 bg-white/5 px-2.5 py-1.5 text-[11px] font-semibold text-white/70 hover:text-white"
              >
                <Images className="h-3.5 w-3.5" /> Gallery
              </button>
              <button
                onClick={() => addSection("about")}
                className="inline-flex items-center gap-1 rounded-lg border border-white/10 bg-white/5 px-2.5 py-1.5 text-[11px] font-semibold text-white/70 hover:text-white"
              >
                <User className="h-3.5 w-3.5" /> About
              </button>
              <button
                onClick={() => addSection("contact")}
                className="inline-flex items-center gap-1 rounded-lg border border-white/10 bg-white/5 px-2.5 py-1.5 text-[11px] font-semibold text-white/70 hover:text-white"
              >
                <Mail className="h-3.5 w-3.5" /> Contact
              </button>
            </div>
          </div>

          {sections.length === 0 ? (
            <p className="py-8 text-center text-xs text-white/30">
              Add a Gallery section and pick one of your albums to show your work.
            </p>
          ) : (
            <div className="space-y-3">
              {sections.map((sec, idx) => (
                <div
                  key={sec.id}
                  className="rounded-2xl border border-white/10 bg-white/[0.02] p-4"
                >
                  <div className="mb-3 flex items-center justify-between gap-3">
                    <span className="inline-flex items-center gap-1.5 rounded-md bg-white/5 px-2 py-1 text-[10px] font-bold uppercase tracking-wider text-white/50">
                      {sec.kind === "gallery" ? (
                        <Images className="h-3 w-3" />
                      ) : sec.kind === "about" ? (
                        <User className="h-3 w-3" />
                      ) : (
                        <Mail className="h-3 w-3" />
                      )}
                      {sec.kind}
                    </span>
                    <div className="flex items-center gap-1">
                      <button
                        onClick={() => moveSection(sec.id, -1)}
                        disabled={idx === 0}
                        className="rounded-md p-1 text-white/40 hover:text-white disabled:opacity-20"
                      >
                        <ArrowUp className="h-3.5 w-3.5" />
                      </button>
                      <button
                        onClick={() => moveSection(sec.id, 1)}
                        disabled={idx === sections.length - 1}
                        className="rounded-md p-1 text-white/40 hover:text-white disabled:opacity-20"
                      >
                        <ArrowDown className="h-3.5 w-3.5" />
                      </button>
                      <button
                        onClick={() => removeSection(sec.id)}
                        className="rounded-md p-1 text-rose-400/70 hover:text-rose-400"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>

                  <div className="grid gap-3 sm:grid-cols-2">
                    <input
                      value={sec.title}
                      onChange={(e) => patchSection(sec.id, { title: e.target.value })}
                      placeholder="Section title (e.g. Featured Work)"
                      className={inputCls}
                    />
                    {sec.kind === "gallery" && (
                      <select
                        value={sec.album_id ?? ""}
                        onChange={(e) => patchSection(sec.id, { album_id: e.target.value || null })}
                        className={inputCls}
                      >
                        <option value="">Choose an album…</option>
                        {albums.map((a) => (
                          <option key={a.id} value={a.id}>
                            {a.name} ({a.count} photos)
                          </option>
                        ))}
                      </select>
                    )}
                  </div>
                  {sec.kind === "gallery" && sec.album_id && albumById.get(sec.album_id) && (
                    <p className="mt-2 text-[10px] text-white/30">
                      Shows all {albumById.get(sec.album_id).count} photos from “
                      {albumById.get(sec.album_id).name}”.
                    </p>
                  )}
                  {sec.kind === "about" && (
                    <p className="mt-2 text-[10px] text-white/30">
                      Shows your “About” text from the section above.
                    </p>
                  )}
                  {sec.kind === "contact" && (
                    <p className="mt-2 text-[10px] text-white/30">
                      Shows your email, phone and social links.
                    </p>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>

        {albums.length === 0 && (
          <p className="text-center text-xs text-white/30">
            You don’t have any photo albums yet. Upload photos in a project’s gallery first, then
            add a Gallery section here.
          </p>
        )}
      </div>
    </Layout>
  );
}
