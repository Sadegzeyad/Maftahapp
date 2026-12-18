export const MASTER_IMAGE_OPTIONS = { maxSize: 1000, quality: 0.82 } as const;
export const IMAGE_PATH_CACHE_TTL = 15_000;

export function cleanImagePaths(images: unknown): string[] {
  if (!Array.isArray(images)) return [];
  return images.filter((path): path is string => typeof path === "string" && path.trim().length > 0).map((path) => path.trim());
}

export function galleryImages(productImages: unknown, colorImages?: unknown): string[] {
  const colors = cleanImagePaths(colorImages);
  return (colors.length ? colors : cleanImagePaths(productImages)).slice(0, 5);
}

export function needsProductImages(images: unknown): boolean {
  return cleanImagePaths(images).length === 0;
}

/** Explicit registered thumbnails and legacy derived thumbnails share the same allowlist. */
export function isAllowedStoreImage(path: string, allowed: ReadonlySet<string>): boolean {
  return allowed.has(path) || (path.startsWith("products/thumbs/") &&
    allowed.has(`products/${path.slice("products/thumbs/".length)}`));
}

/** Object URLs need no transform parameters. Enable only with a supported image-render service. */
export function getOptimizedImageUrl(rawUrl: string, targetWidth?: number, enableTransforms = false): string {
  if (!enableTransforms && rawUrl.includes("/storage/v1/render/image/public/")) {
    try {
      const url = new URL(rawUrl);
      url.pathname = url.pathname.replace("/storage/v1/render/image/public/", "/storage/v1/object/public/");
      url.searchParams.delete("width");
      url.searchParams.delete("quality");
      url.searchParams.delete("resize");
      return url.toString();
    } catch {
      return rawUrl;
    }
  }
  if (!enableTransforms || !targetWidth || !rawUrl.includes("/storage/v1/object/public/")) return rawUrl;
  const url = new URL(rawUrl);
  url.pathname = url.pathname.replace("/storage/v1/object/public/", "/storage/v1/render/image/public/");
  url.searchParams.set("width", String(Math.min(targetWidth * 2, 1200)));
  url.searchParams.set("quality", "80");
  url.searchParams.set("resize", "contain");
  return url.toString();
}

export function imageCandidates(...urls: (string | undefined)[]): string[] {
  return [...new Set(urls.filter((url): url is string => Boolean(url)))];
}

/** Builds a deduplicated, ordered list of fallback media paths (e.g. product -> category -> cover). */
export function buildFallbackPaths(
  ...groups: Array<string | readonly string[] | null | undefined>
): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  for (const group of groups) {
    if (!group) continue;
    const items = typeof group === "string" ? [group] : group;
    for (const item of items) {
      if (typeof item !== "string") continue;
      const trimmed = item.trim();
      if (!trimmed || seen.has(trimmed)) continue;
      seen.add(trimmed);
      out.push(trimmed);
    }
  }
  return out;
}