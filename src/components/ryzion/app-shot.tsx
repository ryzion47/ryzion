/**
 * A real product screenshot framed in a browser-style window — traffic-light dots plus an
 * optional address label — so the dark app captures sit cleanly on the light landing sections.
 * Replaces the hand-drawn mock UI that made the site read as an AI template.
 */
export function AppShot({
  src,
  label,
  alt,
  className = "",
}: {
  src: string;
  label?: string;
  alt: string;
  className?: string;
}) {
  return (
    <div
      className={`overflow-hidden rounded-xl border border-black/10 bg-[#0c0c12] shadow-[0_24px_60px_-30px_rgba(0,0,0,0.5)] ${className}`}
    >
      <div className="flex items-center gap-1.5 bg-[#14141b] px-3 py-2">
        <span className="h-2.5 w-2.5 rounded-full bg-white/15" />
        <span className="h-2.5 w-2.5 rounded-full bg-white/15" />
        <span className="h-2.5 w-2.5 rounded-full bg-white/15" />
        {label ? (
          <span className="ml-3 truncate font-mono text-[11px] text-white/40">{label}</span>
        ) : null}
      </div>
      <img src={src} alt={alt} loading="lazy" decoding="async" className="block w-full" />
    </div>
  );
}
