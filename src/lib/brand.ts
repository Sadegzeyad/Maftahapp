/**
 * Central brand identity constants and pure normalization helpers for مفتاح الجمال.
 */

export const BRAND_NAME = "مفتاح الجمال";
export const BRAND_SHORT_NAME = "مفتاح الجمال";
export const BRAND_WORD = "مفتاح";
export const BRAND_SUBTITLE = "بوابتك الموثوقة لعالم الجمال";
export const BRAND_DESCRIPTION =
  "مفتاح الجمال — بوابتك الموثوقة لعالم الجمال. منتجات أصلية للعناية بالبشرة والشعر والمكياج والعطور مع توصيل سريع.";
export const BRAND_CONTACT_EMAIL_PLACEHOLDER = "admin@miftahbeauty.com";
export const DEFAULT_STORE_PHONE = "+967773828658";
export const DEFAULT_STORE_WHATSAPP = "967773828658";

/** Unified official executive color tokens (hex equivalents for manifests & meta tags). */
export const BRAND_THEME_COLOR_LIGHT = "#1F1B18";
export const BRAND_THEME_COLOR_DARK = "#121110";
export const BRAND_BG_COLOR_LIGHT = "#FCFBFA";
export const BRAND_BG_COLOR_DARK = "#121110";

const LEGACY_PHRASE_PATTERNS: ReadonlyArray<readonly [RegExp, string]> = [
  [/متجر\s+[إاأ]يهاب\s+ستور\s+للعناية\s+والتجميل/gi, BRAND_NAME],
  [/[إاأ]يهاب\s+ستور\s+للعناية\s+والتجميل/gi, BRAND_NAME],
  [/متجر\s+[إاأ]يهاب\s+ستور/gi, BRAND_NAME],
  [/نخبة\s+[إاأ]يهاب\s+ستور/gi, `نخبة ${BRAND_NAME}`],
  [/ولاء\s+[إاأ]يهاب\s+ستور/gi, `ولاء ${BRAND_NAME}`],
  [/[إاأ]يهاب\s+ستور/gi, BRAND_NAME],
  [/متجر\s+[إاأ]يهاب/gi, BRAND_NAME],
  [/[إاأ]يهاب/gi, BRAND_WORD],
  [/\bEhab\s+Store\b/gi, BRAND_NAME],
  [/\bEhab\b/gi, BRAND_WORD],
];

/**
 * Scrubs any legacy brand spelling (إيهاب / ايهاب / أيهاب / إيهاب ستور / Ehab / EHab)
 * from database-backed or cached strings and replaces it with the official brand identity.
 */
export function sanitizeBrandText(value: string | null | undefined): string {
  if (!value) return "";
  let out = value;
  for (const [pattern, replacement] of LEGACY_PHRASE_PATTERNS) {
    out = out.replace(pattern, replacement);
  }
  return out.trim();
}

export function resolveStoreName(raw?: string | null): string {
  const cleaned = sanitizeBrandText(raw);
  return cleaned || BRAND_NAME;
}

export function resolveStoreSubtitle(raw?: string | null): string {
  const cleaned = sanitizeBrandText(raw);
  return cleaned || BRAND_SUBTITLE;
}

const BRAND_TEXT_SETTING_FIELDS = [
  "store_name",
  "copyright_name",
  "hero_title",
  "hero_subtitle",
  "about",
  "about_content",
  "contact_content",
  "footer_text",
  "description",
  "seo_title",
  "seo_description",
  "seo_keywords",
] as const;

/**
 * Normalizes a store_settings payload (from live Supabase or offline cache)
 * so legacy brand names never leak into the UI.
 */
export function normalizeStoreSettings<T extends Record<string, unknown> | null | undefined>(
  settings: T,
): T {
  if (!settings || typeof settings !== "object") return settings;
  const next: Record<string, unknown> = { ...settings };

  for (const key of BRAND_TEXT_SETTING_FIELDS) {
    const val = next[key];
    if (typeof val === "string") {
      next[key] = sanitizeBrandText(val);
    }
  }

  if (next["watermark"] && typeof next["watermark"] === "object") {
    const wm = next["watermark"] as Record<string, unknown>;
    if (typeof wm["text"] === "string") {
      next["watermark"] = { ...wm, text: sanitizeBrandText(wm["text"]) };
    }
  }

  if (typeof next["phone"] === "string" && /780187409/.test(next["phone"])) {
    next["phone"] = DEFAULT_STORE_PHONE;
  }
  if (typeof next["whatsapp_number"] === "string" && /780187409/.test(next["whatsapp_number"])) {
    next["whatsapp_number"] = DEFAULT_STORE_WHATSAPP;
  }

  return next as T;
}
