import { useEffect, useState } from "react";

/**
 * A gallery thumbnail that loads like Google Drive: a shimmer placeholder shows immediately,
 * the image lazy-loads only when it scrolls near the viewport, and it fades in once decoded.
 *
 * The parent must be a `relative` box with a defined size (e.g. `aspect-square`) — the image and
 * the skeleton both fill it with `absolute inset-0`, so there is no layout shift as tiles load.
 */
export function LazyImage({
  src,
  alt,
  className,
}: {
  src?: string;
  alt: string;
  /** Extra classes for the <img> (e.g. a hover zoom). */
  className?: string;
}) {
  const [loaded, setLoaded] = useState(false);

  // A tile is reused across folders/pages as its src changes; reset so the shimmer shows again
  // for the new image instead of flashing the previous one.
  useEffect(() => {
    setLoaded(false);
  }, [src]);

  return (
    <>
      {(!src || !loaded) && (
        <div className="absolute inset-0 animate-pulse bg-white/[0.06]" aria-hidden="true" />
      )}
      {src && (
        <img
          src={src}
          alt={alt}
          loading="lazy"
          decoding="async"
          onLoad={() => setLoaded(true)}
          className={`absolute inset-0 h-full w-full object-cover transition duration-300 ${
            loaded ? "opacity-100" : "opacity-0"
          } ${className ?? ""}`}
        />
      )}
    </>
  );
}
