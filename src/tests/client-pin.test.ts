import { describe, it, expect } from "vitest";
import { generateClientPin, isWeakClientPin, pinsEqual, CLIENT_PIN_LENGTH } from "@/lib/client-pin";

/**
 * F2 — the client-portal PIN is the only lock on an unauthenticated, RLS-bypassing
 * gallery. These pin the three properties the fix relies on: generated PINs are strong
 * and well-distributed, weak PINs are recognised (so create/update/backfill re-key them),
 * and comparison is constant-time.
 */

describe("generateClientPin", () => {
  it("returns a 6-digit numeric string", () => {
    for (let i = 0; i < 200; i++) {
      const pin = generateClientPin();
      expect(pin).toMatch(/^\d{6}$/);
      expect(pin).toHaveLength(CLIENT_PIN_LENGTH);
    }
  });

  it("never generates a PIN its own strength check would reject", () => {
    for (let i = 0; i < 2000; i++) {
      expect(isWeakClientPin(generateClientPin())).toBe(false);
    }
  });

  it("does not collapse to a handful of values (sanity on entropy)", () => {
    const seen = new Set<string>();
    for (let i = 0; i < 500; i++) seen.add(generateClientPin());
    // 500 draws from 1,000,000 should almost never collide down to a small set.
    expect(seen.size).toBeGreaterThan(490);
  });
});

describe("isWeakClientPin", () => {
  it("flags the empty / too-short cases", () => {
    for (const p of [undefined, null, "", "1", "12", "123"]) {
      expect(isWeakClientPin(p)).toBe(true);
    }
  });

  it("flags the legacy default and single-digit repeats", () => {
    for (const p of ["0000", "000000", "1111", "999999", "5555"]) {
      expect(isWeakClientPin(p)).toBe(true);
    }
  });

  it("flags obvious sequences", () => {
    for (const p of ["1234", "123456", "4321", "654321"]) {
      expect(isWeakClientPin(p)).toBe(true);
    }
  });

  it("accepts a normal random-looking PIN", () => {
    for (const p of ["4728", "830194", "617", "9021"].filter((p) => p.length >= 4)) {
      expect(isWeakClientPin(p)).toBe(false);
    }
  });
});

describe("pinsEqual", () => {
  it("matches equal PINs and rejects unequal ones", () => {
    expect(pinsEqual("830194", "830194")).toBe(true);
    expect(pinsEqual("830194", "830195")).toBe(false);
    expect(pinsEqual("830194", "930194")).toBe(false); // first char differs
  });

  it("rejects on length difference without throwing", () => {
    expect(pinsEqual("1234", "123456")).toBe(false);
    expect(pinsEqual("", "0")).toBe(false);
    expect(pinsEqual(null, undefined)).toBe(true); // both empty
  });

  it("scans the full string regardless of where the mismatch is", () => {
    // Not a timing measurement — just asserts no early-return shortcut changes the result
    // whether the first or last digit differs.
    expect(pinsEqual("000000", "900000")).toBe(false);
    expect(pinsEqual("000000", "000009")).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// withServerPin — the create ("ensure") and update ("harden") notes guards.
// ---------------------------------------------------------------------------
import { withServerPin } from "@/lib/projects.functions";

const pinOf = (notes: string | null) => {
  if (!notes) return null;
  try {
    return JSON.parse(notes).client_pin ?? null;
  } catch {
    return null;
  }
};

describe("withServerPin — ensure (createProject)", () => {
  it("injects a strong PIN when the client sent the weak default", () => {
    const out = withServerPin(JSON.stringify({ client_pin: "0000", schedule: [] }), "ensure");
    const pin = pinOf(out);
    expect(isWeakClientPin(pin)).toBe(false);
    // other fields preserved
    expect(JSON.parse(out!).schedule).toEqual([]);
  });

  it("injects a PIN when none was sent, and for null / non-JSON notes", () => {
    expect(isWeakClientPin(pinOf(withServerPin(JSON.stringify({ a: 1 }), "ensure")))).toBe(false);
    expect(isWeakClientPin(pinOf(withServerPin(null, "ensure")))).toBe(false);
    expect(isWeakClientPin(pinOf(withServerPin("not json at all", "ensure")))).toBe(false);
  });

  it("keeps an already-strong client PIN unchanged", () => {
    const strong = "827680";
    expect(pinOf(withServerPin(JSON.stringify({ client_pin: strong }), "ensure"))).toBe(strong);
  });
});

describe("withServerPin — harden (updateProject)", () => {
  it("upgrades a weak PIN that is present", () => {
    const out = withServerPin(JSON.stringify({ client_pin: "1234", note: "x" }), "harden");
    expect(isWeakClientPin(pinOf(out))).toBe(false);
    expect(JSON.parse(out!).note).toBe("x");
  });

  it("does NOT rotate the PIN on an update that omits it", () => {
    // A rename/status edit sends notes without client_pin — the stored PIN must not change,
    // and withServerPin must return the input untouched so the DB write leaves it alone.
    const raw = JSON.stringify({ status: "Delivered" });
    expect(withServerPin(raw, "harden")).toBe(raw);
  });

  it("leaves a present strong PIN exactly as-is", () => {
    const raw = JSON.stringify({ client_pin: "274172", schedule: [1, 2] });
    expect(withServerPin(raw, "harden")).toBe(raw);
  });

  it("leaves non-JSON notes untouched", () => {
    expect(withServerPin("legacy freeform note", "harden")).toBe("legacy freeform note");
  });
});
