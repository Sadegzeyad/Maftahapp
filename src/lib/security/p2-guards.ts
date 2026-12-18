/** Pure, browser-safe P2 security, SEO, and PWA utilities. */

export interface SitemapEntryInput {
  path: string;
  lastmod?: string | undefined;
  changefreq?: "always" | "hourly" | "daily" | "weekly" | "monthly" | "yearly" | "never" | undefined;
  priority?: string | undefined;
}

/** Escapes XML special characters so sitemap <loc> elements remain strictly valid XML. */
export function escapeXml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

/** Builds a valid product URL path preferring SEO slug over UUID. */
export function buildProductSitemapPath(product: { id: string; slug?: string | null }): string {
  const segment = (product.slug || product.id).trim();
  return `/product/${encodeURIComponent(segment)}`;
}

/** Builds a valid category URL path mapped to the live /products?category= route (avoiding 404 /category/*). */
export function buildCategorySitemapPath(category: { id: string; slug?: string | null }): string {
  const segment = (category.slug || category.id).trim();
  return `/products?category=${encodeURIComponent(segment)}`;
}

/** Serializes sitemap entries into a standards-compliant XML urlset with deduplication and escaping. */
export function buildSitemapXml(entries: ReadonlyArray<SitemapEntryInput>, baseUrl: string): string {
  const cleanBase = baseUrl.replace(/\/+$/, "");
  const seen = new Set<string>();
  const urlBlocks: string[] = [];

  for (const e of entries) {
    const path = e.path.startsWith("/") ? e.path : `/${e.path}`;
    const fullUrl = `${cleanBase}${path}`;
    if (seen.has(fullUrl)) continue;
    seen.add(fullUrl);

    const lines = [
      "  <url>",
      `    <loc>${escapeXml(fullUrl)}</loc>`,
      e.lastmod ? `    <lastmod>${escapeXml(e.lastmod)}</lastmod>` : null,
      e.changefreq ? `    <changefreq>${escapeXml(e.changefreq)}</changefreq>` : null,
      e.priority ? `    <priority>${escapeXml(e.priority)}</priority>` : null,
      "  </url>",
    ].filter(Boolean);
    urlBlocks.push(lines.join("\n"));
  }

  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
    ...urlBlocks,
    "</urlset>",
  ].join("\n");
}

/** Validates an external URL strictly allowing http(s), mailto, and tel protocols. */
export function sanitizeExternalUrl(rawUrl: string | null | undefined): string | null {
  if (!rawUrl || typeof rawUrl !== "string") return null;
  const trimmed = rawUrl.trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    if (
      parsed.protocol === "https:" ||
      parsed.protocol === "http:" ||
      parsed.protocol === "mailto:" ||
      parsed.protocol === "tel:"
    ) {
      return parsed.toString();
    }
    return null;
  } catch {
    return null;
  }
}

/** Sanitizes a CSS identifier or color token to block CSS injection in dynamic <style> blocks. */
export function sanitizeCssId(raw: string): string {
  return raw.replace(/[^a-zA-Z0-9_-]/g, "");
}

export function sanitizeCssColor(raw: string | null | undefined): string | null {
  if (!raw || typeof raw !== "string") return null;
  const trimmed = raw.trim();
  if (!trimmed || /[;{}<>\\]|expression\s*\(|url\s*\(/i.test(trimmed)) return null;
  if (
    /^#[0-9a-fA-F]{3,8}$/.test(trimmed) ||
    /^(?:rgb|rgba|hsl|hsla|oklch|oklab|var)\([a-zA-Z0-9\s%,./+\-()]+\)$/.test(trimmed) ||
    /^[a-zA-Z]{3,24}$/.test(trimmed)
  ) {
    return trimmed;
  }
  return null;
}

export interface ManifestIconEntry {
  src: string;
  sizes: string;
  type: string;
  purpose?: string;
}

const DEFAULT_MANIFEST_ICONS: ManifestIconEntry[] = [
  { src: "/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
  { src: "/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
  { src: "/icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
];

/** Resolves valid absolute/root-relative manifest icons with accurate MIME type and safe defaults. */
export function resolveManifestIconList(logoUrl: string | null | undefined): ManifestIconEntry[] {
  if (!logoUrl || typeof logoUrl !== "string") return [...DEFAULT_MANIFEST_ICONS];
  const trimmed = logoUrl.trim();
  const isUsableUrl =
    trimmed.startsWith("/") || trimmed.startsWith("https://") || trimmed.startsWith("http://");
  if (!isUsableUrl || trimmed.startsWith("//")) return [...DEFAULT_MANIFEST_ICONS];

  const lower = trimmed.split("?")[0]?.toLowerCase() ?? "";
  const mimeType = lower.endsWith(".webp")
    ? "image/webp"
    : lower.endsWith(".svg")
      ? "image/svg+xml"
      : lower.endsWith(".jpg") || lower.endsWith(".jpeg")
        ? "image/jpeg"
        : "image/png";

  return [
    { src: trimmed, sizes: "192x192", type: mimeType, purpose: "any" },
    { src: trimmed, sizes: "512x512", type: mimeType, purpose: "any" },
    ...DEFAULT_MANIFEST_ICONS,
  ];
}
