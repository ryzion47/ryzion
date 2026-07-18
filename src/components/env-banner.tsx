import { useEffect, useState } from "react";
import { getAppEnv, type AppEnv } from "@/lib/env";

/**
 * Fixed top banner that shows DEV or STAGING labels so you never confuse
 * a testing tab with production. Hidden entirely in production.
 * Mounted once at the router root — safe to keep on every route.
 */
export function EnvBanner() {
  // Read env after mount to avoid SSR/CSR hydration mismatch when the value
  // differs between build-time and runtime injection.
  const [env, setEnv] = useState<AppEnv | null>(null);
  useEffect(() => {
    const e = getAppEnv();
    setEnv(e);
    if (e && e !== "production") {
      const prev = document.body.style.paddingTop;
      document.body.style.paddingTop = "24px";
      return () => {
        document.body.style.paddingTop = prev;
      };
    }
  }, []);

  if (!env || env === "production") return null;

  const isStaging = env === "staging";
  const label = isStaging ? "STAGING · Test data only" : "DEVELOPMENT · Not for real customers";
  const bg = isStaging ? "#f59e0b" : "#ef4444";

  return (
    <div
      role="status"
      aria-live="polite"
      style={{
        position: "fixed",
        top: 0,
        left: 0,
        right: 0,
        zIndex: 2147483647,
        background: bg,
        color: "#000",
        fontFamily:
          'ui-sans-serif, system-ui, -apple-system, "Segoe UI", Roboto, "Helvetica Neue", Arial',
        fontSize: 11,
        fontWeight: 700,
        letterSpacing: "0.08em",
        textTransform: "uppercase",
        textAlign: "center",
        padding: "4px 12px",
        boxShadow: "0 1px 0 rgba(0,0,0,0.15)",
        pointerEvents: "none",
      }}
    >
      {label}
    </div>
  );
}
