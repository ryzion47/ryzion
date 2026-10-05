import { useEffect, useState } from "react";

/**
 * A gallery thumbnail that loads like Google Drive: a shimmer placeholder shows immediately,
 * the image lazy-loads only when it scrolls near the viewport, and it fades in once decoded.
 *
 * The parent must be a `relative` box with a defined size (e.g. `aspect-square`) — the image and
 * the skeleton both fill it with `absolute inset-0`, so there is no layout shift as tiles load.
 *
 * Resilient by design: if the thumbnail fails to load (404, expired token, derivative not generated
 * yet) it falls back to `fallbackSrc` (the full original) once, and if that also fails it shows a
 * muted placeholder — it NEVER leaves an endless shimmer, which was why tiles went permanently
 * blank after a refresh when a thumb URL 404'd.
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
  const [loaded, setLoaded] = useState(false);
  const [failed, setFailed] = useState(false);
  const [currentSrc, setCurrentSrc] = useState<string | undefined>(src);

  // A tile is reused across folders/pages as its src changes; reset so the shimmer shows again
  // for the new image instead of flashing the previous one.
  useEffect(() => {
    setLoaded(false);
    setFailed(false);
    setCurrentSrc(src);
  }, [src]);

  const handleError = () => {
    // Thumb failed — try the full original once, then give up to a placeholder rather than an
    // endless shimmer.
    if (fallbackSrc && currentSrc !== fallbackSrc) {
      setCurrentSrc(fallbackSrc);
      setLoaded(false);
    } else {
      setFailed(true);
    }
  };

  return (
    <>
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
      {currentSrc && !failed && (
        <img
          src={currentSrc}
          alt={alt}
          loading="lazy"
          decoding="async"
          onLoad={() => setLoaded(true)}
          onError={handleError}
          className={`absolute inset-0 h-full w-full object-cover transition duration-300 ${
            loaded ? "opacity-100" : "opacity-0"
          } ${className ?? ""}`}
        />
      )}
    </>
  );
}
