import { Sparkles } from "lucide-react";

/**
 * Shown on modules that are still design previews (mock data, no persistence).
 * Prevents "dead-end" perception during Phase 9 beta rollout.
 */
export function PreviewBanner({ note }: { note?: string }) {
  return (
    <div className="mb-4 flex items-center gap-2 rounded-xl border border-[var(--op-brand)]/30 bg-[var(--op-brand)]/[0.06] px-3 py-2 text-[11.5px] text-[#c9d3ff]">
      <Sparkles className="h-3.5 w-3.5 shrink-0 text-[var(--op-brand)]" />
      <span>
        <b className="text-white/90">Preview module.</b>{" "}
        {note ??
          "This surface is a design preview — actions are illustrative and won't persist yet."}
      </span>
    </div>
  );
}
