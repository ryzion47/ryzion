import { useEffect, useRef, useState } from "react";

/**
 * A gallery thumbnail that loads like Google Drive: it starts fetching ~a screen *before* it scrolls
 * into view (via IntersectionObserver with a large rootMargin), so by the time you reach it the
 * image is already there — no blank-then-pop while scrolling. A shimmer placeholder shows until the
 * image is decoded, then it fades in; once loaded it stays loaded.
 *
 * The parent must be a `relative` box with a defined size (e.g. `aspect-square`). Resilient: if the
 * thumbnail fails (404 / expired / not generated yet) it falls back to `fallbackSrc` (the full
 * original), then to a muted placeholder — never an endless shimmer.
 */
export function LazyImage({
  src,
  alt,
  className,
  fallbackSrc,
}: {
  src?: string;
  alt: string;
  /** Extra classes for the <img> (e.g. a hover zoom). */
  className?: string;
  /** Full-size original to try if the thumbnail fails to load. */
  fallbackSrc?: string;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [inRange, setInRange] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [failed, setFailed] = useState(false);
  const [currentSrc, setCurrentSrc] = useState<string | undefined>(src);

  // A tile is reused across folders/pages as its src changes; reset so the shimmer shows for the new
  // image instead of flashing the previous one.
  useEffect(() => {
    setLoaded(false);
    setFailed(false);
    setCurrentSrc(src);
  }, [src]);

  // Start loading ~800px before the tile enters the viewport so scrolling never reveals a blank
  // tile. Once it's in range we stop observing (and keep it loaded).
  useEffect(() => {
    if (inRange) return;
    const el = ref.current;
    if (!el) return;
    if (typeof IntersectionObserver === "undefined") {
      setInRange(true); // SSR / very old browsers: just load.
      return;
    }
    const io = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          setInRange(true);
          io.disconnect();
        }
      },
      { rootMargin: "800px" },
    );
    io.observe(el);
    return () => io.disconnect();
  }, [inRange]);

  const handleError = () => {
    // Thumb failed — try the full original once, then give up to a placeholder.
    if (fallbackSrc && currentSrc !== fallbackSrc) {
      setCurrentSrc(fallbackSrc);
      setLoaded(false);
    } else {
      setFailed(true);
    }
  };

  return (
    <div ref={ref} className="absolute inset-0">
      {!loaded && !failed && (
        <div className="absolute inset-0 animate-pulse bg-white/[0.06]" aria-hidden="true" />
      )}
      {failed && (
        <div className="absolute inset-0 flex items-center justify-center bg-white/[0.03] text-white/20">
          <svg
            xmlns="http://www.w3.org/2000/svg"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.5"
            className="h-6 w-6"
            aria-hidden="true"
          >
            <rect x="3" y="3" width="18" height="18" rx="2" />
            <circle cx="9" cy="9" r="1.5" />
            <path d="m21 15-5-5L5 21" />
          </svg>
        </div>
      )}
      {inRange && currentSrc && !failed && (
        <img
          src={currentSrc}
          alt={alt}
          decoding="async"
          onLoad={() => setLoaded(true)}
          onError={handleError}
          className={`absolute inset-0 h-full w-full object-cover transition duration-300 ${
            loaded ? "opacity-100" : "opacity-0"
          } ${className ?? ""}`}
        />
      )}
    </div>
  );
}
