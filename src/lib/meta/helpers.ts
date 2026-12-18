/**
 * Pure, deterministic Meta integration helpers shared across Pixel, CAPI,
 * Catalog sync, XML feed generation, OAuth state management, and Ads creation.
 */

export const META_ZERO_DECIMAL_CURRENCIES = new Set([
  "BIF",
  "CLP",
  "DJF",
  "GNF",
  "JPY",
  "KMF",
  "KRW",
  "MGA",
  "PYG",
  "RWF",
  "UGX",
  "VND",
  "VUV",
  "XAF",
  "XOF",
  "XPF",
]);

/**
 * Canonical product identifier shared identically between:
 * - Meta Pixel (`content_ids` / `contents[].id`)
 * - Meta Conversions API (`custom_data.contents[].id`)
 * - Meta Catalog Batch API (`retailer_id`)
 * - Meta Catalog XML Feed (`<g:id>`)
 */
export function resolveMetaRetailerId(product: {
  id: string;
  sku?: string | null | undefined;
}): string {
  const sku = (product.sku ?? "").trim();
  if (sku) return sku.slice(0, 100);
  const cleanId = (product.id ?? "").trim();
  return cleanId ? `EHAB-${cleanId.slice(0, 8)}` : "EHAB-UNKNOWN";
}

/** Strips optional `act_` prefix and validates numeric Meta Ad Account ID. */
export function normalizeMetaAccountId(raw?: string | null): string | null {
  if (!raw) return null;
  const cleaned = raw.trim().replace(/^act_/i, "");
  return /^\d{5,25}$/.test(cleaned) ? cleaned : null;
}

/** Validates numeric Meta asset IDs (Page, Pixel, Catalog, Business). */
export function normalizeMetaNumericId(raw?: string | null): string | null {
  if (!raw) return null;
  const cleaned = raw.trim();
  return /^\d{5,25}$/.test(cleaned) ? cleaned : null;
}

/** Formats an account ID with `act_` prefix for Graph API routes. */
export function toMetaActId(raw?: string | null): string | null {
  const numeric = normalizeMetaAccountId(raw);
  return numeric ? `act_${numeric}` : null;
}

/** Converts a major-unit budget amount into Meta Graph API minor units. */
export function toMetaMinorUnits(amount: number, currency?: string | null): number {
  const safe = Number.isFinite(amount) && amount > 0 ? amount : 0;
  const code = (currency ?? "USD").trim().toUpperCase();
  if (META_ZERO_DECIMAL_CURRENCIES.has(code)) {
    return Math.round(safe);
  }
  return Math.round(safe * 100);
}

/** Converts Meta minor-unit budget string/number back into major currency units. */
export function fromMetaMinorUnits(
  minor: string | number | null | undefined,
  currency?: string | null,
): number | null {
  if (minor === null || minor === undefined || minor === "") return null;
  const num = Number(minor);
  if (!Number.isFinite(num)) return null;
  const code = (currency ?? "USD").trim().toUpperCase();
  if (META_ZERO_DECIMAL_CURRENCIES.has(code)) return num;
  return Number((num / 100).toFixed(2));
}

/** Maps store category names (Arabic & English) to official Google Product Taxonomy paths. */
export function resolveGoogleProductCategory(categoryName?: string | null): string {
  const raw = (categoryName ?? "").trim().toLowerCase();
  if (!raw) return "Health & Beauty > Personal Care > Cosmetics";

  if (/(عطر|عطور|عود|بخور|مسك|perfume|fragrance|cologne|oud)/.test(raw)) {
    return "Health & Beauty > Personal Care > Cosmetics > Perfume & Cologne";
  }
  if (/(شعر|شامبو|بلسم|زيوت الشعر|ماسك الشعر|hair|shampoo|conditioner)/.test(raw)) {
    return "Health & Beauty > Personal Care > Hair Care";
  }
  if (/(عدسات|lens|contact)/.test(raw)) {
    return "Health & Beauty > Health Care > Vision Care > Contact Lenses";
  }
  if (/(مكياج|شفاه|عيون|وجه|كريم أساس|ماسكارا|makeup|lip|mascara|foundation)/.test(raw)) {
    return "Health & Beauty > Personal Care > Cosmetics > Makeup";
  }
  if (/(بشرة|سيروم|واقي شمس|مرطب|غسول|كريمات العيون|skincare|skin|serum|sunscreen)/.test(raw)) {
    return "Health & Beauty > Personal Care > Cosmetics > Skin Care";
  }
  if (/(جسم|مزيل|عرق|استحمام|لوشن|body|deodorant|bath|lotion)/.test(raw)) {
    return "Health & Beauty > Personal Care > Cosmetics > Bath & Body";
  }
  if (/(ليزر|أجهزة|اجهزة|استشوار|جهاز|laser|dryer|styling|device)/.test(raw)) {
    return "Health & Beauty > Personal Care > Shaving & Grooming > Hair Removal";
  }
  if (/(مكمل|فيتامين|كولاجين|نضارة|supplement|vitamin|collagen)/.test(raw)) {
    return "Health & Beauty > Health Care > Fitness & Nutrition > Vitamins & Supplements";
  }
  return "Health & Beauty > Personal Care > Cosmetics";
}

export type OAuthStateStore = Record<string, number>;

const OAUTH_STATE_TTL_MS = 15 * 60 * 1000;
const OAUTH_MAX_PENDING = 20;

/**
 * Adds a new OAuth CSRF state nonce while preserving concurrent admin sessions
 * and pruning expired entries (> 15 min).
 */
export function mergeOAuthStateMap(
  rawJson: string | null | undefined,
  newState: string,
  nowMs = Date.now(),
): string {
  let map: OAuthStateStore = {};
  if (rawJson) {
    try {
      const parsed = JSON.parse(rawJson) as Record<string, unknown>;
      // Migrate legacy single-state format `{ state, at }`
      if (typeof parsed["state"] === "string" && typeof parsed["at"] === "number") {
        if (nowMs - parsed["at"] < OAUTH_STATE_TTL_MS) {
          map[parsed["state"]] = parsed["at"];
        }
      } else {
        for (const [k, v] of Object.entries(parsed)) {
          if (typeof v === "number" && nowMs - v < OAUTH_STATE_TTL_MS) {
            map[k] = v;
          }
        }
      }
    } catch {
      map = {};
    }
  }
  map[newState] = nowMs;
  const entries = Object.entries(map)
    .sort((a, b) => b[1] - a[1])
    .slice(0, OAUTH_MAX_PENDING);
  return JSON.stringify(Object.fromEntries(entries));
}

/**
 * Validates and consumes a single OAuth state nonce without wiping other
 * concurrent admin sessions.
 */
export function consumeOAuthStateFromMap(
  rawJson: string | null | undefined,
  state: string | null | undefined,
  nowMs = Date.now(),
): { valid: boolean; nextRaw: string } {
  if (!state || !rawJson) {
    return { valid: false, nextRaw: rawJson || "{}" };
  }
  const map: OAuthStateStore = {};
  try {
    const parsed = JSON.parse(rawJson) as Record<string, unknown>;
    if (typeof parsed["state"] === "string" && typeof parsed["at"] === "number") {
      if (nowMs - parsed["at"] < OAUTH_STATE_TTL_MS) {
        map[parsed["state"]] = parsed["at"];
      }
    } else {
      for (const [k, v] of Object.entries(parsed)) {
        if (typeof v === "number" && nowMs - v < OAUTH_STATE_TTL_MS) {
          map[k] = v;
        }
      }
    }
  } catch {
    return { valid: false, nextRaw: "{}" };
  }

  const createdAt = map[state];
  const valid = typeof createdAt === "number" && nowMs - createdAt < OAUTH_STATE_TTL_MS;
  if (valid) {
    delete map[state];
  }
  return { valid, nextRaw: JSON.stringify(map) };
}

export type MetaCatalogSyncEntry = {
  synced: boolean;
  syncedAt: string;
  retailerId: string;
  error?: string | null;
};

export type MetaCatalogSyncMap = Record<string, MetaCatalogSyncEntry>;

/**
 * Merges a batch catalog sync outcome into the persisted per-product map.
 * Never defaults unsynced products to `true`.
 */
export function mergeCatalogSyncMap(
  existing: MetaCatalogSyncMap,
  productResults: Array<{ productId: string; retailerId: string; ok: boolean; error?: string | null }>,
  nowIso = new Date().toISOString(),
): MetaCatalogSyncMap {
  const next: MetaCatalogSyncMap = { ...existing };
  for (const r of productResults) {
    next[r.productId] = {
      synced: r.ok,
      syncedAt: nowIso,
      retailerId: r.retailerId,
      error: r.ok ? null : (r.error ?? "فشل مزامنة المنتج مع Meta"),
    };
  }
  return next;
}

/** Returns true only when an explicit, verified sync record exists with `synced: true`. */
export function isProductSyncedInCatalog(
  syncMap: MetaCatalogSyncMap | null | undefined,
  productId: string,
): boolean {
  return Boolean(syncMap?.[productId]?.synced === true);
}

/** Deterministic EMQ (Event Match Quality) readiness breakdown based on active CAPI fields. */
export function evaluateCapiMatchReadiness(signals: {
  hasPhone: boolean;
  hasEmail: boolean;
  hasName: boolean;
  hasCity: boolean;
  hasExternalId: boolean;
  hasFbp: boolean;
  hasFbc: boolean;
  hasClientIp: boolean;
  hasUserAgent: boolean;
}): { covered: number; total: number; missing: string[]; level: "high" | "medium" | "low" } {
  const checks: Array<[boolean, string]> = [
    [signals.hasPhone, "رقم الهاتف (ph)"],
    [signals.hasEmail, "البريد الإلكتروني (em)"],
    [signals.hasName, "الاسم (fn/ln)"],
    [signals.hasCity, "المدينة (ct)"],
    [signals.hasExternalId, "معرّف العميل (external_id)"],
    [signals.hasFbp, "معرّف المتصفح (_fbp)"],
    [signals.hasFbc, "معرّف النقر (_fbc)"],
    [signals.hasClientIp, "عنوان IP"],
    [signals.hasUserAgent, "متصفح العميل (User-Agent)"],
  ];
  const covered = checks.filter(([ok]) => ok).length;
  const missing = checks.filter(([ok]) => !ok).map(([, label]) => label);
  const level = covered >= 6 ? "high" : covered >= 3 ? "medium" : "low";
  return { covered, total: checks.length, missing, level };
}

export function escapeXmlText(raw: string): string {
  return raw
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

export type MetaCatalogFeedItem = {
  id: string;
  title: string;
  description: string;
  availability: "in stock" | "out of stock";
  condition: "new";
  price: string;
  salePrice?: string | null | undefined;
  link: string;
  imageLink: string;
  additionalImageLinks?: string[] | undefined;
  brand: string;
  googleProductCategory: string;
  productType: string;
  inventory?: number | undefined;
};

/**
 * Generates an RSS 2.0 XML product feed compatible with Meta Commerce Manager
 * scheduled catalog ingestion (`https://.../api/public/meta-feed.xml`).
 */
export function buildMetaCatalogRssXml(
  items: MetaCatalogFeedItem[],
  store: { title: string; link: string; description: string },
): string {
  const itemXml = items
    .map((item) => {
      const lines = [
        "    <item>",
        `      <g:id>${escapeXmlText(item.id)}</g:id>`,
        `      <g:title>${escapeXmlText(item.title.slice(0, 150))}</g:title>`,
        `      <g:description>${escapeXmlText(item.description.slice(0, 4900))}</g:description>`,
        `      <g:link>${escapeXmlText(item.link)}</g:link>`,
        `      <g:image_link>${escapeXmlText(item.imageLink)}</g:image_link>`,
        `      <g:brand>${escapeXmlText(item.brand.slice(0, 100))}</g:brand>`,
        `      <g:condition>${item.condition}</g:condition>`,
        `      <g:availability>${item.availability}</g:availability>`,
        `      <g:price>${escapeXmlText(item.price)}</g:price>`,
      ];
      if (item.salePrice) {
        lines.push(`      <g:sale_price>${escapeXmlText(item.salePrice)}</g:sale_price>`);
      }
      if (item.googleProductCategory) {
        lines.push(
          `      <g:google_product_category>${escapeXmlText(item.googleProductCategory)}</g:google_product_category>`,
        );
      }
      if (item.productType) {
        lines.push(`      <g:product_type>${escapeXmlText(item.productType)}</g:product_type>`);
      }
      if (typeof item.inventory === "number" && Number.isFinite(item.inventory)) {
        lines.push(`      <g:inventory>${Math.max(0, Math.floor(item.inventory))}</g:inventory>`);
      }
      for (const extra of (item.additionalImageLinks ?? []).slice(0, 9)) {
        lines.push(
          `      <g:additional_image_link>${escapeXmlText(extra)}</g:additional_image_link>`,
        );
      }
      lines.push("    </item>");
      return lines.join("\n");
    })
    .join("\n");

  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<rss xmlns:g="http://base.google.com/ns/1.0" version="2.0">',
    "  <channel>",
    `    <title>${escapeXmlText(store.title)}</title>`,
    `    <link>${escapeXmlText(store.link)}</link>`,
    `    <description>${escapeXmlText(store.description)}</description>`,
    itemXml,
    "  </channel>",
    "</rss>",
  ].join("\n");
}
