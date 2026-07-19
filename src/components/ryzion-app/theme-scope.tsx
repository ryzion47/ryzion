import { createContext, useContext, useEffect, useState, type ReactNode } from "react";

/**
 * OperatorThemeScope — Phase 0/1 foundation.
 *
 * Scopes operator design tokens + density state to the workspace (/app/*).
 * Marketing tokens (src/styles.css :root) are untouched outside this subtree.
 * Density is persisted to localStorage and applied via `data-density`, which
 * drives --op-density → --op-row-h / --op-control-h (see styles.css).
 */

export type Density = "compact" | "cozy" | "comfortable";

type Ctx = {
  density: Density;
  setDensity: (d: Density) => void;
};

const OperatorThemeContext = createContext<Ctx | null>(null);
const STORAGE_KEY = "ryzion.op.density";

export function useOperatorTheme() {
  const ctx = useContext(OperatorThemeContext);
  if (!ctx) throw new Error("useOperatorTheme must be used inside <OperatorThemeScope>");
  return ctx;
}

export function OperatorThemeScope({ children }: { children: ReactNode }) {
  const [density, setDensityState] = useState<Density>("cozy");

  // Hydrate from storage after mount to avoid SSR mismatch.
  useEffect(() => {
    const stored = typeof window !== "undefined" ? window.localStorage.getItem(STORAGE_KEY) : null;
    if (stored === "compact" || stored === "cozy" || stored === "comfortable") {
      setDensityState(stored);
    }
  }, []);

  const setDensity = (d: Density) => {
    setDensityState(d);
    try {
      window.localStorage.setItem(STORAGE_KEY, d);
    } catch {
      /* ignore */
    }
  };

  // styles.css only reads data-density="compact" and "comfortable".
  // "cozy" is the default (no attribute).
  const densityAttr = density === "cozy" ? undefined : density;

  return (
    <OperatorThemeContext.Provider value={{ density, setDensity }}>
      <div
        className="op-scope min-h-screen bg-[var(--op-bg)] text-[var(--op-fg)] antialiased"
        data-density={densityAttr}
      >
        {children}
      </div>
    </OperatorThemeContext.Provider>
  );
}
