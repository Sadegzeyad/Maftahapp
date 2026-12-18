import { useEffect, useMemo, useRef, useState } from "react";
import { Link } from "@tanstack/react-router";
import { ChevronDown, ChevronLeft, Sparkles } from "lucide-react";
import { SmartImage } from "@/components/SmartImage";
import { fallbackFor } from "@/lib/images";
import type { Brand } from "@/lib/brands";
import {
  categoryTreeIds,
  childrenOf,
  type Category,
  type Product,
  type ProductCategoryLink,
} from "@/lib/store";
import {
  BRANDS_TAB_ID,
  BRAND_ALPHABET,
  buildMobileCategorySidebarTabs,
  groupBrandsByLetter,
  mergeAndDedupeBrands,
  type BrandLetterKey,
  type UnifiedBrandItem,
} from "@/lib/mobile-categories-helpers";

type MobileCategoriesViewProps = {
  categories: Category[];
  brands: Brand[];
  products: Product[];
  links: ProductCategoryLink[];
  isLoading: boolean;
};

function BrandLogoTile({ brand }: { brand: UnifiedBrandItem }) {
  return (
    <Link
      to="/products"
      search={{ category: brand.slug }}
      aria-label={brand.name}
      className="flex aspect-[3/4] flex-col items-center justify-center overflow-hidden rounded-xl border border-border/35 bg-card p-2 text-center shadow-[0_1px_4px_rgba(0,0,0,0.04)] transition-transform duration-150 active:scale-95"
    >
      {brand.image ? (
        <SmartImage
          paths={[brand.image]}
          fallback={fallbackFor(brand.slug)}
          alt={brand.name}
          size="card"
          className="h-full w-full object-contain p-1"
        />
      ) : (
        <span className="line-clamp-3 break-words text-xs font-extrabold tracking-tight text-foreground">
          {brand.name}
        </span>
      )}
    </Link>
  );
}

/**
 * NiceOne-inspired mobile split-pane Categories & Brands explorer (< md).
 * - Right rail (RTL start): "الماركات" + active root categories, with start-edge accent bar.
 * - Left pane (RTL end):
 *   - Brands tab: dense continuous 3-column white logo grid + far-left A–Z / # quick-jump index rail.
 *   - Category tabs: top banner + stacked "جميع المنتجات" & expandable subcategories + related brands.
 */
const EMPTY_CATEGORIES: Category[] = [];
const EMPTY_BRANDS: Brand[] = [];
const EMPTY_PRODUCTS: Product[] = [];
const EMPTY_LINKS: ProductCategoryLink[] = [];

export function MobileCategoriesView({
  categories,
  brands,
  products,
  links,
  isLoading,
}: MobileCategoriesViewProps) {
  // Defer offline localStorage-hydrated lists until client mount to prevent SSR/client hydration mismatch
  const [hydrated, setHydrated] = useState(false);
  useEffect(() => {
    setHydrated(true);
  }, []);

  const safeCategories = hydrated ? categories : EMPTY_CATEGORIES;
  const safeBrands = hydrated ? brands : EMPTY_BRANDS;
  const safeProducts = hydrated ? products : EMPTY_PRODUCTS;
  const safeLinks = hydrated ? links : EMPTY_LINKS;
  const effectiveLoading = !hydrated || isLoading;

  const sidebarTabs = useMemo(
    () => buildMobileCategorySidebarTabs(safeCategories),
    [safeCategories],
  );
  const allBrands = useMemo(
    () => mergeAndDedupeBrands(safeBrands, safeCategories),
    [safeBrands, safeCategories],
  );
  const brandGroups = useMemo(() => groupBrandsByLetter(allBrands), [allBrands]);
  const availableLetters = useMemo(
    () => new Set<BrandLetterKey>(brandGroups.map((g) => g.letter)),
    [brandGroups],
  );

  // Flatten groups in A–Z/# order while marking the first brand of each letter as its scroll anchor
  const orderedBrandsWithAnchors = useMemo(() => {
    const flat: { brand: UnifiedBrandItem; anchorLetter: BrandLetterKey | null }[] = [];
    for (const group of brandGroups) {
      group.brands.forEach((brand, idx) => {
        flat.push({ brand, anchorLetter: idx === 0 ? group.letter : null });
      });
    }
    return flat;
  }, [brandGroups]);

  const [selectedTabId, setSelectedTabId] = useState<string>(BRANDS_TAB_ID);
  const [activeLetter, setActiveLetter] = useState<BrandLetterKey | null>(null);
  const [expandedSubs, setExpandedSubs] = useState<Record<string, boolean>>({});
  const letterAnchorRefs = useRef<Partial<Record<BrandLetterKey, HTMLDivElement | null>>>({});

  const activeTab = useMemo(() => {
    const found = sidebarTabs.find((t) => t.id === selectedTabId);
    return found ?? sidebarTabs[0]!;
  }, [sidebarTabs, selectedTabId]);

  const activeCategory = activeTab.kind === "category" ? activeTab.category : null;

  const activeSubcategories = useMemo(
    () => (activeCategory ? childrenOf(safeCategories, activeCategory.id) : []),
    [safeCategories, activeCategory],
  );

  const categoryRelatedBrands = useMemo(() => {
    if (!activeCategory || allBrands.length === 0) return [];
    const treeIds = new Set(categoryTreeIds(safeCategories, activeCategory.id));
    const catProducts = safeProducts.filter(
      (p) =>
        (p.category_id && treeIds.has(p.category_id)) ||
        safeLinks.some((l) => l.product_id === p.id && treeIds.has(l.category_id)),
    );

    const matchedBrandIds = new Set<string>();
    for (const p of catProducts) {
      if (p.brand_id) matchedBrandIds.add(p.brand_id);
      for (const l of safeLinks) {
        if (l.product_id === p.id) matchedBrandIds.add(l.category_id);
      }
    }

    const matched = allBrands.filter((b) => matchedBrandIds.has(b.id));
    return (matched.length > 0 ? matched : allBrands).slice(0, 12);
  }, [activeCategory, allBrands, safeCategories, safeProducts, safeLinks]);

  const handleJumpToLetter = (letter: BrandLetterKey) => {
    if (!availableLetters.has(letter)) return;
    setActiveLetter(letter);
    const el = letterAnchorRefs.current[letter];
    if (el) {
      el.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  };

  const toggleSubExpand = (subId: string) => {
    setExpandedSubs((prev) => ({ ...prev, [subId]: !prev[subId] }));
  };

  return (
    <div
      data-testid="mobile-categories-split"
      className="flex h-[calc(100dvh-56px)] w-full overflow-hidden bg-muted/40 md:hidden"
    >
      {/* ==================== RIGHT RAIL (RTL START) ==================== */}
      <aside
        aria-label="أقسام المتجر"
        className="no-scrollbar h-full w-[106px] shrink-0 overflow-y-auto border-e border-border/55 bg-card pb-28"
      >
        <div role="tablist" aria-orientation="vertical" className="flex flex-col">
          {sidebarTabs.map((tab) => {
            const isSelected = tab.id === activeTab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={isSelected}
                onClick={() => {
                  setSelectedTabId(tab.id);
                  setActiveLetter(null);
                }}
                className={`relative flex min-h-[54px] w-full items-center justify-center px-2.5 py-3 text-center text-[13px] leading-snug transition-colors ${
                  isSelected
                    ? "bg-muted/45 font-extrabold text-foreground"
                    : "bg-card font-medium text-muted-foreground hover:text-foreground"
                }`}
              >
                {isSelected && (
                  <span
                    aria-hidden="true"
                    className="absolute inset-y-0 start-0 w-[3.5px] rounded-e-full bg-primary"
                  />
                )}
                <span className="line-clamp-2">{tab.label}</span>
              </button>
            );
          })}
        </div>
      </aside>

      {/* ==================== LEFT CONTENT PANE (RTL END) ==================== */}
      <section
        role="tabpanel"
        aria-label={activeTab.label}
        className="relative min-w-0 flex-1 overflow-hidden bg-muted/40"
      >
        {activeTab.kind === "brands" ? (
          <div className="relative flex h-full w-full">
            {/* Scrollable Dense 3-Column Brands Grid */}
            <div className="no-scrollbar h-full flex-1 overflow-y-auto ps-2.5 pe-6 pt-3 pb-28">
              {effectiveLoading ? (
                <div className="grid grid-cols-3 gap-2">
                  {Array.from({ length: 12 }).map((_, i) => (
                    <div key={i} className="aspect-[3/4] animate-pulse rounded-xl bg-card/80" />
                  ))}
                </div>
              ) : orderedBrandsWithAnchors.length === 0 ? (
                <div className="flex min-h-[280px] flex-col items-center justify-center rounded-2xl border border-dashed border-border/80 bg-card/90 p-6 text-center shadow-2xs">
                  <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-primary/10 text-primary">
                    <Sparkles className="h-5 w-5" aria-hidden="true" />
                  </div>
                  <p className="text-sm font-extrabold text-foreground">
                    الماركات والأقسام قيد التحديث
                  </p>
                  <p className="mt-1.5 max-w-[200px] text-xs leading-relaxed text-muted-foreground">
                    ستظهر جميع العلامات التجارية فور إضافتها من لوحة التحكم.
                  </p>
                  <Link
                    to="/products"
                    className="mt-4 inline-flex min-h-[40px] items-center justify-center rounded-full bg-primary px-5 text-xs font-bold text-primary-foreground shadow-2xs transition-opacity active:scale-95"
                  >
                    تصفح جميع المنتجات
                  </Link>
                </div>
              ) : (
                <div className="grid grid-cols-3 gap-2">
                  {orderedBrandsWithAnchors.map(({ brand, anchorLetter }) => (
                    <div
                      key={brand.id}
                      ref={
                        anchorLetter
                          ? (el) => {
                              letterAnchorRefs.current[anchorLetter] = el;
                            }
                          : undefined
                      }
                      data-letter-anchor={anchorLetter ?? undefined}
                      className="scroll-mt-3"
                    >
                      <BrandLogoTile brand={brand} />
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Far-Left Vertical A–Z / # Quick-Jump Index Rail */}
            <div
              aria-label="فهرس الماركات الأبجدي"
              className="absolute inset-y-2 end-0.5 z-10 flex w-5 flex-col items-center justify-between py-1 pb-24 select-none"
            >
              {BRAND_ALPHABET.map((letter) => {
                const hasBrands = availableLetters.has(letter);
                const isActive = activeLetter === letter;
                return (
                  <button
                    key={letter}
                    type="button"
                    disabled={!hasBrands}
                    onClick={() => handleJumpToLetter(letter)}
                    aria-label={`الانتقال إلى ماركات حرف ${letter}`}
                    className={`flex h-[18px] w-5 items-center justify-center rounded text-[10px] leading-none transition-colors ${
                      isActive
                        ? "font-extrabold text-primary"
                        : hasBrands
                          ? "font-bold text-muted-foreground hover:text-primary active:text-primary"
                          : "cursor-default font-medium text-muted-foreground/45"
                    }`}
                  >
                    {letter}
                  </button>
                );
              })}
            </div>
          </div>
        ) : activeCategory ? (
          <div className="no-scrollbar h-full overflow-y-auto px-3 pt-3 pb-28">
            <div className="space-y-3">
              {/* Optional Category Banner */}
              {(activeCategory.cover_image || activeCategory.image) && (
                <Link
                  to="/products"
                  search={{ category: activeCategory.slug }}
                  className="block overflow-hidden rounded-xl bg-card shadow-2xs"
                >
                  <div className="aspect-[16/6] w-full overflow-hidden bg-muted">
                    <SmartImage
                      paths={[activeCategory.cover_image || activeCategory.image || ""].filter(
                        Boolean,
                      )}
                      fallback={fallbackFor(activeCategory.slug)}
                      alt={activeCategory.name}
                      size="card"
                      className="h-full w-full object-cover"
                    />
                  </div>
                </Link>
              )}

              {/* Stacked White Card: جميع المنتجات + Direct Subcategories */}
              <div className="divide-y divide-border/50 overflow-hidden rounded-2xl bg-card shadow-2xs">
                <Link
                  to="/products"
                  search={{ category: activeCategory.slug }}
                  className="flex min-h-[48px] items-center justify-between px-4 py-3 text-[13.5px] font-extrabold text-foreground transition-colors active:bg-muted/50"
                >
                  <span>جميع المنتجات</span>
                  <ChevronLeft
                    strokeWidth={1.8}
                    className="h-4 w-4 shrink-0 text-muted-foreground/70"
                    aria-hidden="true"
                  />
                </Link>

                {activeSubcategories.map((sub) => {
                  const grandKids = childrenOf(safeCategories, sub.id);
                  const isExpanded = Boolean(expandedSubs[sub.id]);

                  if (grandKids.length === 0) {
                    return (
                      <Link
                        key={sub.id}
                        to="/products"
                        search={{ category: sub.slug }}
                        className="flex min-h-[48px] items-center justify-between px-4 py-3 text-[13.5px] font-medium text-foreground transition-colors active:bg-muted/50"
                      >
                        <span className="truncate">{sub.name}</span>
                        <ChevronLeft
                          strokeWidth={1.7}
                          className="h-4 w-4 shrink-0 text-muted-foreground/65"
                          aria-hidden="true"
                        />
                      </Link>
                    );
                  }

                  return (
                    <div key={sub.id}>
                      <button
                        type="button"
                        aria-expanded={isExpanded}
                        onClick={() => toggleSubExpand(sub.id)}
                        className="flex min-h-[48px] w-full items-center justify-between px-4 py-3 text-start text-[13.5px] font-medium text-foreground transition-colors active:bg-muted/50"
                      >
                        <span className="truncate">{sub.name}</span>
                        <ChevronDown
                          strokeWidth={1.7}
                          className={`h-4 w-4 shrink-0 text-muted-foreground/70 transition-transform duration-200 ${
                            isExpanded ? "rotate-180 text-primary" : ""
                          }`}
                          aria-hidden="true"
                        />
                      </button>

                      {isExpanded && (
                        <div className="border-t border-border/40 bg-muted/25 px-3 py-2">
                          <div className="flex flex-col divide-y divide-border/35">
                            <Link
                              to="/products"
                              search={{ category: sub.slug }}
                              className="flex min-h-[40px] items-center justify-between px-2 py-2 text-xs font-bold text-primary"
                            >
                              <span>الكل في {sub.name}</span>
                              <ChevronLeft className="h-3.5 w-3.5" aria-hidden="true" />
                            </Link>
                            {grandKids.map((gk) => (
                              <Link
                                key={gk.id}
                                to="/products"
                                search={{ category: gk.slug }}
                                className="flex min-h-[40px] items-center justify-between px-2 py-2 text-xs font-medium text-foreground/85 hover:text-primary"
                              >
                                <span className="truncate">{gk.name}</span>
                                <ChevronLeft
                                  className="h-3.5 w-3.5 text-muted-foreground/60"
                                  aria-hidden="true"
                                />
                              </Link>
                            ))}
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>

              {/* Related Brands Section Card */}
              {categoryRelatedBrands.length > 0 && (
                <div className="rounded-2xl bg-card p-3 shadow-2xs">
                  <div className="mb-2.5 flex items-center justify-between px-1">
                    <h2 className="font-sans text-[13.5px] font-extrabold text-foreground">
                      الماركات
                    </h2>
                    <button
                      type="button"
                      onClick={() => setSelectedTabId(BRANDS_TAB_ID)}
                      className="text-[11px] font-bold text-primary"
                    >
                      عرض الكل
                    </button>
                  </div>
                  <div className="grid grid-cols-3 gap-2">
                    {categoryRelatedBrands.map((brand) => (
                      <Link
                        key={brand.id}
                        to="/products"
                        search={{ category: brand.slug }}
                        aria-label={brand.name}
                        className="flex aspect-square items-center justify-center overflow-hidden rounded-xl border border-border/35 bg-background/60 p-2 text-center transition-transform active:scale-95"
                      >
                        {brand.image ? (
                          <SmartImage
                            paths={[brand.image]}
                            fallback={fallbackFor(brand.slug)}
                            alt={brand.name}
                            size="card"
                            className="h-full w-full object-contain"
                          />
                        ) : (
                          <span className="line-clamp-2 text-[11px] font-extrabold text-foreground">
                            {brand.name}
                          </span>
                        )}
                      </Link>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>
        ) : null}
      </section>
    </div>
  );
}
