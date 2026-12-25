import { useEffect, useState } from "react";
import { motion, AnimatePresence } from "motion/react";
import { Menu, X } from "lucide-react";
import { RyzionLogo } from "@/components/brand/logo";

// Each of these resolves to a real section anchor or route. "Company" used to sit
// at the end pointing at /#company, an anchor that does not exist on the page.
const links = ["Platform", "Solutions", "Industries", "Pricing", "Resources"];

export function Nav() {
  const [scrolled, setScrolled] = useState(false);
  const [open, setOpen] = useState(false);
  // Resolved on the client so the active-page highlight matches the real route
  // (set after mount to avoid an SSR hydration mismatch).
  const [path, setPath] = useState("");

  useEffect(() => {
    setPath(window.location.pathname);
    const onScroll = () => setScrolled(window.scrollY > 12);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  return (
    <motion.header
      initial={{ y: -24, opacity: 0 }}
      animate={{ y: 0, opacity: 1 }}
      transition={{ duration: 0.6, ease: [0.22, 1, 0.36, 1] }}
      className={`sticky top-0 inset-x-0 z-50 transition-all duration-500 bg-gradient-to-b from-white via-white/80 to-transparent dark:from-[#050505] dark:via-[#050505]/80 dark:to-transparent ${
        scrolled ? "py-2" : "py-3"
      }`}
    >
      <div className="mx-auto max-w-7xl px-4 sm:px-6">
        <div
          className={`flex items-center justify-between rounded-full border transition-all duration-500 backdrop-blur-xl ${
            scrolled
              ? "border-black/15 bg-white/90 shadow-[0_12px_36px_-12px_rgba(0,0,0,0.15)] dark:border-white/15 dark:bg-black/85 dark:shadow-[0_12px_36px_-12px_rgba(0,0,0,0.6)]"
              : "border-black/10 bg-white/80 shadow-[0_8px_24px_-8px_rgba(0,0,0,0.08)] dark:border-white/10 dark:bg-black/75 dark:shadow-[0_8px_24px_-8px_rgba(0,0,0,0.4)]"
          } px-4 sm:px-5 py-2.5`}
        >
          {/* At 375px the logo ran into Login and "Start Free" wrapped (QA 25 Dec, ISSUE-075):
              phones get Login in the menu, and nothing in the bar wraps. */}
          <a
            href="#top"
            className="flex min-w-0 shrink items-center group"
            aria-label="Ryzion OS — home"
          >
            {/* The pill renders near-black, so the centre takes the deep pair. */}
            <RyzionLogo size={38} tone="dark" className="text-[#0A0B0F] dark:text-white" />
          </a>

          <nav className="hidden md:flex items-center gap-1">
            {links.map((l) => {
              const href = l === "Pricing" ? "/pricing" : `/#${l.toLowerCase()}`;
              const active = href === path;
              return (
                <a
                  key={l}
                  href={href}
                  aria-current={active ? "page" : undefined}
                  className={`px-3 py-1.5 text-[13.5px] font-medium rounded-full transition-colors ${
                    active
                      ? "text-black dark:text-white bg-black/5 dark:bg-white/10"
                      : "text-black/80 hover:text-black dark:text-white/80 dark:hover:text-white hover:bg-black/5 dark:hover:bg-white/10"
                  }`}
                >
                  {l}
                </a>
              );
            })}
          </nav>

          <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
            <a
              href="/login"
              className="hidden sm:inline-flex items-center justify-center whitespace-nowrap px-4 py-2 text-[13.5px] font-semibold text-black dark:text-white bg-black/5 hover:bg-black/10 dark:bg-white/10 dark:hover:bg-white/20 border border-black/15 dark:border-white/20 rounded-full transition-all"
            >
              Login
            </a>
            <a
              href="/pricing"
              className="group relative inline-flex items-center gap-1.5 whitespace-nowrap rounded-full bg-black dark:bg-white px-3 sm:px-4 py-2 text-[13px] sm:text-[13.5px] font-medium text-white dark:text-black shadow-[0_4px_20px_-4px_rgba(0,0,0,0.4)] dark:shadow-[0_4px_20px_-4px_rgba(255,255,255,0.2)] hover:shadow-[0_8px_30px_-6px_rgba(74,91,224,0.5)] transition-all"
            >
              <span className="absolute inset-0 rounded-full bg-gradient-to-r from-[#4A5BE0] to-[#7F45DA] opacity-0 group-hover:opacity-100 transition-opacity" />
              <span className="relative">Start Free</span>
              <span className="relative">→</span>
            </a>
            <button
              onClick={() => setOpen(!open)}
              className="md:hidden h-9 w-9 grid place-items-center rounded-full hover:bg-black/5 dark:hover:bg-white/10 text-black dark:text-white"
              aria-label="Menu"
            >
              {open ? <X className="h-4 w-4" /> : <Menu className="h-4 w-4" />}
            </button>
          </div>
        </div>

        <AnimatePresence>
          {open && (
            <motion.div
              initial={{ opacity: 0, y: -8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -8 }}
              className="md:hidden mt-2 rounded-3xl border border-black/10 bg-white/90 dark:border-white/10 dark:bg-black/90 backdrop-blur-xl p-3"
            >
              {links.map((l) => {
                const href = l === "Pricing" ? "/pricing" : `/#${l.toLowerCase()}`;
                const active = href === path;
                return (
                  <a
                    key={l}
                    href={href}
                    aria-current={active ? "page" : undefined}
                    onClick={() => setOpen(false)}
                    className={`block px-3 py-2.5 text-sm rounded-xl ${
                      active
                        ? "text-black dark:text-white bg-black/5 dark:bg-white/10"
                        : "text-black/80 dark:text-white/80 hover:bg-black/5 dark:hover:bg-white/5"
                    }`}
                  >
                    {l}
                  </a>
                );
              })}
              <a
                href="/login"
                onClick={() => setOpen(false)}
                className="sm:hidden mt-1 block rounded-xl border-t border-black/5 px-3 py-2.5 text-sm font-semibold text-black dark:border-white/10 dark:text-white"
              >
                Login
              </a>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </motion.header>
  );
}
