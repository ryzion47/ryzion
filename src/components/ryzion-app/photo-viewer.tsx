import { useEffect, useRef, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { ChevronLeft, ChevronRight, Download, FileText, Loader2, Star, X } from "lucide-react";
import { toast } from "sonner";
import { signAssetUrl, signAssetUrls } from "@/lib/gallery.functions";
import { useModalA11y } from "@/hooks/use-modal-a11y";
import { isPhotoFile, fileExtLabel } from "@/lib/storage/photo-kind";
import { picksOf } from "@/lib/photo-picks";

export type ViewerItem = {
  id: string;
  original_name?: string | null;
  mime?: string | null;
  starred?: boolean | null;
  bride_pick?: boolean | null;
  groom_pick?: boolean | null;
};

/**
 * Full-size viewer for the studio's own Gallery and project Photos. Tiles only had Star / Delete,
 * so a photographer couldn't check a frame at full size without opening the client portal
 * (QA 25 Dec, ISSUE-071). Shows the web preview (or a 1600px CDN resize while it's being made),
 * the grid thumbnail underneath while it loads, ← → and Esc, and the original on request.
 */
export function PhotoViewer({
  items,
  index,
  thumbUrls,
  total,
  onLoadMore,
  onIndex,
  onClose,
  showPicks = true,
}: {
  items: ViewerItem[];
  index: number;
  thumbUrls?: Record<string, string>;
  /** Every photo in the view, loaded or not ("2 / 120", not "2 / 40"). */
  total?: number;
  /** Loads the next page of photos; called when stepping past the last loaded one. */
  onLoadMore?: () => Promise<void>;
  onIndex: (next: number) => void;
  onClose: () => void;
  /** Say who picked the photo (bride, groom, both); off for a project without bride & groom picks. */
  showPicks?: boolean;
}) {
  const signMany = useServerFn(signAssetUrls);
  const signOne = useServerFn(signAssetUrl);
  const [previews, setPreviews] = useState<Record<string, string | null>>({});
  const requested = useRef<Set<string>>(new Set());
  const [loadedId, setLoadedId] = useState<string | null>(null);
  const [downloading, setDownloading] = useState(false);
  const { ref, dialogProps } = useModalA11y<HTMLDivElement>(true, onClose, {
    label: "Photo viewer",
    focusFirstField: false,
  });

  const count = items.length;
  const item = items[index];
  const shownTotal = Math.max(count, total ?? count);
  // More photos exist than are loaded: step into them instead of wrapping back to the first
  // (after photo 40 of 120 the arrow used to jump to photo 1, QA 26 Dec, ISSUE-082). A caller
  // that can load more but doesn't know the total passes onLoadMore alone.
  const hasMore = !!onLoadMore && (total === undefined || count < total);
  const counter =
    total === undefined && hasMore ? `${index + 1} / ${count}+` : `${index + 1} / ${shownTotal}`;
  const [loadingMore, setLoadingMore] = useState(false);
  const go = (delta: number) => {
    const next = index + delta;
    if (next >= count) {
      if (hasMore) {
        if (loadingMore) return;
        setLoadingMore(true);
        onLoadMore!()
          .then(() => onIndex(next))
          .catch(() => toast.error("Couldn't load more photos. Try again."))
          .finally(() => setLoadingMore(false));
        return;
      }
      if (count > 1) onIndex(0);
      return;
    }
    if (next < 0) {
      // Wrapping backwards would land on the last *loaded* photo, not the album's last.
      if (!hasMore && count > 1) onIndex(count - 1);
      return;
    }
    onIndex(next);
  };

  // Sign the open photo and its neighbours, once each.
  useEffect(() => {
    if (!item) return;
    const want = [item, items[(index + 1) % count], items[(index - 1 + count) % count]]
      .filter((a): a is ViewerItem => !!a && isPhotoFile(a.mime, a.original_name))
      .filter((a) => !requested.current.has(a.id));
    if (want.length === 0) return;
    for (const a of want) requested.current.add(a.id);
    signMany({
      data: {
        items: want.map((a) => ({ id: a.id, variant: "webp" as const })),
        ttl: 900,
        width: 1600,
      },
    })
      .then(({ urls }) => {
        setPreviews((prev) => {
          const next = { ...prev };
          for (const a of want) next[a.id] = urls[a.id] ?? null;
          return next;
        });
        // Warm the neighbours so ← → is instant.
        for (const a of want) {
          const href = urls[a.id];
          if (href && a.id !== item.id) new Image().src = href;
        }
      })
      .catch(() => {
        for (const a of want) requested.current.delete(a.id);
      });
  }, [item, index, count, items, signMany]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "ArrowRight") go(1);
      else if (e.key === "ArrowLeft") go(-1);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  if (!item) return null;
  const isPhoto = isPhotoFile(item.mime, item.original_name);
  const preview = previews[item.id];
  const thumb = thumbUrls?.[item.id];
  const signing = isPhoto && preview === undefined;

  const openOriginal = async () => {
    setDownloading(true);
    try {
      const { url } = await signOne({ data: { id: item.id, variant: "original", ttl: 300 } });
      if (!url) throw new Error("The original isn't available.");
      window.open(url, "_blank", "noopener,noreferrer");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Couldn't open the original");
    } finally {
      setDownloading(false);
    }
  };

  return (
    <div
      ref={ref}
      {...dialogProps}
      className="fixed inset-0 z-[60] flex flex-col bg-black/95 outline-none"
      onClick={onClose}
    >
      <div
        className="flex items-center justify-between gap-3 px-4 py-3 text-white/80"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex min-w-0 items-center gap-2 text-sm">
          {item.starred && (
            <Star
              className="h-4 w-4 shrink-0 fill-amber-400 text-amber-400"
              aria-label="Selected by the client"
            />
          )}
          {(() => {
            // Who picked it in the client portal (photo-picks.ts), when anyone did. Rows read
            // without the pick columns say nothing here; the star above already shows them.
            if (!showPicks) return null;
            if (item.bride_pick === undefined && item.groom_pick === undefined) return null;
            const p = picksOf(item);
            if (!p.bride && !p.groom) return null;
            return (
              <span className="shrink-0 rounded-full bg-white/10 px-2 py-0.5 text-[11px] text-white/80">
                {p.both ? "Bride & groom" : p.bride ? "Bride" : "Groom"}
              </span>
            );
          })()}
          <span className="truncate">{item.original_name || "Photo"}</span>
          <span className="shrink-0 text-xs text-white/40">{counter}</span>
          {loadingMore && <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin text-white/50" />}
        </div>
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => void openOriginal()}
            disabled={downloading}
            className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs hover:bg-white/10 disabled:opacity-50"
          >
            {downloading ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Download className="h-3.5 w-3.5" />
            )}
            Original
          </button>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close viewer"
            className="rounded-lg p-2 hover:bg-white/10"
          >
            <X className="h-5 w-5" />
          </button>
        </div>
      </div>

      <div className="relative flex min-h-0 flex-1 items-center justify-center px-4 pb-6 sm:px-16">
        {(count > 1 || hasMore) && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              go(-1);
            }}
            aria-label="Previous photo"
            className="absolute left-2 top-1/2 z-10 -translate-y-1/2 rounded-full bg-white/10 p-2 text-white hover:bg-white/20 sm:left-4"
          >
            <ChevronLeft className="h-5 w-5" />
          </button>
        )}

        <div
          className="relative flex h-full w-full items-center justify-center"
          onClick={(e) => e.stopPropagation()}
        >
          {!isPhoto ? (
            <div className="flex flex-col items-center gap-3 text-center text-white/60">
              <FileText className="h-12 w-12" />
              <p className="text-sm">
                {fileExtLabel(item.original_name)} file: this isn't a photo, so there's nothing to
                preview. Open the original or delete it from the folder.
              </p>
            </div>
          ) : preview ? (
            <>
              {thumb && loadedId !== item.id && (
                <img
                  src={thumb}
                  alt=""
                  aria-hidden
                  className="absolute max-h-full max-w-full object-contain blur-sm"
                />
              )}
              <img
                key={item.id}
                src={preview}
                alt={item.original_name ?? "Photo"}
                onLoad={() => setLoadedId(item.id)}
                className="relative max-h-full max-w-full object-contain"
              />
            </>
          ) : signing ? (
            thumb ? (
              <img
                src={thumb}
                alt=""
                aria-hidden
                className="max-h-full max-w-full object-contain blur-sm"
              />
            ) : (
              <Loader2 className="h-7 w-7 animate-spin text-white/40" aria-label="Loading photo" />
            )
          ) : (
            <div className="flex flex-col items-center gap-3 text-center text-white/60">
              <Loader2 className="h-7 w-7 animate-spin text-white/30" />
              <p className="text-sm">
                The preview for this photo is still being made (large files and camera RAW take a
                little longer). Open the original to see it now.
              </p>
            </div>
          )}
        </div>

        {(count > 1 || hasMore) && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              go(1);
            }}
            aria-label="Next photo"
            className="absolute right-2 top-1/2 z-10 -translate-y-1/2 rounded-full bg-white/10 p-2 text-white hover:bg-white/20 sm:right-4"
          >
            <ChevronRight className="h-5 w-5" />
          </button>
        )}
      </div>
    </div>
  );
}
