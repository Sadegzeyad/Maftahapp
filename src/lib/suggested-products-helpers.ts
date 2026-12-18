import type { Product } from "@/lib/store";

/**
 * Pure helper to select suggested products for the Favorites and Cart screens.
 * Excludes any product IDs already present in the current list, prioritizes
 * in-stock bestsellers, then featured products, then remaining catalog items.
 */
export function pickSuggestedProducts(
  products: readonly Product[],
  excludeIds: readonly string[] = [],
  limit = 9,
): Product[] {
  if (!Array.isArray(products) || products.length === 0 || limit <= 0) return [];
  const excluded = new Set(excludeIds);
  const candidates = products.filter((p) => !excluded.has(p.id) && p.stock > 0);
  const fallbackCandidates =
    candidates.length > 0 ? candidates : products.filter((p) => !excluded.has(p.id));

  const bestsellers: Product[] = [];
  const featured: Product[] = [];
  const discounted: Product[] = [];
  const rest: Product[] = [];

  for (const p of fallbackCandidates) {
    if (p.is_bestseller) {
      bestsellers.push(p);
    } else if (p.is_featured) {
      featured.push(p);
    } else if (
      p.discount_price != null &&
      Number(p.discount_price) > 0 &&
      Number(p.discount_price) < Number(p.price)
    ) {
      discounted.push(p);
    } else {
      rest.push(p);
    }
  }

  return [...bestsellers, ...featured, ...discounted, ...rest].slice(0, limit);
}
