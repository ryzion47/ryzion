import { useEffect, useState } from "react";
import {
  Download,
  X,
  ChevronLeft,
  ChevronRight,
  Mail,
  Phone,
  ImageIcon,
  PlayCircle,
} from "lucide-react";

/**
 * Public portfolio site render — the page a visitor sees at `<slug>.ryzionos.com` (or the
 * studio's custom domain, or `/p/<slug>`). Pure presentation over the payload from
 * getPublicPortfolio: a studio header, curated gallery/about/contact sections, a lightbox with
 * prev/next + keyboard nav, inline video, and FREE downloads (a signed original per asset).
 */

type PublicAsset = {
  id: string;
  name: string;
  url: string;
  downloadUrl: string;
  mime: string | null;
  isVideo: boolean;
  width: number | null;
  height: number | null;
};

type Section = {
  id: string;
  title?: string;
  kind: "gallery" | "about" | "contact";
  assets?: PublicAsset[];
};

export type PortfolioData = {
  site: {
    slug: string | null;
    displayName: string;
    tagline: string | null;
    aboutMd: string | null;
    contactEmail: string | null;
    contactPhone: string | null;
    socials: Record<string, string>;
    theme: Record<string, any>;
  };
  studio: { name: string; logoUrl: string | null };
  sections: Section[];
} | null;

export function PortfolioSite({ data }: { data: PortfolioData }) {
  // A whole-site lightbox indexed across the assets of ONE gallery at a time.
  const [lb, setLb] = useState<{ assets: PublicAsset[]; index: number } | null>(null);
  const current = lb ? (lb.assets[lb.index] ?? null) : null;
  const move = (delta: number) =>
    setLb((s) => (s ? { ...s, index: (s.index + delta + s.assets.length) % s.assets.length } : s));

  useEffect(() => {
    if (!lb) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setLb(null);
      else if (e.key === "ArrowRight") move(1);
      else if (e.key === "ArrowLeft") move(-1);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lb]);

  if (!data) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center bg-neutral-950 px-6 text-center text-white">
        <ImageIcon className="mb-4 h-10 w-10 text-white/20" />
        <h1 className="text-xl font-semibold">This portfolio isn’t available</h1>
        <p className="mt-1 text-sm text-white/40">
          The link may be wrong, or the site hasn’t been published yet.
        </p>
      </div>
    );
  }

  const accent =
    (typeof data.site.theme?.accent === "string" && data.site.theme.accent) || "#7f45da";

  return (
    <div className="min-h-screen bg-neutral-950 text-white">
      {/* Header */}
      <header className="border-b border-white/[0.06]">
        <div className="mx-auto flex max-w-6xl items-center gap-4 px-6 py-8 md:py-12">
          {data.studio.logoUrl ? (
            <img
              src={data.studio.logoUrl}
              alt={data.site.displayName}
              className="h-14 w-14 rounded-2xl object-contain"
            />
          ) : (
            <div
              className="flex h-14 w-14 items-center justify-center rounded-2xl text-lg font-bold text-black/80"
              style={{ background: accent }}
            >
              {data.site.displayName.charAt(0)}
            </div>
          )}
          <div>
            <h1 className="text-2xl font-bold tracking-tight md:text-3xl">
              {data.site.displayName}
            </h1>
            {data.site.tagline && <p className="mt-1 text-sm text-white/50">{data.site.tagline}</p>}
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-6 py-10 md:py-14">
        {data.sections.length === 0 && (
          <p className="py-20 text-center text-sm text-white/30">
            This portfolio doesn’t have any galleries yet.
          </p>
        )}

        {data.sections.map((section) => {
          if (section.kind === "about") {
            return (
              <section key={section.id} className="mb-14">
                {section.title && (
                  <h2 className="mb-4 text-lg font-semibold text-white/80">{section.title}</h2>
                )}
                <p className="max-w-3xl whitespace-pre-wrap text-sm leading-relaxed text-white/60">
                  {data.site.aboutMd}
                </p>
              </section>
            );
          }
          if (section.kind === "contact") {
            return (
              <section key={section.id} className="mb-14">
                <h2 className="mb-4 text-lg font-semibold text-white/80">
                  {section.title || "Get in touch"}
                </h2>
                <div className="flex flex-wrap gap-4 text-sm">
                  {data.site.contactEmail && (
                    <a
                      href={`mailto:${data.site.contactEmail}`}
                      className="inline-flex items-center gap-2 rounded-xl border border-white/10 bg-white/[0.03] px-4 py-2.5 text-white/70 hover:text-white"
                    >
                      <Mail className="h-4 w-4" /> {data.site.contactEmail}
                    </a>
                  )}
                  {data.site.contactPhone && (
                    <a
                      href={`tel:${data.site.contactPhone}`}
                      className="inline-flex items-center gap-2 rounded-xl border border-white/10 bg-white/[0.03] px-4 py-2.5 text-white/70 hover:text-white"
                    >
                      <Phone className="h-4 w-4" /> {data.site.contactPhone}
                    </a>
                  )}
                  {Object.entries(data.site.socials || {}).map(([k, v]) =>
                    v ? (
                      <a
                        key={k}
                        href={v}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-2 rounded-xl border border-white/10 bg-white/[0.03] px-4 py-2.5 capitalize text-white/70 hover:text-white"
                      >
                        {k}
                      </a>
                    ) : null,
                  )}
                </div>
              </section>
            );
          }
          // gallery
          const assets = section.assets ?? [];
          return (
            <section key={section.id} className="mb-14">
              {section.title && (
                <h2 className="mb-5 text-lg font-semibold text-white/80">{section.title}</h2>
              )}
              {assets.length === 0 ? (
                <p className="text-sm text-white/30">No photos in this gallery yet.</p>
              ) : (
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
                  {assets.map((a, idx) => (
                    <button
                      key={a.id}
                      onClick={() => setLb({ assets, index: idx })}
                      className="group relative aspect-square overflow-hidden rounded-2xl border border-white/5 bg-white/5 hover:border-white/20"
                    >
                      {a.url ? (
                        a.isVideo ? (
                          <>
                            <video
                              src={a.url}
                              className="h-full w-full object-cover"
                              muted
                              playsInline
                              preload="metadata"
                            />
                            <PlayCircle className="absolute inset-0 m-auto h-10 w-10 text-white/80 drop-shadow" />
                          </>
                        ) : (
                          <img
                            src={a.url}
                            alt={a.name}
                            loading="lazy"
                            className="h-full w-full object-cover transition-transform group-hover:scale-[1.03]"
                          />
                        )
                      ) : (
                        <div className="flex h-full w-full items-center justify-center text-white/20">
                          <ImageIcon className="h-6 w-6" />
                        </div>
                      )}
                    </button>
                  ))}
                </div>
              )}
            </section>
          );
        })}
      </main>

      <footer className="border-t border-white/[0.06] py-8 text-center text-[11px] text-white/25">
        {data.studio.name} · Powered by Ryzion OS
      </footer>

      {/* Lightbox */}
      {current && lb && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/95 backdrop-blur-sm"
          onClick={() => setLb(null)}
        >
          <button
            onClick={() => setLb(null)}
            title="Close (Esc)"
            className="absolute right-5 top-5 rounded-full bg-white/10 p-2 text-white hover:bg-white/20"
          >
            <X className="h-5 w-5" />
          </button>
          {lb.assets.length > 1 && (
            <button
              onClick={(e) => {
                e.stopPropagation();
                move(-1);
              }}
              className="absolute left-3 top-1/2 -translate-y-1/2 rounded-full bg-white/10 p-3 text-white hover:bg-white/20 md:left-6"
            >
              <ChevronLeft className="h-6 w-6" />
            </button>
          )}
          <div className="flex max-h-[92vh] max-w-[94vw] flex-col items-center gap-4">
            {current.isVideo ? (
              <video
                src={current.url}
                controls
                autoPlay
                onClick={(e) => e.stopPropagation()}
                className="max-h-[80vh] max-w-[94vw] rounded-xl"
              />
            ) : (
              <img
                src={current.url}
                alt={current.name}
                onClick={(e) => e.stopPropagation()}
                className="max-h-[80vh] max-w-[94vw] rounded-xl object-contain shadow-2xl"
              />
            )}
            <div
              className="flex items-center gap-4 text-sm text-white/70"
              onClick={(e) => e.stopPropagation()}
            >
              <span className="max-w-[40vw] truncate">{current.name}</span>
              <span className="text-white/30">
                {lb.index + 1} / {lb.assets.length}
              </span>
              {current.downloadUrl && (
                <a
                  href={current.downloadUrl}
                  download={current.name}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-white/10 px-3 py-1.5 text-xs font-semibold text-white hover:bg-white/20"
                >
                  <Download className="h-3.5 w-3.5" /> Download
                </a>
              )}
            </div>
          </div>
          {lb.assets.length > 1 && (
            <button
              onClick={(e) => {
                e.stopPropagation();
                move(1);
              }}
              className="absolute right-3 top-1/2 -translate-y-1/2 rounded-full bg-white/10 p-3 text-white hover:bg-white/20 md:right-6"
            >
              <ChevronRight className="h-6 w-6" />
            </button>
          )}
        </div>
      )}
    </div>
  );
}
