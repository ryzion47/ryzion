import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
  type SyntheticEvent,
} from "react";
import { buildRows } from "@/lib/justified-rows";
import { cn } from "@/lib/utils";

/**
 * A justified photo gallery: rows of equal height where every photo keeps its own shape and the
 * row fills the width edge to edge — the layout photographers expect (Pixieset, Google Photos,
 * Flickr). It replaces grids that cropped every photo to a square, cutting off faces in portraits.
 *
 * Rows are built from the measured gallery width (see lib/justified-rows.ts): every full row fills
 * the width exactly and the last, partial row keeps the target height instead of being stretched.
 * Appending photos (infinite scroll) only changes the last rows.
 *
 * Shapes come from the server (`ratio`, see storage/aspect.ts). A photo without one yet is laid
 * out as 3:2 and measured once its image loads.
 */

/** Target row height in px for the gallery's width, per density. */
const TARGETS = {
  comfortable: (w: number) => (w < 640 ? 150 : w < 1024 ? 210 : 270),
  compact: (w: number) => (w < 640 ? 120 : w < 1024 ? 160 : 200),
} as const;

/** Panoramas and very tall crops are capped so a single photo can't distort a row. */
const MIN_RATIO = 0.5;
const MAX_RATIO = 2.6;
const DEFAULT_RATIO = 1.5;
const GAP = { sm: 6, md: 8 } as const;

export type JustifiedTileProps = {
  style: CSSProperties;
  onLoadCapture: (e: SyntheticEvent) => void;
};

export function JustifiedGrid<T extends { id: string; ratio?: number | null }>({
  items,
  renderTile,
  density = "comfortable",
  className,
}: {
  items: T[];
  /** Render one tile. Spread `tile` onto the tile's root element. */
  renderTile: (item: T, tile: JustifiedTileProps, index: number) => ReactNode;
  density?: keyof typeof TARGETS;
  className?: string;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);

  // Track the gallery's own width (not the window's), so it reflows with the layout around it.
  const useIsoLayoutEffect = typeof window === "undefined" ? useEffect : useLayoutEffect;
  useIsoLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    setWidth(el.clientWidth);
    const ro = new ResizeObserver(([entry]) => {
      const w = Math.floor(entry?.contentRect.width ?? 0);
      setWidth((prev) => (Math.abs(prev - w) >= 1 ? w : prev));
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // Shapes measured in the browser for photos the server didn't have a ratio for yet.
  const [measured, setMeasured] = useState<Record<string, number>>({});
  const measure = useCallback((id: string, e: SyntheticEvent) => {
    const img = e.target as HTMLImageElement;
    if (img?.tagName !== "IMG" || !img.naturalWidth || !img.naturalHeight) return;
    const r = img.naturalWidth / img.naturalHeight;
    setMeasured((m) => (m[id] ? m : { ...m, [id]: r }));
  }, []);

  const gap = width < 640 ? GAP.sm : GAP.md;
  const entries = items.map((item) => {
    const known = item.ratio ?? measured[item.id];
    return {
      item,
      known: Boolean(known),
      ratio: Math.min(MAX_RATIO, Math.max(MIN_RATIO, known ?? DEFAULT_RATIO)),
    };
  });
  const rows = width > 0 ? buildRows(entries, width, TARGETS[density](width), gap) : [];

  const tileProps = (
    entry: (typeof entries)[number],
    style: CSSProperties,
  ): JustifiedTileProps => ({
    style,
    onLoadCapture: (e) => {
      if (!entry.known) measure(entry.item.id, e);
    },
  });

  return (
    <div ref={ref} className={cn("flex w-full flex-col", className)} style={{ gap }}>
      {width === 0 ? (
        // Before the width is known (first paint): a simple wrap at a fixed height.
        <div className="flex flex-wrap gap-2">
          {entries.map((entry, index) =>
            renderTile(
              entry.item,
              tileProps(entry, { height: 200, width: 200 * entry.ratio, flexGrow: 1 }),
              index,
            ),
          )}
        </div>
      ) : (
        rows.map((row, r) => (
          <div key={r} className="flex" style={{ gap }}>
            {row.items.map(({ item, ratio, index }) =>
              renderTile(
                item,
                tileProps(entries[index]!, {
                  height: row.height,
                  width: row.height * ratio,
                  flexShrink: 0,
                }),
                index,
              ),
            )}
          </div>
        ))
      )}
    </div>
  );
}
