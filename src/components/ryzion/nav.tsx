import { useEffect, useState } from "react";
import { motion, AnimatePresence } from "motion/react";
import { Menu, X } from "lucide-react";

const links = ["Platform", "Solutions", "Industries", "Pricing", "Resources", "Company"];

export function Nav() {
  const [scrolled, setScrolled] = useState(false);
  const [open, setOpen] = useState(false);

  useEffect(() => {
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
          <a href="#top" className="flex items-center gap-2 group">
            <div className="relative h-7 w-7 rounded-lg bg-black flex items-center justify-center overflow-hidden">
              <div className="absolute inset-0 bg-[conic-gradient(from_180deg_at_50%_50%,#5B7FFF_0deg,#a855f7_180deg,#5B7FFF_360deg)] opacity-70 blur-sm" />
              <span className="relative text-white text-[13px] font-black tracking-tighter">R</span>
            </div>
            <span className="text-[15px] font-semibold tracking-tight text-black dark:text-white">
              RYZION
            </span>
          </a>

          <nav className="hidden md:flex items-center gap-1">
            {links.map((l) => (
              <a
                key={l}
                href={l === "Pricing" ? "/pricing" : `/#${l.toLowerCase()}`}
                className="px-3 py-1.5 text-[13.5px] font-medium text-black/80 hover:text-black dark:text-white/80 dark:hover:text-white rounded-full hover:bg-black/5 dark:hover:bg-white/10 transition-colors"
              >
                {l}
              </a>
            ))}
          </nav>

          <div className="flex items-center gap-2">
            <a
              href="/login"
              className="inline-flex items-center justify-center px-4 py-2 text-[13.5px] font-semibold text-black dark:text-white bg-black/5 hover:bg-black/10 dark:bg-white/10 dark:hover:bg-white/20 border border-black/15 dark:border-white/20 rounded-full transition-all"
            >
              Login
            </a>
            <a
              href="/pricing"
              className="group relative inline-flex items-center gap-1.5 rounded-full bg-black dark:bg-white px-4 py-2 text-[13.5px] font-medium text-white dark:text-black shadow-[0_4px_20px_-4px_rgba(0,0,0,0.4)] dark:shadow-[0_4px_20px_-4px_rgba(255,255,255,0.2)] hover:shadow-[0_8px_30px_-6px_rgba(91,127,255,0.5)] transition-all"
            >
              <span className="absolute inset-0 rounded-full bg-gradient-to-r from-[#5B7FFF] to-[#a855f7] opacity-0 group-hover:opacity-100 transition-opacity" />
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
              {links.map((l) => (
                <a
                  key={l}
                  href={l === "Pricing" ? "/pricing" : `/#${l.toLowerCase()}`}
                  onClick={() => setOpen(false)}
                  className="block px-3 py-2.5 text-sm text-black/80 dark:text-white/80 hover:bg-black/5 dark:hover:bg-white/5 rounded-xl"
                >
                  {l}
                </a>
              ))}
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </motion.header>
  );
}
