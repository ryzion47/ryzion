"use client";

import { useEffect, useMemo, useRef } from "react";

/** Confetti rain — pure CSS, deterministic, GPU-friendly. */
export function Confetti({ count = 40 }: { count?: number }) {
  const pieces = useMemo(
    () =>
      Array.from({ length: count }, (_, i) => ({
        left: `${(i * 37) % 100}%`,
        delay: -((i * 11) % 9),
        duration: 6 + ((i * 7) % 6),
        size: 6 + ((i * 5) % 6),
        hue: (i * 47) % 360,
        spin: i % 2 ? 1 : -1,
      })),
    [count],
  );
  return (
    <div aria-hidden className="pointer-events-none fixed inset-0 z-10 overflow-hidden">
      {pieces.map((p, i) => (
        <span
          key={i}
          className="absolute top-[-5%] animate-confetti-fall"
          style={{
            left: p.left,
            width: p.size,
            height: p.size * 1.6,
            background: `hsl(${p.hue} 80% 60%)`,
            borderRadius: 2,
            animationDuration: `${p.duration}s`,
            animationDelay: `${p.delay}s`,
            ["--spin" as string]: `${p.spin * 540}deg`,
          }}
        />
      ))}
    </div>
  );
}

/** Occasional firework bursts on a fixed canvas overlay. */
export function Fireworks() {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    let raf = 0;
    let alive = true;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const resize = () => {
      canvas.width = canvas.offsetWidth * dpr;
      canvas.height = canvas.offsetHeight * dpr;
    };
    resize();
    window.addEventListener("resize", resize);

    interface Spark {
      x: number;
      y: number;
      vx: number;
      vy: number;
      life: number;
      hue: number;
    }
    let sparks: Spark[] = [];
    let nextBurst = 0;

    const burst = () => {
      const cx = canvas.width * (0.15 + Math.random() * 0.7);
      const cy = canvas.height * (0.12 + Math.random() * 0.35);
      const hue = Math.random() * 360;
      const n = 48;
      for (let i = 0; i < n; i++) {
        const a = (i / n) * Math.PI * 2;
        const speed = (1.5 + Math.random() * 2.5) * dpr;
        sparks.push({
          x: cx,
          y: cy,
          vx: Math.cos(a) * speed,
          vy: Math.sin(a) * speed,
          life: 1,
          hue,
        });
      }
    };

    const tick = (t: number) => {
      if (!alive) return;
      if (t > nextBurst) {
        burst();
        nextBurst = t + 1800 + Math.random() * 2600;
      }
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      sparks = sparks.filter((s) => s.life > 0.02);
      for (const s of sparks) {
        s.x += s.vx;
        s.y += s.vy;
        s.vy += 0.03 * dpr;
        s.vx *= 0.985;
        s.vy *= 0.985;
        s.life *= 0.965;
        ctx.globalAlpha = s.life;
        ctx.fillStyle = `hsl(${s.hue} 90% ${55 + s.life * 30}%)`;
        ctx.beginPath();
        ctx.arc(s.x, s.y, 1.6 * dpr * s.life + 0.4, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);

    return () => {
      alive = false;
      cancelAnimationFrame(raf);
      window.removeEventListener("resize", resize);
    };
  }, []);

  return (
    <canvas
      ref={ref}
      aria-hidden
      className="pointer-events-none fixed inset-0 z-10 h-full w-full"
    />
  );
}

/** Floating flower petals for guest celebration pages. Pure CSS, GPU-friendly. */
export function Petals({ count = 14 }: { count?: number }) {
  const petals = useMemo(
    () =>
      Array.from({ length: count }, (_, i) => ({
        left: `${(i * 71) % 100}%`,
        duration: 9 + ((i * 13) % 8),
        delay: -((i * 17) % 12),
        size: 10 + ((i * 7) % 12),
        hue: i % 3,
      })),
    [count],
  );

  const colors = ["bg-rose-300/70", "bg-amber-200/70", "bg-pink-200/70"];

  return (
    <div aria-hidden className="pointer-events-none fixed inset-0 overflow-hidden">
      {petals.map((p, i) => (
        <span
          key={i}
          className={`absolute animate-petal-fall rounded-full ${colors[p.hue]}`}
          style={{
            left: p.left,
            width: p.size,
            height: p.size * 0.75,
            borderRadius: "60% 40% 55% 45%",
            animationDuration: `${p.duration}s`,
            animationDelay: `${p.delay}s`,
          }}
        />
      ))}
    </div>
  );
}
