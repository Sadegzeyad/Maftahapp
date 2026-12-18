import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  ChevronDown,
  ChevronRight,
  Search,
  SlidersHorizontal,
  X,
} from "lucide-react";
import { ProductGrid, useGridSettings } from "@/components/ProductGrid";
import { AdStrip } from "@/components/AdBanner";
import { CategoryBanner } from "@/components/CategoryBanner";
import { ExploreMore } from "@/components/ExploreMore";
import { SmartImage } from "@/components/SmartImage";
import {
  CatalogFilterSheet,
  type ActiveFilterSheet,
} from "@/components/CatalogFilterSheet";
import { fallbackFor } from "@/lib/images";
import {
  categoriesQuery,
  childrenOf,
  productsQuery,
  rootOf,
  useCategories,
  useProductLinks,
  useProducts,
  useProductSync,
} from "@/lib/store";
import { useBrands } from "@/lib/brands";
import { useReviewStats } from "@/lib/reviews";
import {
  filterAndSortCatalogProducts,
  getActiveFilterCount,
  getPriceChipLabel,
  getSortChipLabel,
  resolveCatalogPageTitle,
  type SortKey,
} from "@/lib/products-toolbar-helpers";

type ProductSearch = {
  category?: string | undefined;
  brand?: string | undefined;
  q?: string | undefined;
  sort?: SortKey | undefined;
  filter?: string | undefined;
  min?: string | undefined;
  max?: string | undefined;
  stock?: string | undefined;
  deals?: string | undefined;
  family?: string | undefined;
  rating?: string | undefined;
  new?: string | undefined;
};

const title = "جميع المنتجات | مفتاح الجمال";
const description =
  "تصفح جميع منتجات العناية بالبشرة والشعر والمكياج والعطور في مفتاح الجمال مع فلترة حسب التصنيف والماركة والسعر.";

export const Route = createFileRoute("/products")({
  loader: async ({ context }) => {
    try {
      await Promise.allSettled([
        context.queryClient.ensureQueryData(categoriesQuery),
        context.queryClient.ensureQueryData(productsQuery),
      ]);
    } catch {
      // Graceful fallback if offline
    }
  },
  validateSearch: (search: Record<string, unknown>): ProductSearch => {
    const str = (v: unknown) => (typeof v === "string" && v !== "" ? v : undefined);
    const flag = (v: unknown) => (v === "1" ? "1" : undefined);
    return {
      category: str(search["category"]),
      brand: str(search["brand"]),
      q: str(search["q"]),
      sort: (["price-asc", "price-desc", "bestseller", "rating"] as string[]).includes(
        String(search["sort"]),
      )
        ? (search["sort"] as SortKey)
        : undefined,
      filter: flag(search["filter"]),
      min: str(search["min"]),
      max: str(search["max"]),
      stock: flag(search["stock"]),
      deals: flag(search["deals"]),
      rating: str(search["rating"]),
      new: flag(search["new"]),
    };
  },
  head: () => ({
    meta: [
      { title },
      { name: "description", content: description },
      { property: "og:title", content: title },
      { property: "og:image", content: "/icon-512.png" },
      { name: "twitter:image", content: "/icon-512.png" },
      { property: "og:description", content: description },
    ],
  }),
  component: ProductsPage,
});

function ProductsPage() {
  const {
    category = "",
    brand = "",
    q = "",
    sort = "newest",
    filter = "",
    min = "",
    max = "",
    stock = "",
    deals = "",
    rating = "",
    new: onlyNew = "",
  } = Route.useSearch();
  const navigate = useNavigate({ from: "/products" });
  const { data: categories = [] } = useCategories();
  const { data: brands = [] } = useBrands();
  useProductSync();
  const { data: products = [], isLoading } = useProducts();
  const { data: links = [] } = useProductLinks();
  const { data: stats = {} } = useReviewStats();
  const { columns } = useGridSettings();
  const [activeSheet, setActiveSheet] = useState<ActiveFilterSheet>(
    filter === "1" ? "filters" : null,
  );
  const loadMoreRef = useRef<HTMLDivElement | null>(null);

  const BATCH_SIZE = 20;
  const [visibleCount, setVisibleCount] = useState(BATCH_SIZE);

  useEffect(() => {
    setVisibleCount(BATCH_SIZE);
  }, [category, brand, q, sort, min, max, stock, deals, rating, onlyNew]);

  // Mobile header single inline search input synced cleanly with URL `q`
  const [term, setTerm] = useState(q ?? "");
  useEffect(() => setTerm(q ?? ""), [q]);

  const activeCat = useMemo(
    () => categories.find((c) => c.slug === category),
    [categories, category],
  );
  const activeBrand = useMemo(
    () => brands.find((b) => b.slug === brand || b.id === brand),
    [brands, brand],
  );

  // Subcategory circles below the toolbar when browsing a category
  const activeRoot = activeCat ? rootOf(categories, activeCat) : null;
  const ownKids = activeCat ? childrenOf(categories, activeCat.id) : [];
  const siblings = activeCat?.parent_id ? childrenOf(categories, activeCat.parent_id) : [];
  const subCats = ownKids.length > 0 ? ownKids : siblings;
  const subParent =
    activeCat && ownKids.length > 0
      ? activeCat
      : activeCat?.parent_id
        ? (categories.find((c) => c.id === activeCat.parent_id) ?? activeRoot)
        : activeRoot;

  const list = useMemo(
    () =>
      filterAndSortCatalogProducts({
        products,
        categories,
        brands,
        links,
        stats,
        activeCat,
        activeBrand,
        q,
        min,
        max,
        stock,
        deals,
        rating,
        onlyNew,
        sort,
      }),
    [
      products,
      categories,
      brands,
      links,
      stats,
      activeCat,
      activeBrand,
      q,
      min,
      max,
      stock,
      deals,
      rating,
      onlyNew,
      sort,
    ],
  );

  const totalListLength = list.length;
  const hasMoreToDisplay = visibleCount < totalListLength;
  const totalLengthRef = useRef(totalListLength);
  totalLengthRef.current = totalListLength;

  useEffect(() => {
    if (!hasMoreToDisplay) return;
    const el = loadMoreRef.current;
    if (!el) return;

    let lastBatchAt = 0;
    const loadNextBatch = () => {
      const now = Date.now();
      if (now - lastBatchAt < 140) return;
      lastBatchAt = now;
      setVisibleCount((prev) => Math.min(prev + BATCH_SIZE, totalLengthRef.current));
    };

    const checkProximity = () => {
      const target = loadMoreRef.current;
      if (!target) return;
      const rect = target.getBoundingClientRect();
      if (rect.top <= window.innerHeight + 550) {
        loadNextBatch();
      }
    };

    let observer: IntersectionObserver | null = null;
    if (typeof IntersectionObserver !== "undefined") {
      observer = new IntersectionObserver(
        (entries) => {
          if (entries.some((entry) => entry.isIntersecting)) {
            loadNextBatch();
          }
        },
        { rootMargin: "550px 0px" },
      );
      observer.observe(el);
    }

    let rafId = 0;
    const onScroll = () => {
      if (rafId) return;
      rafId = window.requestAnimationFrame(() => {
        rafId = 0;
        checkProximity();
      });
    };

    window.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      observer?.disconnect();
      window.removeEventListener("scroll", onScroll);
      if (rafId) window.cancelAnimationFrame(rafId);
    };
  }, [hasMoreToDisplay]);

  const displayedList = useMemo(() => list.slice(0, visibleCount), [list, visibleCount]);

  const update = (patch: Partial<ProductSearch>) =>
    navigate({
      search: (prev: ProductSearch) => {
        const next = { ...prev, ...patch } as Record<string, string | undefined>;
        if (next["sort"] === "newest") delete next["sort"];
        Object.keys(next).forEach((k) => {
          if (!next[k]) delete next[k];
        });
        return next as ProductSearch;
      },
    });

  const resetAllFilters = () =>
    update({
      category: "",
      brand: "",
      q: "",
      sort: "newest",
      min: "",
      max: "",
      stock: "",
      deals: "",
      rating: "",
      new: "",
      filter: "",
    });

  // Debounce mobile search updates cleanly
  useEffect(() => {
    if (term === (q ?? "")) return;
    const t = setTimeout(() => update({ q: term }), 280);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [term]);

  // Per-category SEO metadata & breadcrumb JSON-LD
  useEffect(() => {
    if (typeof document === "undefined") return;
    const seoTitle =
      activeCat?.seo_title ??
      (activeCat ? `${activeCat.name} | مفتاح الجمال` : title);
    const seoDesc =
      activeCat?.seo_description ??
      (activeCat
        ? `تسوق منتجات ${activeCat.name} الأصلية من مفتاح الجمال مع توصيل لكل محافظات اليمن.`
        : description);
    document.title = seoTitle;
    const setMeta = (key: string, attr: "name" | "property", value: string) => {
      let el = document.head.querySelector(`meta[${attr}="${key}"]`);
      if (!el) {
        el = document.createElement("meta");
        el.setAttribute(attr, key);
        document.head.appendChild(el);
      }
      el.setAttribute("content", value);
    };
    setMeta("description", "name", seoDesc);
    setMeta("keywords", "name", activeCat?.seo_keywords ?? "مفتاح الجمال, العناية والتجميل, اليمن");
    setMeta("og:title", "property", seoTitle);
    setMeta("og:description", "property", seoDesc);

    const id = "category-jsonld";
    document.getElementById(id)?.remove();
    if (activeCat) {
      const chain: { name: string; slug: string }[] = [];
      let node = activeCat as typeof activeCat | undefined;
      for (let i = 0; i < 20 && node; i += 1) {
        chain.unshift({ name: node.name, slug: node.slug });
        node = node.parent_id ? categories.find((c) => c.id === node!.parent_id) : undefined;
      }
      const crumbs = [{ name: "الرئيسية", slug: "" }, ...chain];
      const script = document.createElement("script");
      script.id = id;
      script.type = "application/ld+json";
      script.textContent = JSON.stringify({
        "@context": "https://schema.org",
        "@type": "BreadcrumbList",
        itemListElement: crumbs.map((c, i) => ({
          "@type": "ListItem",
          position: i + 1,
          name: c.name,
          item: c.slug ? `/products?category=${c.slug}` : "/",
        })),
      });
      document.head.appendChild(script);
    }
    return () => document.getElementById(id)?.remove();
  }, [activeCat, categories]);

  const activeFiltersCount = getActiveFilterCount({
    brand,
    min,
    max,
    stock,
    deals,
    rating,
    onlyNew,
  });
  const hasActiveSort = sort !== "newest";
  const hasAnyRefinement = activeFiltersCount > 0 || hasActiveSort || Boolean(category) || Boolean(q);
  const pageTitle = resolveCatalogPageTitle({ activeCat, activeBrand, onlyNew, deals, q });
  const sortChipLabel = getSortChipLabel(sort);
  const priceChipLabel = getPriceChipLabel(min, max);
  const extraOptionsCount =
    (stock === "1" ? 1 : 0) +
    (deals === "1" ? 1 : 0) +
    (rating ? 1 : 0) +
    (onlyNew === "1" ? 1 : 0);

  const handleBack = () => {
    if (typeof window !== "undefined" && window.history.length > 1) {
      window.history.back();
    } else {
      void navigate({ to: "/" });
    }
  };

  const pillCls = (isActive: boolean) =>
    `relative inline-flex h-10 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border px-3.5 text-xs font-extrabold transition-all duration-150 active:scale-95 ${
      isActive
        ? "border-foreground bg-foreground text-background shadow-2xs dark:border-gold dark:bg-gold dark:text-neutral-950"
        : "border-border/65 bg-card text-foreground shadow-2xs hover:border-foreground/35"
    }`;

  /** Shared horizontal scrollable filter & sort bar (mobile + desktop). */
  const horizontalFilterBar = (
    <div
      role="toolbar"
      aria-label="الترتيب والتصفية"
      className="no-scrollbar flex items-center gap-2 overflow-x-auto py-1"
    >
      {/* 1. الترتيب (Sort) — with signature subtle active indicator dot */}
      <button
        type="button"
        onClick={() => setActiveSheet("sort")}
        aria-haspopup="dialog"
        aria-expanded={activeSheet === "sort"}
        className={pillCls(hasActiveSort)}
      >
        {(hasActiveSort || activeFiltersCount > 0) && (
          <span
            aria-hidden="true"
            className="absolute -start-0.5 -top-0.5 h-2.5 w-2.5 rounded-full border-2 border-background bg-rose"
          />
        )}
        <SlidersHorizontal strokeWidth={2} className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        <span>{sortChipLabel}</span>
        <ChevronDown strokeWidth={2.2} className="h-3.5 w-3.5 shrink-0 opacity-75" aria-hidden="true" />
      </button>

      {/* 2. الماركات (Brands) */}
      <button
        type="button"
        onClick={() => setActiveSheet("brand")}
        aria-haspopup="dialog"
        aria-expanded={activeSheet === "brand"}
        className={pillCls(Boolean(activeBrand))}
      >
        <span className="max-w-[110px] truncate">{activeBrand ? activeBrand.name : "الماركات"}</span>
        <ChevronDown strokeWidth={2.2} className="h-3.5 w-3.5 shrink-0 opacity-75" aria-hidden="true" />
      </button>

      {/* 3. الأقسام (Categories) */}
      <button
        type="button"
        onClick={() => setActiveSheet("category")}
        aria-haspopup="dialog"
        aria-expanded={activeSheet === "category"}
        className={pillCls(Boolean(activeCat))}
      >
        <span className="max-w-[115px] truncate">{activeCat ? activeCat.name : "الأقسام"}</span>
        <ChevronDown strokeWidth={2.2} className="h-3.5 w-3.5 shrink-0 opacity-75" aria-hidden="true" />
      </button>

      {/* 4. السعر (Price) */}
      <button
        type="button"
        onClick={() => setActiveSheet("price")}
        aria-haspopup="dialog"
        aria-expanded={activeSheet === "price"}
        className={pillCls(Boolean(min || max))}
      >
        <span className="tabular-nums">{priceChipLabel}</span>
        <ChevronDown strokeWidth={2.2} className="h-3.5 w-3.5 shrink-0 opacity-75" aria-hidden="true" />
      </button>

      {/* 5. التصفية (Stock / Deals / Rating / New) */}
      <button
        type="button"
        onClick={() => setActiveSheet("filters")}
        aria-haspopup="dialog"
        aria-expanded={activeSheet === "filters"}
        className={pillCls(extraOptionsCount > 0)}
      >
        <span>التصفية</span>
        {extraOptionsCount > 0 && (
          <span className="flex h-4 min-w-4 items-center justify-center rounded-full bg-gold px-1 text-[10px] font-extrabold tabular-nums text-neutral-950">
            {extraOptionsCount}
          </span>
        )}
        <ChevronDown strokeWidth={2.2} className="h-3.5 w-3.5 shrink-0 opacity-75" aria-hidden="true" />
      </button>

      {/* 6. Quick 1-tap toggle: العروض */}
      <button
        type="button"
        onClick={() => update({ deals: deals === "1" ? "" : "1" })}
        aria-pressed={deals === "1"}
        className={pillCls(deals === "1")}
      >
        <span>العروض</span>
      </button>

      {/* 7. Quick 1-tap toggle: المتوفر */}
      <button
        type="button"
        onClick={() => update({ stock: stock === "1" ? "" : "1" })}
        aria-pressed={stock === "1"}
        className={pillCls(stock === "1")}
      >
        <span>المتوفر</span>
      </button>
    </div>
  );

  return (
    <div className="min-h-[60vh] pb-12">
      {/* ==================== MOBILE STICKY CATALOG HEADER (NiceOne-Style < md) ==================== */}
      <div className="sticky top-0 z-30 border-b border-border/60 bg-background/95 backdrop-blur-md md:hidden">
        {/* Row 1: Back button + Title + Single Compact Search Input (No duplicate search box) */}
        <div className="flex h-14 items-center gap-2.5 px-3">
          <button
            type="button"
            onClick={handleBack}
            aria-label="العودة"
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl border border-border/55 bg-card text-foreground shadow-2xs transition-transform active:scale-95"
          >
            <ChevronRight strokeWidth={2.2} className="h-5 w-5" />
          </button>

          <h1 className="min-w-0 flex-1 truncate font-display text-lg font-extrabold tracking-tight text-foreground">
            {pageTitle}
          </h1>

          {/* Single search box for /products on mobile */}
          <div className="relative flex h-10 w-[44%] min-w-[138px] max-w-[188px] shrink-0 items-center rounded-2xl border border-border/60 bg-card px-2.5 shadow-2xs transition-colors focus-within:border-gold focus-within:ring-2 focus-within:ring-gold/20">
            <Search
              strokeWidth={1.9}
              className="h-4 w-4 shrink-0 text-muted-foreground"
              aria-hidden="true"
            />
            <input
              type="search"
              value={term}
              onChange={(e) => setTerm(e.target.value)}
              placeholder="بحث..."
              aria-label="بحث في المنتجات"
              className="h-full min-w-0 flex-1 bg-transparent px-1.5 text-xs font-semibold text-foreground outline-none placeholder:text-muted-foreground/75 [&::-webkit-search-cancel-button]:hidden"
            />
            {term && (
              <button
                type="button"
                onClick={() => {
                  setTerm("");
                  update({ q: "" });
                }}
                aria-label="مسح البحث"
                className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-muted-foreground hover:bg-secondary hover:text-foreground"
              >
                <X strokeWidth={2.2} className="h-3 w-3" />
              </button>
            )}
          </div>
        </div>

        {/* Row 2: Horizontal Scrollable Filter & Sort Strip underneath */}
        <div className="px-3 pb-2.5 pt-0.5">{horizontalFilterBar}</div>
      </div>

      {/* ==================== MAIN CATALOG CONTAINER ==================== */}
      <div className="mx-auto max-w-7xl px-3.5 pt-3 md:px-6 md:pt-7">
        {/* Desktop Editorial Header (Zero duplicate search input — desktop uses HeaderSearchBox) */}
        <div className="hidden md:block">
          {/* Quiet Breadcrumb */}
          <nav aria-label="مسار التنقل" className="mb-3 flex items-center gap-2 text-xs font-medium text-muted-foreground">
            <Link to="/" className="transition-colors hover:text-foreground">
              الرئيسية
            </Link>
            <span aria-hidden="true">/</span>
            {activeCat ? (
              <>
                <Link to="/products" className="transition-colors hover:text-foreground">
                  جميع المنتجات
                </Link>
                <span aria-hidden="true">/</span>
                <span className="font-bold text-foreground">{activeCat.name}</span>
              </>
            ) : (
              <span className="font-bold text-foreground">{pageTitle}</span>
            )}
          </nav>

          {activeCat ? (
            <CategoryBanner category={activeCat} count={list.length} />
          ) : (
            <div className="flex flex-wrap items-end justify-between gap-4 pb-5">
              <div>
                <h1 className="font-display text-3xl font-extrabold tracking-tight text-foreground">
                  {pageTitle}
                </h1>
                <p className="mt-1 text-sm text-muted-foreground">
                  منتجات أصلية مختارة بعناية لأرقى تجربة تسوق
                </p>
              </div>
              <p className="text-xs font-bold text-muted-foreground tabular-nums">
                {list.length} منتج
              </p>
            </div>
          )}

          {/* Desktop Horizontal Filter & Sort Bar underneath */}
          <div className="mt-2 flex items-center justify-between gap-4 border-y border-border/75 py-2.5">
            <div className="min-w-0 flex-1">{horizontalFilterBar}</div>
            <div className="flex shrink-0 items-center gap-3">
              {hasAnyRefinement && (
                <button
                  type="button"
                  onClick={resetAllFilters}
                  className="whitespace-nowrap text-xs font-bold text-muted-foreground underline-offset-4 transition-colors hover:text-primary hover:underline"
                >
                  مسح الكل
                </button>
              )}
              <span className="whitespace-nowrap text-xs font-bold text-muted-foreground tabular-nums">
                {list.length} نتيجة
              </span>
            </div>
          </div>
        </div>

        {/* Mobile category banner (only when inside a specific category) + quiet count */}
        <div className="md:hidden">
          {activeCat && (
            <div className="mb-3">
              <CategoryBanner category={activeCat} count={list.length} />
            </div>
          )}
          <div className="flex items-center justify-between px-0.5 text-[11px] font-bold text-muted-foreground">
            <span className="tabular-nums">{list.length} منتج متاح</span>
            {hasAnyRefinement && (
              <button
                type="button"
                onClick={resetAllFilters}
                className="text-primary underline-offset-4 hover:underline"
              >
                مسح الفلاتر
              </button>
            )}
          </div>
        </div>

        {/* Active removable filter summary row */}
        {(activeFiltersCount > 0 || Boolean(q)) && (
          <div className="no-scrollbar mt-3 flex items-center gap-1.5 overflow-x-auto pb-0.5">
            {q && <FilterChip label={`بحث: ${q}`} onClear={() => update({ q: "" })} />}
            {activeBrand && (
              <FilterChip label={`الماركة: ${activeBrand.name}`} onClear={() => update({ brand: "" })} />
            )}
            {min && <FilterChip label={`من ${min}`} onClear={() => update({ min: "" })} />}
            {max && <FilterChip label={`إلى ${max}`} onClear={() => update({ max: "" })} />}
            {stock === "1" && (
              <FilterChip label="المتوفر فقط" onClear={() => update({ stock: "" })} />
            )}
            {deals === "1" && (
              <FilterChip label="عليه خصم" onClear={() => update({ deals: "" })} />
            )}
            {rating && (
              <FilterChip label={`★ ${rating} فأعلى`} onClear={() => update({ rating: "" })} />
            )}
            {onlyNew === "1" && (
              <FilterChip label="وصل حديثاً" onClear={() => update({ new: "" })} />
            )}
          </div>
        )}

        {/* Subcategory quick-browse circles when inside a category */}
        {subCats.length > 0 && subParent && (
          <div className="no-scrollbar -mx-3.5 mt-4 flex gap-3 overflow-x-auto px-3.5 pb-1 md:mx-0 md:px-0">
            <button
              type="button"
              onClick={() => update({ category: subParent.slug })}
              className="flex w-16 shrink-0 flex-col items-center gap-1.5 transition-transform active:scale-95"
            >
              <span
                className={`flex h-14 w-14 items-center justify-center overflow-hidden rounded-full border-2 text-[11px] font-extrabold shadow-soft transition-all duration-200 ${
                  category === subParent.slug
                    ? "border-primary bg-secondary text-primary ring-2 ring-primary/20"
                    : "border-border bg-card text-muted-foreground hover:border-primary/60"
                }`}
              >
                {subParent.image || subParent.cover_image ? (
                  <SmartImage
                    paths={[subParent.image ?? subParent.cover_image!]}
                    fallback={fallbackFor(subParent.slug)}
                    alt={subParent.name}
                    size="card"
                    width={56}
                    height={56}
                    sizes="56px"
                    className="h-full w-full object-cover"
                  />
                ) : (
                  "الكل"
                )}
              </span>
              <span className="line-clamp-1 text-[10px] font-bold text-foreground">الكل</span>
            </button>
            {subCats.map((s) => (
              <button
                key={s.id}
                type="button"
                onClick={() => update({ category: s.slug })}
                className="flex w-16 shrink-0 flex-col items-center gap-1.5 transition-transform active:scale-95"
              >
                <span
                  className={`h-14 w-14 overflow-hidden rounded-full border-2 shadow-soft transition-all duration-200 ${
                    category === s.slug
                      ? "border-primary ring-2 ring-primary/20"
                      : "border-border hover:border-primary/60"
                  }`}
                >
                  <SmartImage
                    paths={s.image ? [s.image] : s.cover_image ? [s.cover_image] : []}
                    fallback={fallbackFor(s.slug)}
                    alt={s.name}
                    size="card"
                    width={56}
                    height={56}
                    sizes="56px"
                    className="h-full w-full object-cover"
                  />
                </span>
                <span className="line-clamp-1 text-[10px] font-bold text-foreground">{s.name}</span>
              </button>
            ))}
          </div>
        )}

        {/* Product Grid / Loading / Empty State */}
        {isLoading ? (
          <div
            className={`mt-5 grid gap-3.5 md:mt-6 md:gap-5 ${
              columns === 3 ? "grid-cols-3 lg:grid-cols-5" : "grid-cols-2 lg:grid-cols-4"
            }`}
          >
            {Array.from({ length: 8 }).map((_, i) => (
              <div
                key={i}
                className="flex flex-col gap-3 rounded-2xl border border-border bg-card p-3 shadow-soft"
              >
                <div className="aspect-[4/5] animate-pulse rounded-xl bg-muted" />
                <div className="h-4 w-2/3 animate-pulse rounded bg-muted" />
                <div className="h-4 w-1/3 animate-pulse rounded bg-muted" />
              </div>
            ))}
          </div>
        ) : list.length === 0 ? (
          <div className="mt-10 rounded-3xl border border-border bg-card p-10 text-center shadow-soft">
            <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-secondary text-primary">
              <Search className="h-6 w-6" />
            </div>
            <p className="mt-4 font-display text-base font-extrabold text-foreground">
              لا توجد منتجات مطابقة لبحثك
            </p>
            <p className="mx-auto mt-1 max-w-sm text-xs leading-relaxed text-muted-foreground">
              جرّب تغيير كلمات البحث أو إزالة بعض معايير التصفية لتظهر المنتجات المتاحة.
            </p>
            <button
              type="button"
              onClick={resetAllFilters}
              className="mt-6 rounded-full bg-foreground px-7 py-3 text-xs font-extrabold text-background shadow-soft transition-all duration-200 hover:opacity-90 active:scale-95"
            >
              إعادة ضبط الفلاتر
            </button>
          </div>
        ) : (
          <>
            <ProductGrid
              products={displayedList}
              categories={categories}
              paginate={false}
              className="mt-4 md:mt-6"
            />
            {hasMoreToDisplay && (
              <div ref={loadMoreRef} className="mt-10 flex flex-col items-center justify-center gap-2 py-4">
                <button
                  type="button"
                  onClick={() =>
                    setVisibleCount((prev) => Math.min(prev + BATCH_SIZE, totalListLength))
                  }
                  className="inline-flex items-center gap-2 rounded-full border border-border/80 bg-card px-6 py-2.5 text-xs font-bold text-foreground shadow-soft transition-colors hover:border-foreground/40 active:scale-95"
                >
                  <span className="tabular-nums">
                    عرض المزيد ({displayedList.length} من {list.length})
                  </span>
                </button>
              </div>
            )}
          </>
        )}

        <ExploreMore categories={categories} active={activeCat} />

        <AdStrip placement="strip" />
      </div>

      {/* Interactive Filter & Sort Bottom Sheet (Mobile) / Modal (Desktop) */}
      <CatalogFilterSheet
        sheet={activeSheet}
        onClose={() => setActiveSheet(null)}
        sort={sort}
        category={category}
        brand={brand}
        min={min}
        max={max}
        stock={stock}
        deals={deals}
        rating={rating}
        onlyNew={onlyNew}
        categories={categories}
        brands={brands}
        resultCount={list.length}
        onUpdate={(patch) => update(patch)}
        onResetAll={resetAllFilters}
      />
    </div>
  );
}

/** Removable active filter tag */
function FilterChip({ label, onClear }: { label: string; onClear: () => void }) {
  return (
    <span className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border border-border/80 bg-secondary/80 px-3 py-1 text-[11px] font-bold text-foreground">
      <span>{label}</span>
      <button
        type="button"
        onClick={onClear}
        aria-label={`إزالة ${label}`}
        className="flex h-4 w-4 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-foreground/10 hover:text-foreground active:scale-95"
      >
        <X className="h-3 w-3" />
      </button>
    </span>
  );
}
