import { matchesArabicSearch, normalizeArabic } from "../search";
import type { Category, Product, ProductCategoryLink } from "../store";

export type AdminProductLike = Product & {
  cost_price?: number | null;
  variants?: { id: string; image?: string | null }[];
};

export type AdminStockFilter = "all" | "active" | "in" | "hidden" | "low" | "out" | "discount";
export type AdminProductSort =
  | "newest"
  | "oldest"
  | "price-asc"
  | "price-desc"
  | "stock-asc"
  | "stock-desc"
  | "name";

/**
 * Normalizes a string into a URL-safe slug (supports Arabic & Latin letters + digits).
 */
export function normalizeSlugBase(input: string): string {
  return (
    input
      .trim()
      .toLowerCase()
      .replace(/[^\p{L}\p{N}]+/gu, "-")
      .replace(/^-+|-+$/g, "") || ""
  );
}

/**
 * Generates a collision-safe unique slug.
 * - On edit: if `preferredSlug` is provided and not taken by another item, preserves it.
 * - On create (or collision): builds from `baseName` and appends `-2`, `-3`, ... until unique.
 */
export function ensureUniqueSlug(
  baseName: string,
  existingSlugs: Iterable<string>,
  preferredSlug?: string | null,
  fallbackPrefix = "item",
): string {
  const taken = new Set<string>();
  for (const s of existingSlugs) {
    const cleaned = String(s || "").trim().toLowerCase();
    if (cleaned) taken.add(cleaned);
  }

  const preferred = preferredSlug ? normalizeSlugBase(preferredSlug) : "";
  if (preferred && !taken.has(preferred)) {
    return preferred;
  }

  const rawBase = normalizeSlugBase(preferred || baseName) || `${fallbackPrefix}-${Date.now()}`;
  if (!taken.has(rawBase)) {
    return rawBase;
  }

  let suffix = 2;
  while (taken.has(`${rawBase}-${suffix}`) && suffix < 10_000) {
    suffix += 1;
  }
  return `${rawBase}-${suffix}`;
}

export type ProductDraftValidationInput = {
  name: string;
  price: string;
  discount_price: string;
  cost_price: string;
  stock: string;
};

export type ProductDraftValidationResult =
  | {
      ok: true;
      values: {
        name: string;
        price: number;
        discount_price: number | null;
        cost_price: number | null;
        stock: number;
      };
    }
  | {
      ok: false;
      error: string;
      tab: "basic" | "pricing";
    };

/**
 * Strictly validates product form fields before persisting to database.
 * Prevents negative prices, invalid discounts >= price, negative stock, or NaN values.
 */
export function validateProductDraft(
  draft: ProductDraftValidationInput,
): ProductDraftValidationResult {
  const name = draft.name.trim();
  if (!name) {
    return { ok: false, error: "اسم المنتج مطلوب", tab: "basic" };
  }

  const price = Number(draft.price);
  if (!Number.isFinite(price) || price < 0) {
    return { ok: false, error: "أدخل سعراً صحيحاً (0 أو أكثر)", tab: "pricing" };
  }

  let discountPrice: number | null = null;
  if (draft.discount_price.trim() !== "") {
    const parsedDiscount = Number(draft.discount_price);
    if (!Number.isFinite(parsedDiscount) || parsedDiscount < 0) {
      return { ok: false, error: "سعر الخصم يجب أن يكون رقماً موجباً", tab: "pricing" };
    }
    if (parsedDiscount > 0) {
      if (price > 0 && parsedDiscount >= price) {
        return {
          ok: false,
          error: "سعر بعد الخصم يجب أن يكون أقل من السعر الأصلي",
          tab: "pricing",
        };
      }
      discountPrice = parsedDiscount;
    }
  }

  let costPrice: number | null = null;
  if (draft.cost_price.trim() !== "") {
    const parsedCost = Number(draft.cost_price);
    if (!Number.isFinite(parsedCost) || parsedCost < 0) {
      return { ok: false, error: "سعر التكلفة يجب أن يكون رقماً موجباً", tab: "pricing" };
    }
    costPrice = parsedCost;
  }

  const rawStock = draft.stock.trim() === "" ? 0 : Number(draft.stock);
  if (!Number.isFinite(rawStock) || rawStock < 0 || !Number.isInteger(rawStock)) {
    return { ok: false, error: "كمية المخزون يجب أن تكون عدداً صحيحاً غير سالب", tab: "pricing" };
  }

  return {
    ok: true,
    values: {
      name,
      price,
      discount_price: discountPrice,
      cost_price: costPrice,
      stock: rawStock,
    },
  };
}

export type ProductMarginResult = {
  effectivePrice: number;
  costPrice: number;
  netProfit: number;
  marginPercent: number;
  isLoss: boolean;
  isBreakEven: boolean;
};

/**
 * Calculates exact net profit & margin percentage, surfacing losses clearly instead of clamping to 0.
 */
export function computeProductMargin(
  price: number,
  discountPrice: number | null | undefined,
  costPrice: number | null | undefined,
): ProductMarginResult | null {
  if (costPrice == null || !Number.isFinite(costPrice) || costPrice <= 0) return null;
  const effectivePrice =
    discountPrice != null && Number.isFinite(discountPrice) && discountPrice > 0
      ? discountPrice
      : Number.isFinite(price)
        ? price
        : 0;
  if (effectivePrice <= 0) return null;
  const netProfit = Number((effectivePrice - costPrice).toFixed(2));
  const marginPercent = Math.round((netProfit / effectivePrice) * 100);
  return {
    effectivePrice,
    costPrice,
    netProfit,
    marginPercent,
    isLoss: netProfit < 0,
    isBreakEven: netProfit === 0,
  };
}

/**
 * Reorders an image array so the selected index becomes the primary cover image (index 0).
 */
export function promoteImageToCover(images: string[], index: number): string[] {
  if (index <= 0 || index >= images.length) return images;
  const copy = [...images];
  const [selected] = copy.splice(index, 1);
  if (selected === undefined) return images;
  copy.unshift(selected);
  return copy;
}

/**
 * Filters and sorts products for the admin catalog table:
 * - Full Arabic-normalized multi-token search across name, SKU, slug, and category name.
 * - Hierarchical category matching (parent category matches all descendant subcategories + extra links).
 * - Stock, visibility, discount, and image completeness filters.
 */
export function filterAndSortAdminProducts<T extends AdminProductLike>(
  products: T[],
  options: {
    query: string;
    categoryId: string;
    categories: Pick<Category, "id" | "name" | "parent_id">[];
    links?: ProductCategoryLink[] | undefined;
    stockFilter: AdminStockFilter;
    withoutImages: boolean;
    lacksImages: boolean;
    sortBy: AdminProductSort;
  },
): T[] {
  const {
    query,
    categoryId,
    categories,
    links = [],
    stockFilter,
    withoutImages,
    lacksImages,
    sortBy,
  } = options;

  const categoryNameById = new Map(categories.map((c) => [c.id, c.name]));

  // Build descendant set when filtering by a specific category
  let allowedCategoryIds: Set<string> | null = null;
  let linkedProductIdsForCategory: Set<string> | null = null;
  if (categoryId && categoryId !== "uncategorized") {
    allowedCategoryIds = new Set<string>([categoryId]);
    const walk = (parentId: string) => {
      for (const c of categories) {
        if (c.parent_id === parentId && !allowedCategoryIds!.has(c.id)) {
          allowedCategoryIds!.add(c.id);
          walk(c.id);
        }
      }
    };
    walk(categoryId);
    linkedProductIdsForCategory = new Set<string>();
    for (const l of links) {
      if (allowedCategoryIds.has(l.category_id)) {
        linkedProductIdsForCategory.add(l.product_id);
      }
    }
  }

  const effectivePrice = (p: AdminProductLike) =>
    p.discount_price != null && Number(p.discount_price) > 0
      ? Number(p.discount_price)
      : Number(p.price);

  const hasVariantMissingImg = (p: AdminProductLike) =>
    (p.variants ?? []).some((v) => !v.image || !v.image.trim());

  const list = products.filter((p) => {
    if (query.trim()) {
      const catName = p.category_id ? categoryNameById.get(p.category_id) : "";
      if (!matchesArabicSearch(query, p.name, p.sku, p.slug, catName)) {
        return false;
      }
    }

    if (categoryId === "uncategorized") {
      if (p.category_id) return false;
    } else if (allowedCategoryIds) {
      const matchesDirect = Boolean(p.category_id && allowedCategoryIds.has(p.category_id));
      const matchesLink = Boolean(linkedProductIdsForCategory?.has(p.id));
      if (!matchesDirect && !matchesLink) return false;
    }

    if (withoutImages && (p.images?.length ?? 0) > 0) return false;
    if (lacksImages && (p.images?.length ?? 0) > 0 && !hasVariantMissingImg(p)) return false;

    if (stockFilter === "active" && !p.status) return false;
    if (stockFilter === "in" && (!p.status || Number(p.stock) <= 3)) return false;
    if (stockFilter === "hidden" && p.status) return false;
    if (stockFilter === "out" && Number(p.stock) > 0) return false;
    if (stockFilter === "low" && (Number(p.stock) <= 0 || Number(p.stock) > 3)) return false;
    if (
      stockFilter === "discount" &&
      !(
        p.discount_price != null &&
        Number(p.discount_price) > 0 &&
        Number(p.discount_price) < Number(p.price)
      )
    ) {
      return false;
    }

    return true;
  });

  const sorted = [...list];
  if (sortBy === "newest") {
    sorted.sort((a, b) => (b.created_at || "").localeCompare(a.created_at || ""));
  } else if (sortBy === "oldest") {
    sorted.sort((a, b) => (a.created_at || "").localeCompare(b.created_at || ""));
  } else if (sortBy === "price-asc") {
    sorted.sort((a, b) => effectivePrice(a) - effectivePrice(b));
  } else if (sortBy === "price-desc") {
    sorted.sort((a, b) => effectivePrice(b) - effectivePrice(a));
  } else if (sortBy === "stock-asc") {
    sorted.sort((a, b) => Number(a.stock) - Number(b.stock));
  } else if (sortBy === "stock-desc") {
    sorted.sort((a, b) => Number(b.stock) - Number(a.stock));
  } else if (sortBy === "name") {
    sorted.sort((a, b) => a.name.localeCompare(b.name, "ar"));
  }
  return sorted;
}

/**
 * Validates smart category price rule bounds before saving.
 */
export function validateSmartCategoryRule(
  ruleType: string,
  minStr: string,
  maxStr: string,
): { ok: true; min: number | null; max: number | null } | { ok: false; error: string } {
  if (ruleType !== "price") {
    return { ok: true, min: null, max: null };
  }

  const minVal = minStr.trim() === "" ? null : Number(minStr);
  const maxVal = maxStr.trim() === "" ? null : Number(maxStr);

  if (minVal != null && (!Number.isFinite(minVal) || minVal < 0)) {
    return { ok: false, error: "الحد الأدنى للسعر يجب أن يكون رقماً غير سالب" };
  }
  if (maxVal != null && (!Number.isFinite(maxVal) || maxVal < 0)) {
    return { ok: false, error: "الحد الأعلى للسعر يجب أن يكون رقماً غير سالب" };
  }
  if (minVal != null && maxVal != null && minVal > maxVal) {
    return { ok: false, error: "الحد الأدنى للسعر لا يمكن أن يكون أكبر من الحد الأعلى" };
  }

  return { ok: true, min: minVal, max: maxVal };
}

export type CategoryVisibilityFilter = "all" | "active" | "hidden" | "missing-image";

/**
 * Recursive Arabic-normalized tree filter for Admin Categories.
 * Keeps any subcategory matching the query or filter along with its full ancestor chain,
 * and returns the set of parent IDs that should auto-expand so matches are immediately visible.
 */
export function filterCategoryTree(
  categories: Category[],
  options: {
    tab: "categories" | "brands" | "smart";
    query: string;
    visibility: CategoryVisibilityFilter;
  },
): {
  visibleIds: Set<string>;
  autoExpandedIds: Set<string>;
  directMatchIds: Set<string>;
} {
  const { tab, query, visibility } = options;
  const byId = new Map(categories.map((c) => [c.id, c]));

  const matchesTab = (c: Category) => {
    if (tab === "brands") return c.kind === "brand";
    if (tab === "smart") return c.kind === "smart";
    return c.kind !== "brand" && c.kind !== "smart";
  };

  const tabCategories = categories.filter(matchesTab);
  const hasQuery = Boolean(normalizeArabic(query));

  const matchesCriteria = (c: Category) => {
    if (visibility === "active" && !c.is_active) return false;
    if (visibility === "hidden" && c.is_active) return false;
    if (visibility === "missing-image" && Boolean(c.image && c.image.trim())) return false;
    if (hasQuery) {
      return matchesArabicSearch(query, c.name, c.slug, c.description);
    }
    return true;
  };

  const directMatchIds = new Set<string>();
  const visibleIds = new Set<string>();
  const autoExpandedIds = new Set<string>();

  const tabIdSet = new Set(tabCategories.map((c) => c.id));

  for (const c of tabCategories) {
    if (!matchesCriteria(c)) continue;
    directMatchIds.add(c.id);
    visibleIds.add(c.id);

    // Include ancestor chain within the same tab and auto-expand ancestors when searching/filtering
    let parentId = c.parent_id;
    let guard = 0;
    while (parentId && guard < 20) {
      guard += 1;
      if (tabIdSet.has(parentId)) {
        visibleIds.add(parentId);
        if (hasQuery || visibility !== "all") {
          autoExpandedIds.add(parentId);
        }
      }
      parentId = byId.get(parentId)?.parent_id ?? null;
    }
  }

  return { visibleIds, autoExpandedIds, directMatchIds };
}

/**
 * Computes deterministic, contiguous `sort_order` updates when moving a sibling category
 * to a target index (used by both drag-and-drop and Up/Down reorder buttons).
 */
export function reorderCategorySiblings(
  siblings: Pick<Category, "id" | "sort_order">[],
  sourceId: string,
  targetIndex: number,
): { id: string; sort_order: number }[] {
  const ordered = [...siblings].sort((a, b) => a.sort_order - b.sort_order);
  const fromIndex = ordered.findIndex((c) => c.id === sourceId);
  if (fromIndex < 0) return [];
  const clampedTarget = Math.max(0, Math.min(ordered.length - 1, targetIndex));
  if (fromIndex === clampedTarget) return [];

  const [moved] = ordered.splice(fromIndex, 1);
  if (!moved) return [];
  ordered.splice(clampedTarget, 0, moved);

  return ordered.map((item, idx) => ({ id: item.id, sort_order: idx + 1 }));
}

/**
 * Computes direct product count and hierarchical total product count (including child subcategories)
 * for every category, deduplicating products linked via both primary `category_id` and `product_categories`.
 */
export function computeCategoryProductCounts(
  categories: Pick<Category, "id" | "parent_id">[],
  products: Pick<Product, "id" | "category_id" | "brand_id">[],
  links: ProductCategoryLink[] = [],
): {
  direct: Map<string, number>;
  totalWithChildren: Map<string, number>;
} {
  const directSets = new Map<string, Set<string>>();
  for (const c of categories) {
    directSets.set(c.id, new Set<string>());
  }

  for (const p of products) {
    if (p.category_id && directSets.has(p.category_id)) {
      directSets.get(p.category_id)!.add(p.id);
    }
    if (p.brand_id && directSets.has(p.brand_id)) {
      directSets.get(p.brand_id)!.add(p.id);
    }
  }

  for (const l of links) {
    if (directSets.has(l.category_id)) {
      directSets.get(l.category_id)!.add(l.product_id);
    }
  }

  const childrenMap = new Map<string, string[]>();
  for (const c of categories) {
    if (c.parent_id) {
      const arr = childrenMap.get(c.parent_id) ?? [];
      arr.push(c.id);
      childrenMap.set(c.parent_id, arr);
    }
  }

  const memoSets = new Map<string, Set<string>>();
  const collect = (id: string, visiting = new Set<string>()): Set<string> => {
    const cached = memoSets.get(id);
    if (cached) return cached;
    const combined = new Set<string>(directSets.get(id) ?? []);
    if (visiting.has(id)) return combined;
    visiting.add(id);
    for (const childId of childrenMap.get(id) ?? []) {
      for (const pid of collect(childId, visiting)) {
        combined.add(pid);
      }
    }
    memoSets.set(id, combined);
    return combined;
  };

  const direct = new Map<string, number>();
  const totalWithChildren = new Map<string, number>();
  for (const c of categories) {
    direct.set(c.id, directSets.get(c.id)?.size ?? 0);
    totalWithChildren.set(c.id, collect(c.id).size);
  }

  return { direct, totalWithChildren };
}
