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
      className={`fixed top-0 inset-x-0 z-50 transition-all duration-500 ${
        scrolled ? "py-2" : "py-4"
      }`}
    >
      <div className="mx-auto max-w-7xl px-4 sm:px-6">
        <div
          className={`flex items-center justify-between rounded-full border transition-all duration-500 ${
            scrolled
              ? "border-black/10 bg-white/70 backdrop-blur-xl shadow-[0_8px_32px_-12px_rgba(0,0,0,0.12)]"
              : "border-transparent bg-transparent"
          } px-4 sm:px-5 py-2.5`}
        >
          <a href="#top" className="flex items-center gap-2 group">
            <div className="relative h-7 w-7 rounded-lg bg-black flex items-center justify-center overflow-hidden">
              <div className="absolute inset-0 bg-[conic-gradient(from_180deg_at_50%_50%,#5B7FFF_0deg,#a855f7_180deg,#5B7FFF_360deg)] opacity-70 blur-sm" />
              <span className="relative text-white text-[13px] font-black tracking-tighter">R</span>
            </div>
            <span className="text-[15px] font-semibold tracking-tight">RYZION</span>
          </a>

          <nav className="hidden md:flex items-center gap-1">
            {links.map((l) => (
              <a
                key={l}
                href={`#${l.toLowerCase()}`}
                className="px-3 py-1.5 text-[13.5px] text-black/70 hover:text-black rounded-full hover:bg-black/5 transition-colors"
              >
                {l}
              </a>
            ))}
            <a
              href="/app"
              className="ml-1 px-3 py-1.5 text-[13.5px] text-[#5B7FFF] hover:text-black rounded-full hover:bg-black/5 transition-colors"
            >
              Live demo →
            </a>
          </nav>

          <div className="flex items-center gap-2">
            <a
              href="#login"
              className="hidden sm:inline-flex px-3 py-1.5 text-[13.5px] text-black/70 hover:text-black transition-colors"
            >
              Login
            </a>
            <a
              href="#pricing"
              className="group relative inline-flex items-center gap-1.5 rounded-full bg-black px-4 py-2 text-[13.5px] font-medium text-white shadow-[0_4px_20px_-4px_rgba(0,0,0,0.4)] hover:shadow-[0_8px_30px_-6px_rgba(91,127,255,0.5)] transition-all"
            >
              <span className="absolute inset-0 rounded-full bg-gradient-to-r from-[#5B7FFF] to-[#a855f7] opacity-0 group-hover:opacity-100 transition-opacity" />
              <span className="relative">Start Free</span>
              <span className="relative">→</span>
            </a>
            <button
              onClick={() => setOpen(!open)}
              className="md:hidden h-9 w-9 grid place-items-center rounded-full hover:bg-black/5"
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
              className="md:hidden mt-2 rounded-3xl border border-black/10 bg-white/90 backdrop-blur-xl p-3"
            >
              {links.map((l) => (
                <a
                  key={l}
                  href={`#${l.toLowerCase()}`}
                  onClick={() => setOpen(false)}
                  className="block px-3 py-2.5 text-sm text-black/80 hover:bg-black/5 rounded-xl"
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
