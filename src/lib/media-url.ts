export const PUBLIC_MEDIA_FOLDERS = [
  "products",
  "variants",
  "categories",
  "banners",
  "branding",
  "brands",
  "payments",
  "settings",
  "themes",
  "watermarks",
] as const;

export type PublicMediaFolder = (typeof PUBLIC_MEDIA_FOLDERS)[number];

const PUBLIC_FOLDER_SET = new Set<string>(PUBLIC_MEDIA_FOLDERS);
const MAX_UPLOAD_BYTES = 8 * 1024 * 1024; // 8MB max for admin catalog media

export function isAllowedPublicFolder(folder: string): folder is PublicMediaFolder {
  return PUBLIC_FOLDER_SET.has(folder.trim());
}

/**
 * Normalizes a relative storage path inside public storefront media folders.
 * Strips bucket prefixes (`store-media/`, `store-images/`, `product-images/`) and
 * rejects traversal, receipts, external schemes, and non-public folders.
 */
export function normalizeMediaPath(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return "";
  if (/^(https?:|data:|blob:|javascript:)/i.test(trimmed)) return "";
  if (trimmed.includes("..") || trimmed.includes("\\") || /[\r\n\0]/.test(trimmed)) return "";

  const cleaned = trimmed
    .replace(/^\/+/, "")
    .replace(/^(?:store-media|store-images|product-images)\//, "");

  if (
    !cleaned ||
    cleaned.startsWith("receipts/") ||
    cleaned.startsWith("order-receipts/") ||
    cleaned.includes("..")
  ) {
    return "";
  }

  const topFolder = cleaned.split("/", 1)[0] ?? "";
  if (!PUBLIC_FOLDER_SET.has(topFolder)) return "";
  return cleaned;
}

/**
 * Returns true strictly for safe relative storage paths belonging to public catalog folders.
 * Rejects CSS hex colors (`#fff`), external URLs, data URLs, receipts, and invalid paths.
 */
export function isStorageMediaPath(value: unknown): boolean {
  if (typeof value !== "string") return false;
  const trimmed = value.trim();
  if (!trimmed || trimmed.startsWith("#")) return false;
  return normalizeMediaPath(trimmed).length > 0;
}

/** Blocks loopback, private RFC1918, and link-local hosts for outbound HTTPS image URLs. */
export function isSafeExternalHttpsUrl(raw: string): boolean {
  try {
    const url = new URL(raw.trim());
    if (url.protocol !== "https:") return false;
    const host = url.hostname.toLowerCase();
    if (
      !host ||
      host === "localhost" ||
      host.endsWith(".local") ||
      host.endsWith(".internal") ||
      host === "::1" ||
      host === "[::1]" ||
      /^127\./.test(host) ||
      /^10\./.test(host) ||
      /^169\.254\./.test(host) ||
      /^192\.168\./.test(host) ||
      /^172\.(1[6-9]|2\d|3[0-1])\./.test(host) ||
      /^0\./.test(host)
    ) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

export type ResolveMediaUrlOptions = {
  supabaseUrl?: string | null | undefined;
  mediaCdnUrl?: string | null | undefined;
  fallbackOrigin?: string | null | undefined;
  bucket?: "store-media" | "store-images" | undefined;
};

function readDefaultBaseUrls(): { supabaseUrl: string; mediaCdnUrl: string } {
  const viteEnv =
    typeof import.meta !== "undefined" && import.meta.env
      ? (import.meta.env as Record<string, string | undefined>)
      : {};
  const procEnv = typeof process !== "undefined" && process.env ? process.env : {};

  const supabaseUrl = (
    viteEnv["VITE_SUPABASE_URL"] ||
    procEnv["SUPABASE_URL"] ||
    procEnv["VITE_SUPABASE_URL"] ||
    ""
  )
    .trim()
    .replace(/\/+$/, "");

  const mediaCdnUrl = (
    viteEnv["VITE_MEDIA_CDN_URL"] ||
    procEnv["MEDIA_CDN_URL"] ||
    procEnv["VITE_MEDIA_CDN_URL"] ||
    ""
  )
    .trim()
    .replace(/\/+$/, "");

  return { supabaseUrl, mediaCdnUrl };
}

/**
 * Resolves any storefront media reference (relative storage path, bucket-prefixed path,
 * absolute HTTPS URL, or static `/asset` path) into an absolute public HTTPS URL suitable
 * for browsers, Meta Catalog, Meta Ads, and OpenGraph cards.
 */
export function resolvePublicMediaUrl(
  raw: string | null | undefined,
  options: ResolveMediaUrlOptions = {},
): string | null {
  if (!raw || typeof raw !== "string") return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;

  if (/^https:\/\//i.test(trimmed)) {
    return isSafeExternalHttpsUrl(trimmed) ? trimmed : null;
  }

  if (/^(http:|data:|blob:|javascript:)/i.test(trimmed)) {
    return null;
  }

  // Static app asset path like `/icon-512.png` (reject protocol-relative `//`)
  if (trimmed.startsWith("/") && !trimmed.startsWith("//")) {
    const cleanOrigin = options.fallbackOrigin?.trim().replace(/\/+$/, "");
    if (!cleanOrigin || !isSafeExternalHttpsUrl(cleanOrigin)) return null;
    return `${cleanOrigin}${trimmed}`;
  }

  const cleanPath = normalizeMediaPath(trimmed);
  if (!cleanPath) return null;

  const defaults = readDefaultBaseUrls();
  const cdnBase = (options.mediaCdnUrl ?? defaults.mediaCdnUrl).trim().replace(/\/+$/, "");
  const supaBase = (options.supabaseUrl ?? defaults.supabaseUrl).trim().replace(/\/+$/, "");
  const bucket = options.bucket ?? "store-media";
  const encodedPath = cleanPath.split("/").map(encodeURIComponent).join("/");

  if (cdnBase && isSafeExternalHttpsUrl(cdnBase)) {
    return `${cdnBase}/${encodedPath}`;
  }
  if (supaBase && isSafeExternalHttpsUrl(supaBase)) {
    return `${supaBase}/storage/v1/object/public/${bucket}/${encodedPath}`;
  }

  return null;
}

export type DecodedStoreMedia = {
  bytes: Uint8Array;
  contentType: string;
  ext: string;
};

/**
 * Validates and decodes an admin media Data URL using strict magic-byte checks
 * (Worker & Node compatible; no Node-only Buffer dependency).
 */
export function decodeStoreMediaDataUrl(dataUrl: string): DecodedStoreMedia {
  const match =
    /^data:(image\/(?:webp|png|jpeg|gif|avif|svg\+xml));base64,([A-Za-z0-9+/=\s]+)$/i.exec(
      dataUrl.trim(),
    );
  if (!match?.[1] || !match[2]) {
    throw new Error("صيغة الصورة غير مدعومة (يُسمح بـ WebP وPNG وJPEG وGIF وAVIF وSVG)");
  }

  const mime = match[1].toLowerCase();
  const cleanB64 = match[2].replace(/\s+/g, "");
  let bin: string;
  try {
    bin = atob(cleanB64);
  } catch {
    throw new Error("بيانات الصورة غير صالحة");
  }

  if (bin.length === 0) throw new Error("ملف الصورة فارغ");
  if (bin.length > MAX_UPLOAD_BYTES) {
    throw new Error("حجم الصورة كبير جداً (الحد الأقصى 8MB)");
  }

  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i += 1) {
    bytes[i] = bin.charCodeAt(i);
  }

  if (mime === "image/jpeg") {
    const ok = bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
    if (!ok) throw new Error("محتوى صورة JPEG غير صالح");
    return { bytes, contentType: "image/jpeg", ext: "jpg" };
  }

  if (mime === "image/png") {
    const sig = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
    const ok = bytes.length >= 8 && sig.every((b, idx) => bytes[idx] === b);
    if (!ok) throw new Error("محتوى صورة PNG غير صالح");
    return { bytes, contentType: "image/png", ext: "png" };
  }

  if (mime === "image/webp") {
    const ok =
      bytes.length >= 12 &&
      String.fromCharCode(...bytes.slice(0, 4)) === "RIFF" &&
      String.fromCharCode(...bytes.slice(8, 12)) === "WEBP";
    if (!ok) throw new Error("محتوى صورة WebP غير صالح");
    return { bytes, contentType: "image/webp", ext: "webp" };
  }

  if (mime === "image/gif") {
    const header = bytes.length >= 6 ? String.fromCharCode(...bytes.slice(0, 6)) : "";
    if (header !== "GIF87a" && header !== "GIF89a") {
      throw new Error("محتوى صورة GIF غير صالح");
    }
    return { bytes, contentType: "image/gif", ext: "gif" };
  }

  if (mime === "image/avif") {
    const ftyp = bytes.length >= 12 ? String.fromCharCode(...bytes.slice(4, 8)) : "";
    const brand = bytes.length >= 12 ? String.fromCharCode(...bytes.slice(8, 12)) : "";
    if (ftyp !== "ftyp" || !["avif", "avis", "mif1"].includes(brand)) {
      throw new Error("محتوى صورة AVIF غير صالح");
    }
    return { bytes, contentType: "image/avif", ext: "avif" };
  }

  if (mime === "image/svg+xml") {
    const text = new TextDecoder("utf-8", { fatal: false }).decode(bytes);
    const trimmedSvg = text.trim();
    const hasSvgTag = /<svg[\s>]/i.test(trimmedSvg);
    const hasDangerousMarkup =
      /<script\b/i.test(trimmedSvg) ||
      /<foreignObject\b/i.test(trimmedSvg) ||
      /<iframe\b/i.test(trimmedSvg) ||
      /\son[a-z]+\s*=/i.test(trimmedSvg) ||
      /javascript\s*:/i.test(trimmedSvg);
    if (!hasSvgTag || hasDangerousMarkup) {
      throw new Error("ملف SVG غير آمن أو غير صالح");
    }
    return { bytes, contentType: "image/svg+xml", ext: "svg" };
  }

  throw new Error("صيغة الصورة غير مدعومة");
}
