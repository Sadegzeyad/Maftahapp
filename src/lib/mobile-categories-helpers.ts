import type { Brand } from "@/lib/brands";
import type { Category } from "@/lib/store";

export const BRANDS_TAB_ID = "__brands__" as const;

export const BRAND_ALPHABET = [
  "A",
  "B",
  "C",
  "D",
  "E",
  "F",
  "G",
  "H",
  "I",
  "J",
  "K",
  "L",
  "M",
  "N",
  "O",
  "P",
  "Q",
  "R",
  "S",
  "T",
  "U",
  "V",
  "W",
  "X",
  "Y",
  "Z",
  "#",
] as const;

export type BrandLetterKey = (typeof BRAND_ALPHABET)[number];

export type MobileSidebarTab =
  | { id: typeof BRANDS_TAB_ID; label: string; kind: "brands" }
  | { id: string; label: string; kind: "category"; category: Category };

export type UnifiedBrandItem = {
  id: string;
  name: string;
  slug: string;
  image: string | null;
  sortOrder: number;
};

export type BrandLetterGroup = {
  letter: BrandLetterKey;
  brands: UnifiedBrandItem[];
};

/**
 * Builds the ordered RTL sidebar rail tabs for the mobile /categories page:
 * always starts with "الماركات", followed by active non-brand root categories sorted by sort_order.
 */
export function buildMobileCategorySidebarTabs(categories: Category[]): MobileSidebarTab[] {
  const roots = categories
    .filter((c) => !c.parent_id && c.kind !== "brand" && c.is_active !== false)
    .sort((a, b) => a.sort_order - b.sort_order);

  return [
    { id: BRANDS_TAB_ID, label: "الماركات", kind: "brands" },
    ...roots.map((category) => ({
      id: category.id,
      label: category.name,
      kind: "category" as const,
      category,
    })),
  ];
}

/**
 * Merges brands from the `brands` table and `categories` with `kind === "brand"`,
 * deduplicating by normalized slug or lowercase name while preserving the best available image.
 */
export function mergeAndDedupeBrands(brands: Brand[], categories: Category[]): UnifiedBrandItem[] {
  const map = new Map<string, UnifiedBrandItem>();

  const upsert = (item: UnifiedBrandItem) => {
    const slugKey = item.slug.trim().toLowerCase();
    const nameKey = item.name.trim().toLowerCase();
    if (!slugKey && !nameKey) return;

    const existingKey =
      (slugKey && map.has(`slug:${slugKey}`) ? `slug:${slugKey}` : null) ??
      Array.from(map.entries()).find(([, val]) => val.name.trim().toLowerCase() === nameKey)?.[0] ??
      null;

    if (existingKey) {
      const prev = map.get(existingKey)!;
      map.set(existingKey, {
        ...prev,
        image: prev.image || item.image,
        sortOrder: Math.min(prev.sortOrder, item.sortOrder),
      });
      return;
    }

    map.set(slugKey ? `slug:${slugKey}` : `name:${nameKey}`, item);
  };

  for (const b of brands) {
    if (b.is_active === false) continue;
    upsert({
      id: b.id,
      name: b.name,
      slug: b.slug,
      image: b.image ?? null,
      sortOrder: b.sort_order ?? 9999,
    });
  }

  for (const c of categories) {
    if (c.kind !== "brand" || c.is_active === false) continue;
    upsert({
      id: c.id,
      name: c.name,
      slug: c.slug,
      image: c.image || c.cover_image || null,
      sortOrder: c.sort_order ?? 9999,
    });
  }

  return Array.from(map.values()).sort((a, b) => {
    const cmp = a.name.localeCompare(b.name, ["en", "ar"], { sensitivity: "base" });
    return cmp !== 0 ? cmp : a.sortOrder - b.sortOrder;
  });
}

/**
 * Resolves the A–Z / # index key for a brand name or slug.
 * Falls back to the slug's leading Latin letter when the display name is Arabic
 * so Arabic-named international brands remain easy to find under their Latin letter if slugged in Latin,
 * and otherwise groups cleanly under "#".
 */
export function resolveBrandLetterKey(name: string, slug?: string): BrandLetterKey {
  const trimmed = name.trim();
  const firstNameChar = trimmed.charAt(0).toUpperCase();
  if (/^[A-Z]$/.test(firstNameChar)) {
    return firstNameChar as BrandLetterKey;
  }

  if (slug) {
    const firstSlugChar = slug.trim().charAt(0).toUpperCase();
    if (/^[A-Z]$/.test(firstSlugChar)) {
      return firstSlugChar as BrandLetterKey;
    }
  }

  return "#";
}

/**
 * Groups brands into ordered A–Z + "#" buckets, omitting empty buckets.
 */
export function groupBrandsByLetter(brands: UnifiedBrandItem[]): BrandLetterGroup[] {
  const buckets = new Map<BrandLetterKey, UnifiedBrandItem[]>();

  for (const brand of brands) {
    const key = resolveBrandLetterKey(brand.name, brand.slug);
    const list = buckets.get(key) ?? [];
    list.push(brand);
    buckets.set(key, list);
  }

  const result: BrandLetterGroup[] = [];
  for (const letter of BRAND_ALPHABET) {
    const items = buckets.get(letter);
    if (items && items.length > 0) {
      items.sort((a, b) => a.name.localeCompare(b.name, ["en", "ar"], { sensitivity: "base" }));
      result.push({ letter, brands: items });
    }
  }

  return result;
}
