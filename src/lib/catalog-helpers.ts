import { matchesArabicSearch, normalizeArabic } from "./search";

/**
 * Deduplicates any ordered product list by `id`, preserving the first occurrence.
 * Prevents React key collisions and scroll-remount jitter when paginated queries overlap.
 */
export function dedupeProductsById<T extends { id: string }>(items: readonly T[]): T[] {
  if (items.length <= 1) return [...items];
  const seen = new Set<string>();
  const unique: T[] = [];
  for (const item of items) {
    if (!item?.id || seen.has(item.id)) continue;
    seen.add(item.id);
    unique.push(item);
  }
  return unique;
}

export type GridWindowSnapshot = {
  limit: number;
  firstId: string | null;
  length: number;
};

/**
 * Determines the next visible batch limit for `ProductGrid` when `products` updates.
 *
 * Key invariant:
 * - Appending new items to the same list (same `firstId`, `next.length >= prev.length`)
 *   MUST NEVER reset `limit` back to `batchSize` (which caused products 17+ to unmount
 *   and remount rapidly during infinite scroll).
 * - Changing filter/sort/category (`firstId` changed or list shrank) resets cleanly to `batchSize`.
 */
export function computeNextGridLimit(
  prev: GridWindowSnapshot,
  next: { firstId: string | null; length: number },
  batchSize: number,
): number {
  const safeBatch = Math.max(1, batchSize);
  if (next.length === 0) return safeBatch;

  const isPrefixPreservedAppend =
    prev.firstId !== null && prev.firstId === next.firstId && next.length >= prev.length;

  if (isPrefixPreservedAppend) {
    return Math.max(prev.limit, safeBatch);
  }

  return safeBatch;
}

/**
 * Prepends a search query into recent search history, deduplicating via Arabic normalization.
 */
export function pushRecentSearch(
  history: readonly string[],
  rawQuery: string,
  maxItems = 6,
): string[] {
  const cleaned = rawQuery.trim().replace(/\s+/g, " ");
  if (cleaned.length < 2) return [...history];
  const targetNorm = normalizeArabic(cleaned);
  if (!targetNorm) return [...history];

  const filtered = history.filter((item) => normalizeArabic(item) !== targetNorm);
  return [cleaned, ...filtered].slice(0, Math.max(1, maxItems));
}

export function removeRecentSearch(history: readonly string[], rawQuery: string): string[] {
  const targetNorm = normalizeArabic(rawQuery);
  return history.filter((item) => normalizeArabic(item) !== targetNorm);
}

/**
 * Formats a concise, non-truncating currency label for the compact header switcher.
 * Example: { code: "YER", symbol: "ر.ي" } -> "ر.ي · YER"
 */
export function formatCompactCurrencyLabel(c: {
  code: string;
  name?: string | null;
  symbol: string;
}): string {
  const symbol = (c.symbol || "").trim();
  const code = (c.code || "").trim().toUpperCase();
  if (!symbol) return code;
  if (!code || symbol.toUpperCase() === code) return symbol;
  return `${symbol} · ${code}`;
}

export type InstantSearchProductLike = {
  id: string;
  name: string;
  slug: string;
  description?: string | null;
  sku?: string | null;
  category_id?: string | null;
  brand_id?: string | null;
  price: number;
  discount_price?: number | null;
  stock: number;
  is_bestseller?: boolean | null;
  images?: string[] | null;
};

export type InstantSearchCategoryLike = {
  id: string;
  name: string;
  slug: string;
  parent_id?: string | null;
};

export type InstantSearchBrandLike = {
  id: string;
  name: string;
};

export type InstantSearchSort = "newest" | "price-asc" | "price-desc";

function effectivePrice(p: { price: number; discount_price?: number | null }): number {
  const disc = Number(p.discount_price ?? 0);
  if (disc > 0 && disc < Number(p.price)) return disc;
  return Number(p.price || 0);
}

/**
 * Filters and ranks products for instant header search & search modal,
 * supporting Arabic normalization across product name, description, SKU, category, and brand.
 */
export function filterInstantSearchProducts<T extends InstantSearchProductLike>(
  products: readonly T[],
  categories: readonly InstantSearchCategoryLike[],
  brands: readonly InstantSearchBrandLike[],
  query: string,
  options?: {
    categorySlug?: string | undefined;
    sort?: InstantSearchSort | undefined;
    limit?: number | undefined;
  },
): { total: number; items: T[] } {
  const trimmed = query.trim();
  const categorySlug = options?.categorySlug?.trim() || "";
  const sort = options?.sort ?? "newest";
  const limit = options?.limit ?? 8;

  if (!trimmed && !categorySlug) {
    return { total: 0, items: [] };
  }

  const catById = new Map(categories.map((c) => [c.id, c]));
  const brandById = new Map(brands.map((b) => [b.id, b]));

  // Build allowed category id set when filtering by a category slug (including descendants)
  let allowedCatIds: Set<string> | null = null;
  if (categorySlug) {
    const rootCat = categories.find((c) => c.slug === categorySlug);
    if (!rootCat) return { total: 0, items: [] };
    allowedCatIds = new Set<string>([rootCat.id]);
    let grew = true;
    while (grew) {
      grew = false;
      for (const c of categories) {
        if (c.parent_id && allowedCatIds.has(c.parent_id) && !allowedCatIds.has(c.id)) {
          allowedCatIds.add(c.id);
          grew = true;
        }
      }
    }
  }

  const normalizedQuery = normalizeArabic(trimmed);
  const tokens = normalizedQuery ? normalizedQuery.split(" ").filter(Boolean) : [];

  const scored: { product: T; score: number }[] = [];

  for (const p of products) {
    if (allowedCatIds && (!p.category_id || !allowedCatIds.has(p.category_id))) {
      continue;
    }

    const catName = p.category_id ? catById.get(p.category_id)?.name : undefined;
    const brandName = p.brand_id ? brandById.get(p.brand_id)?.name : undefined;

    if (trimmed) {
      if (!matchesArabicSearch(trimmed, p.name, p.description, p.sku, catName, brandName)) {
        continue;
      }
    }

    let score = 0;
    if (normalizedQuery) {
      const normName = normalizeArabic(p.name);
      const normSku = normalizeArabic(p.sku);
      const normBrand = normalizeArabic(brandName);
      const normCat = normalizeArabic(catName);

      if (normName === normalizedQuery) score += 120;
      else if (normName.startsWith(normalizedQuery)) score += 60;
      else if (normName.includes(normalizedQuery)) score += 35;

      if (normSku && normSku.includes(normalizedQuery)) score += 45;
      if (normBrand && normBrand.includes(normalizedQuery)) score += 25;
      if (normCat && normCat.includes(normalizedQuery)) score += 15;

      for (const token of tokens) {
        if (normName.includes(token)) score += 10;
      }
    }

    if (p.stock > 0) score += 5;
    if (p.is_bestseller) score += 3;

    scored.push({ product: p, score });
  }

  if (sort === "price-asc") {
    scored.sort((a, b) => effectivePrice(a.product) - effectivePrice(b.product));
  } else if (sort === "price-desc") {
    scored.sort((a, b) => effectivePrice(b.product) - effectivePrice(a.product));
  } else if (normalizedQuery) {
    scored.sort((a, b) => b.score - a.score);
  }

  return {
    total: scored.length,
    items: scored.slice(0, limit).map((s) => s.product),
  };
}
