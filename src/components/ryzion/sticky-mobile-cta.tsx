import { useEffect, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { getContactEmail } from "@/lib/env";
import { track } from "@/lib/analytics";

/**
 * Persistent bottom call-to-action for mobile visitors on the marketing site.
 *
 * Mobile carries most landing traffic, and the hero CTA scrolls out of view immediately — this
 * keeps a "Start Free" tap one thumb away for the whole page. It is mobile-only (`md:hidden`) and
 * only appears AFTER the hero scrolls past (~520px), so it never doubles up with the hero's own
 * buttons on first paint. z-index sits below the cookie-consent banner (z-100) so the banner is
 * never obscured; once consent is decided the banner unmounts and this remains.
 */
export function StickyMobileCTA() {
  const [shown, setShown] = useState(false);

  useEffect(() => {
    const onScroll = () => setShown(window.scrollY > 520);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  return (
    <AnimatePresence>
      {shown && (
        <motion.div
          initial={{ y: 80, opacity: 0 }}
          animate={{ y: 0, opacity: 1 }}
          exit={{ y: 80, opacity: 0 }}
          transition={{ type: "spring", stiffness: 260, damping: 28 }}
          className="fixed inset-x-0 bottom-0 z-[90] border-t border-black/10 bg-white/95 px-4 pb-[calc(0.75rem+env(safe-area-inset-bottom))] pt-3 shadow-[0_-8px_24px_rgba(0,0,0,0.08)] backdrop-blur-md md:hidden"
        >
          <div className="flex items-center gap-3">
            <a
              href="/pricing"
              onClick={() => track("CTA Click", { location: "sticky_mobile", label: "start_free" })}
              className="flex-1 rounded-xl bg-gradient-to-r from-[#4A5BE0] to-[#7F45DA] py-3 text-center text-sm font-semibold text-white shadow-sm active:scale-[0.99]"
            >
              Start Free →
            </a>
            <a
              href={`mailto:${getContactEmail()}?subject=Demo%20request`}
              onClick={() => track("CTA Click", { location: "sticky_mobile", label: "book_demo" })}
              className="rounded-xl border border-black/10 px-4 py-3 text-sm font-medium text-black/70 active:scale-[0.99]"
            >
              Book a demo
            </a>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
