import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigate } from "@tanstack/react-router";
import { ArrowLeft, Search, Tag, X } from "lucide-react";
import { useProducts, useCategories, priceOf } from "@/lib/store";
import { useBrands } from "@/lib/brands";
import { useCurrency } from "@/lib/currency";
import { normalizeArabic } from "@/lib/search";
import { filterInstantSearchProducts, pushRecentSearch } from "@/lib/catalog-helpers";
import { SmartImage } from "@/components/SmartImage";
import { fallbackFor } from "@/lib/images";

export const RECENT_SEARCHES_KEY = "ehab-recent-searches-v1";

export function loadRecentSearches(): string[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(RECENT_SEARCHES_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed)
      ? parsed.filter((x): x is string => typeof x === "string" && x.trim().length > 0).slice(0, 6)
      : [];
  } catch {
    return [];
  }
}

export function saveRecentSearches(items: string[]) {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(RECENT_SEARCHES_KEY, JSON.stringify(items));
  } catch {
    /* ignore storage quota / private mode */
  }
}

export function HeaderSearchBox() {
  const [query, setQuery] = useState("");
  const [focused, setFocused] = useState(false);
  const [activeIndex, setActiveIndex] = useState(-1);
  const containerRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const navigate = useNavigate();

  const { data: products = [] } = useProducts();
  const { data: categories = [] } = useCategories();
  const { data: brands = [] } = useBrands();
  const { formatUnit } = useCurrency();

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        if (window.innerWidth >= 768 && inputRef.current) {
          e.preventDefault();
          inputRef.current.focus();
          setFocused(true);
        }
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  useEffect(() => {
    if (!focused) return undefined;
    const onMouseDown = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setFocused(false);
      }
    };
    document.addEventListener("mousedown", onMouseDown);
    return () => document.removeEventListener("mousedown", onMouseDown);
  }, [focused]);

  const catById = useMemo(() => new Map(categories.map((c) => [c.id, c])), [categories]);
  const brandById = useMemo(() => new Map(brands.map((b) => [b.id, b])), [brands]);

  const { items: results, total } = useMemo(
    () =>
      filterInstantSearchProducts(products, categories, brands, query, {
        limit: 6,
      }),
    [products, categories, brands, query],
  );

  const matchedCategories = useMemo(() => {
    const trimmed = query.trim();
    if (!trimmed) return [];
    const normQ = normalizeArabic(trimmed);
    return categories.filter((c) => normalizeArabic(c.name).includes(normQ)).slice(0, 3);
  }, [categories, query]);

  useEffect(() => {
    setActiveIndex(-1);
  }, [query]);

  const recordSearch = useCallback((term: string) => {
    const next = pushRecentSearch(loadRecentSearches(), term, 6);
    saveRecentSearches(next);
  }, []);

  const submitSearch = useCallback(
    (overrideTerm?: string) => {
      const term = (overrideTerm ?? query).trim();
      if (!term) return;
      recordSearch(term);
      setFocused(false);
      inputRef.current?.blur();
      void navigate({
        to: "/products",
        search: { q: term } as never,
      });
    },
    [navigate, query, recordSearch],
  );

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Escape") {
      setFocused(false);
      inputRef.current?.blur();
      return;
    }
    if (e.key === "ArrowDown" && results.length > 0) {
      e.preventDefault();
      setActiveIndex((prev) => (prev + 1) % results.length);
      return;
    }
    if (e.key === "ArrowUp" && results.length > 0) {
      e.preventDefault();
      setActiveIndex((prev) => (prev <= 0 ? results.length - 1 : prev - 1));
      return;
    }
    if (e.key === "Enter") {
      e.preventDefault();
      const selected = activeIndex >= 0 ? results[activeIndex] : undefined;
      if (selected) {
        if (query.trim()) recordSearch(query);
        setFocused(false);
        inputRef.current?.blur();
        void navigate({ to: "/product/$slug", params: { slug: selected.slug } });
      } else {
        submitSearch();
      }
    }
  };

  const trimmed = query.trim();
  const showResults = focused && trimmed.length > 0;

  return (
    <div ref={containerRef} className="relative w-full max-w-xl">
      <form
        role="search"
        onSubmit={(e) => {
          e.preventDefault();
          submitSearch();
        }}
        className={`flex h-11 items-center rounded-2xl border transition-all duration-200 ${
          focused
            ? "border-gold bg-card shadow-soft ring-2 ring-gold/20"
            : "border-border/80 bg-secondary/45 hover:border-border hover:bg-secondary/65"
        }`}
      >
        <Search
          strokeWidth={1.75}
          className={`ms-3.5 h-4 w-4 shrink-0 transition-colors ${
            focused ? "text-gold" : "text-muted-foreground"
          }`}
        />
        <input
          ref={inputRef}
          type="search"
          value={query}
          onFocus={() => setFocused(true)}
          onChange={(e) => {
            setQuery(e.target.value);
            if (!focused) setFocused(true);
          }}
          onKeyDown={handleKeyDown}
          placeholder="ابحث عن منتج، ماركة أو كود…"
          aria-label="بحث في منتجات المتجر"
          aria-expanded={showResults}
          aria-autocomplete="list"
          className="h-full min-w-0 flex-1 bg-transparent px-2.5 text-sm font-medium text-foreground outline-none placeholder:text-muted-foreground/75 [&::-webkit-search-cancel-button]:hidden"
        />
        {query && (
          <button
            type="button"
            onClick={() => {
              setQuery("");
              inputRef.current?.focus();
            }}
            aria-label="مسح نص البحث"
            className="me-1 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground"
          >
            <X strokeWidth={1.75} className="h-3.5 w-3.5" />
          </button>
        )}
        <button
          type="submit"
          aria-label="تنفيذ البحث"
          className="me-1.5 flex h-8 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-xl bg-primary/10 px-3 text-xs font-bold text-primary transition-colors hover:bg-primary hover:text-primary-foreground"
        >
          <span>بحث</span>
        </button>
      </form>

      {/* Inline search matches — appears ONLY while typing, never on empty click */}
      {showResults && (
        <div
          className="absolute inset-x-0 top-[calc(100%+8px)] z-50 overflow-hidden rounded-2xl border border-border bg-card shadow-lift animate-in fade-in-50 zoom-in-98 duration-150"
          role="listbox"
          aria-label="نتائج البحث السريع"
        >
          <div className="max-h-[68vh] overflow-y-auto p-3.5">
            <div className="space-y-3">
              {matchedCategories.length > 0 && (
                <div className="flex flex-wrap items-center gap-1.5 border-b border-border/60 pb-2.5">
                  <span className="text-[11px] font-bold text-muted-foreground">أقسام:</span>
                  {matchedCategories.map((c) => (
                    <Link
                      key={c.id}
                      to="/products"
                      search={{ category: c.slug }}
                      onClick={() => setFocused(false)}
                      className="inline-flex items-center gap-1 rounded-lg border border-gold/35 bg-gold-soft px-2.5 py-1 text-xs font-bold text-foreground transition-colors hover:border-gold"
                    >
                      <Tag className="h-3 w-3 text-gold" />
                      <span>{c.name}</span>
                    </Link>
                  ))}
                </div>
              )}

              {results.length === 0 ? (
                <div className="py-7 text-center">
                  <p className="text-sm font-bold text-foreground">
                    لا توجد نتائج مطابقة لـ &quot;{trimmed}&quot;
                  </p>
                  <p className="mt-1 text-xs text-muted-foreground">
                    جرّب كلمة أخرى أو تصفح الأقسام المميزة في المتجر
                  </p>
                </div>
              ) : (
                <div className="space-y-1">
                  <div className="flex items-center justify-between px-1 pb-1 text-[11px] text-muted-foreground">
                    <span className="font-bold tabular-nums">النتائج ({total})</span>
                    <button
                      type="button"
                      onClick={() => submitSearch()}
                      className="inline-flex items-center gap-1 font-bold text-gold hover:underline"
                    >
                      <span>عرض الكل</span>
                      <ArrowLeft className="h-3 w-3" />
                    </button>
                  </div>

                  {results.map((product, idx) => {
                    const cat = product.category_id ? catById.get(product.category_id) : undefined;
                    const brand = product.brand_id ? brandById.get(product.brand_id) : undefined;
                    const metaParts = [brand?.name, cat?.name].filter(Boolean);
                    const isHighlighted = idx === activeIndex;

                    return (
                      <Link
                        key={product.id}
                        to="/product/$slug"
                        params={{ slug: product.slug }}
                        role="option"
                        aria-selected={isHighlighted}
                        onMouseEnter={() => setActiveIndex(idx)}
                        onClick={() => {
                          recordSearch(trimmed);
                          setFocused(false);
                        }}
                        className={`flex items-center gap-3 rounded-xl p-2 transition-colors ${
                          isHighlighted ? "bg-secondary/85" : "hover:bg-secondary/55"
                        }`}
                      >
                        <div className="h-12 w-12 shrink-0 overflow-hidden rounded-xl border border-border/75 bg-background">
                          <SmartImage
                            paths={product.images}
                            fallback={fallbackFor(cat?.slug)}
                            alt={product.name}
                            size="card"
                            width={48}
                            height={48}
                            sizes="48px"
                            className="h-full w-full object-cover"
                          />
                        </div>

                        <div className="min-w-0 flex-1">
                          <p className="line-clamp-1 text-xs font-bold text-foreground sm:text-sm">
                            {product.name}
                          </p>
                          {metaParts.length > 0 && (
                            <p className="mt-0.5 line-clamp-1 text-[11px] text-muted-foreground">
                              {metaParts.join(" · ")}
                            </p>
                          )}
                        </div>

                        <div className="shrink-0 text-end">
                          <p className="text-xs font-extrabold tabular-nums text-primary">
                            {formatUnit(product.id, priceOf(product))}
                          </p>
                          {product.stock <= 0 && (
                            <p className="mt-0.5 text-[10px] font-bold text-destructive">
                              نفدت الكمية
                            </p>
                          )}
                        </div>
                      </Link>
                    );
                  })}
                </div>
              )}
            </div>
          </div>

          {results.length > 0 && (
            <div className="border-t border-border/70 bg-muted/30 p-2.5">
              <button
                type="button"
                onClick={() => submitSearch()}
                className="flex w-full items-center justify-center gap-1.5 rounded-xl gradient-gold py-2 text-xs font-extrabold text-primary-foreground shadow-soft transition-opacity hover:opacity-95"
              >
                <span className="tabular-nums">
                  عرض جميع النتائج ({total}) لـ &quot;{trimmed}&quot;
                </span>
                <ArrowLeft className="h-3.5 w-3.5" />
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
