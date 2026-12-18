import type { Banner } from "@/lib/banners";
import type { Category } from "@/lib/store";

export type MobileTileKind = "category" | "offers" | "new" | "bestseller";

export type MobileCategoryTile = {
  id: string;
  label: string;
  kind: MobileTileKind;
  image: string | null;
  slug: string;
  search: Record<string, string>;
};

export type MobileNavTabKey = "home" | "categories" | "new" | "cart" | "account";

export const DELIVERY_CITY_STORAGE_KEY = "ehab_delivery_city";
export const DEFAULT_DELIVERY_CITY = "صنعاء";

/**
 * Builds the 2-row circular quick-access category tiles for the mobile homepage.
 * Places real store categories alongside curated entry points (العروض، وصل حديثاً، الأكثر مبيعاً)
 * without duplicating slugs, keeping both horizontal rows balanced.
 */
export function buildMobileCategoryTiles(
  roots: Category[],
  allCategories: Category[],
): MobileCategoryTile[] {
  const activeRoots = roots
    .filter((c) => c.is_active !== false && c.kind !== "brand")
    .sort((a, b) => a.sort_order - b.sort_order);

  const seenSlugs = new Set<string>();
  const categoryTiles: MobileCategoryTile[] = [];

  const pushCategory = (c: Category) => {
    const slugKey = c.slug.trim().toLowerCase();
    if (!slugKey || seenSlugs.has(slugKey)) return;
    seenSlugs.add(slugKey);
    categoryTiles.push({
      id: `cat-${c.id}`,
      label: c.name,
      kind: "category",
      image: c.image || c.cover_image || null,
      slug: c.slug,
      search: { category: c.slug, q: "", sort: "newest" },
    });
  };

  for (const r of activeRoots) {
    pushCategory(r);
  }

  // If fewer than 9 root categories exist, enrich with active subcategories that have images
  // so both horizontal rows feel rich and balanced on mobile.
  if (categoryTiles.length < 9) {
    const subCategories = allCategories
      .filter(
        (c) =>
          c.is_active !== false &&
          c.kind !== "brand" &&
          c.parent_id !== null &&
          !seenSlugs.has(c.slug.trim().toLowerCase()),
      )
      .sort((a, b) => {
        const aHasImg = a.image || a.cover_image ? 0 : 1;
        const bHasImg = b.image || b.cover_image ? 0 : 1;
        if (aHasImg !== bHasImg) return aHasImg - bHasImg;
        return a.sort_order - b.sort_order;
      });

    for (const sub of subCategories) {
      if (categoryTiles.length >= 13) break;
      pushCategory(sub);
    }
  }

  const quickTiles: MobileCategoryTile[] = [
    {
      id: "quick-offers",
      label: "العروض",
      kind: "offers",
      image: null,
      slug: "offers",
      search: { category: "offers", q: "", sort: "newest" },
    },
    {
      id: "quick-new",
      label: "وصل حديثاً",
      kind: "new",
      image: null,
      slug: "new",
      search: { new: "1", q: "", sort: "newest" },
    },
    {
      id: "quick-bestseller",
      label: "الأكثر مبيعاً",
      kind: "bestseller",
      image: null,
      slug: "bestseller",
      search: { sort: "bestseller", q: "" },
    },
  ];

  // Interleave into grid-rows-2 column-major order:
  // First 3 columns put top categories in row 1 and curated quick tiles in row 2
  // so the user immediately sees both real categories and offers/new/bestsellers above the fold.
  const combined: MobileCategoryTile[] = [];
  const topCats = categoryTiles.slice(0, 3);
  const restCats = categoryTiles.slice(3);

  const leadingCols = Math.max(topCats.length, quickTiles.length);
  for (let i = 0; i < leadingCols; i++) {
    const top = topCats[i];
    const bottom = quickTiles[i];
    if (top) combined.push(top);
    if (bottom) combined.push(bottom);
  }

  for (const cat of restCats) {
    combined.push(cat);
  }

  return combined;
}

/**
 * Determines which tab in the floating mobile bottom pill bar is active.
 */
export function getMobileNavActiveKey(pathname: string, searchStr = ""): MobileNavTabKey | null {
  if (pathname === "/") return "home";
  if (pathname === "/categories" || pathname.startsWith("/categories/")) return "categories";
  if (pathname === "/cart" || pathname === "/checkout") return "cart";
  if (
    pathname === "/account" ||
    pathname === "/auth" ||
    pathname === "/loyalty" ||
    pathname === "/orders" ||
    pathname === "/favorites"
  ) {
    return "account";
  }
  if (pathname === "/products" || pathname.startsWith("/product/")) {
    const params = new URLSearchParams(searchStr.startsWith("?") ? searchStr.slice(1) : searchStr);
    if (params.get("new") === "1" || params.get("category") === "offers") {
      return "new";
    }
    return "categories";
  }
  return null;
}

/**
 * Computes rounded integer discount percentage for product badges.
 * Returns null if no valid discount applies.
 */
export function computeDiscountPercent(
  price: number | null | undefined,
  discountPrice: number | null | undefined,
): number | null {
  const base = Number(price ?? 0);
  const sale = Number(discountPrice ?? 0);
  if (!Number.isFinite(base) || !Number.isFinite(sale) || base <= 0 || sale <= 0 || sale >= base) {
    return null;
  }
  const pct = Math.round(((base - sale) / base) * 100);
  return pct > 0 && pct < 100 ? pct : null;
}

/**
 * Picks the headline announcement text for the slim top mobile promo bar.
 */
export function resolveAnnouncementText(
  tickerBanners: Pick<Banner, "title" | "badge">[],
  storeName?: string | null,
): string {
  const first = tickerBanners.find((b) => b.title && b.title.trim().length > 0);
  if (first) {
    return first.badge?.trim()
      ? `${first.title.trim()} — ${first.badge.trim()}`
      : first.title.trim();
  }
  const cleanName = storeName?.trim();
  return cleanName
    ? `${cleanName} · منتجات أصلية 100% وتوصيل سريع لكل المحافظات`
    : "منتجات أصلية 100% وتوصيل سريع لكل المحافظات";
}
