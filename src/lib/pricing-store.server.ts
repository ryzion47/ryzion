import fs from "fs";
import path from "path";

const DATA_DIR = path.resolve(process.cwd(), ".data");
const SETTINGS_FILE = path.join(DATA_DIR, "pricing-settings.json");

export interface LocalPricingSettings {
  offer: {
    code: string;
    banner_text: string;
    discount_percent: number;
    badge_label: string;
    countdown_end_at?: string;
    active: boolean;
  };
  cms: Record<string, any>;
}

const DEFAULT_SETTINGS: LocalPricingSettings = {
  offer: {
    code: "LAUNCH25",
    banner_text: "🎉 Exclusive Founder Special: Get 25% Off Lifetime Subscriptions",
    discount_percent: 25,
    badge_label: "FOUNDER LAUNCH",
    active: true,
  },
  cms: {},
};

export function getLocalPricingSettings(): LocalPricingSettings {
  try {
    if (!fs.existsSync(SETTINGS_FILE)) {
      return DEFAULT_SETTINGS;
    }
    const raw = fs.readFileSync(SETTINGS_FILE, "utf-8");
    const parsed = JSON.parse(raw);
    return {
      ...DEFAULT_SETTINGS,
      ...parsed,
      offer: {
        ...DEFAULT_SETTINGS.offer,
        ...(parsed.offer || {}),
      },
    };
  } catch (err) {
    return DEFAULT_SETTINGS;
  }
}

export function saveLocalPricingSettings(
  updater: (prev: LocalPricingSettings) => LocalPricingSettings,
): LocalPricingSettings {
  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    const current = getLocalPricingSettings();
    const updated = updater(current);
    fs.writeFileSync(SETTINGS_FILE, JSON.stringify(updated, null, 2), "utf-8");
    return updated;
  } catch (err) {
    console.error("Failed to save local pricing settings:", err);
    return getLocalPricingSettings();
  }
}
