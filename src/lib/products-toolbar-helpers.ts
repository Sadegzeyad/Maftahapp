import { matchesArabicSearch, rankProductsBySearch } from "./search";
import { priceOf, productMatchesCategory, type Category, type Product } from "./store";
import type { Brand } from "./brands";
import type { ReviewStats } from "./reviews";

export type SortKey = "newest" | "price-asc" | "price-desc" | "bestseller" | "rating";

export interface CatalogFilterState {
  category?: string;
  brand?: string;
  q?: string;
  sort?: SortKey;
  min?: string;
  max?: string;
  stock?: string;
  deals?: string;
  rating?: string;
  onlyNew?: string;
}

export interface SortOption {
  value: SortKey;
  label: string;
  shortLabel: string;
}

export const SORT_OPTIONS: readonly SortOption[] = [
  { value: "newest", label: "الأحدث", shortLabel: "الأحدث" },
  { value: "bestseller", label: "الأكثر مبيعاً", shortLabel: "الأكثر مبيعاً" },
  { value: "rating", label: "الأعلى تقييماً", shortLabel: "الأعلى تقييماً" },
  { value: "price-asc", label: "السعر: الأقل أولاً", shortLabel: "الأقل سعراً" },
  { value: "price-desc", label: "السعر: الأعلى أولاً", shortLabel: "الأعلى سعراً" },
] as const;

export function getSortChipLabel(sort?: SortKey): string {
  if (!sort || sort === "newest") return "الترتيب";
  const found = SORT_OPTIONS.find((opt) => opt.value === sort);
  return found ? found.shortLabel : "الترتيب";
}

export function getPriceChipLabel(min?: string, max?: string): string {
  const cleanMin = min?.trim();
  const cleanMax = max?.trim();
  if (cleanMin && cleanMax) return `${cleanMin} - ${cleanMax}`;
  if (cleanMin) return `من ${cleanMin}`;
  if (cleanMax) return `حتى ${cleanMax}`;
  return "السعر";
}

export function getActiveFilterCount(state: CatalogFilterState): number {
  return (
    (state.brand ? 1 : 0) +
    (state.min ? 1 : 0) +
    (state.max ? 1 : 0) +
    (state.stock === "1" ? 1 : 0) +
    (state.deals === "1" ? 1 : 0) +
    (state.rating ? 1 : 0) +
    (state.onlyNew === "1" ? 1 : 0)
  );
}

export function resolveCatalogPageTitle(params: {
  activeCat?: Pick<Category, "name"> | null;
  activeBrand?: Pick<Brand, "name"> | null;
  onlyNew?: string;
  deals?: string;
  q?: string;
}): string {
  if (params.activeCat?.name) return params.activeCat.name;
  if (params.activeBrand?.name) return params.activeBrand.name;
  if (params.deals === "1") return "العروض والخصومات";
  if (params.onlyNew === "1") return "وصل حديثاً";
  if (params.q?.trim()) return `نتائج: ${params.q.trim()}`;
  return "جميع المنتجات";
}

export function filterAndSortCatalogProducts(params: {
  products: Product[];
  categories: Category[];
  brands: Brand[];
  links: { product_id: string; category_id: string }[];
  stats: Record<string, ReviewStats>;
  activeCat?: Category;
  activeBrand?: Brand;
  q?: string;
  min?: string;
  max?: string;
  stock?: string;
  deals?: string;
  rating?: string;
  onlyNew?: string;
  sort?: SortKey;
  nowMs?: number;
}): Product[] {
  const {
    products,
    categories,
    brands,
    links,
    stats,
    activeCat,
    activeBrand,
    q = "",
    min = "",
    max = "",
    stock = "",
    deals = "",
    rating = "",
    onlyNew = "",
    sort = "newest",
    nowMs = Date.now(),
  } = params;

  const catById = new Map(categories.map((c) => [c.id, c]));
  const brandById = new Map(brands.map((b) => [b.id, b]));
  const minNum = min ? Number(min) : null;
  const maxNum = max ? Number(max) : null;
  const ratingNum = rating ? Number(rating) : null;
  const thirtyDaysMs = 1000 * 60 * 60 * 24 * 30;

  const out = products.filter((p) => {
    if (activeCat && !productMatchesCategory(p, activeCat, categories, links, stats, brands)) {
      return false;
    }
    if (activeBrand && p.brand_id !== activeBrand.id) {
      return false;
    }
    const pCat = p.category_id ? catById.get(p.category_id) : undefined;
    const pBrand = p.brand_id ? brandById.get(p.brand_id) : undefined;
    if (q && !matchesArabicSearch(q, p.name, p.description, pCat?.name, p.sku, pBrand?.name)) {
      return false;
    }
    const price = priceOf(p);
    if (minNum != null && Number.isFinite(minNum) && price < minNum) return false;
    if (maxNum != null && Number.isFinite(maxNum) && price > maxNum) return false;
    if (stock === "1" && p.stock <= 0) return false;
    if (deals === "1" && !(p.discount_price != null && p.discount_price > 0)) return false;
    if (ratingNum != null && Number.isFinite(ratingNum) && (stats[p.id]?.avg ?? 0) < ratingNum) {
      return false;
    }
    if (onlyNew === "1" && nowMs - new Date(p.created_at).getTime() >= thirtyDaysMs) {
      return false;
    }
    return true;
  });

  if (sort === "price-asc") return [...out].sort((a, b) => priceOf(a) - priceOf(b));
  if (sort === "price-desc") return [...out].sort((a, b) => priceOf(b) - priceOf(a));
  if (sort === "bestseller") {
    return [...out].sort((a, b) => Number(b.is_bestseller) - Number(a.is_bestseller));
  }
  if (sort === "rating") {
    return [...out].sort((a, b) => (stats[b.id]?.avg ?? 0) - (stats[a.id]?.avg ?? 0));
  }
  if (q.trim() && (!sort || sort === "newest")) {
    return rankProductsBySearch(out, q);
  }
  return out;
}
