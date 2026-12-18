import { useEffect, useMemo, useState } from "react";
import { Check, Search, SlidersHorizontal, Star, X } from "lucide-react";
import { SmartImage } from "@/components/SmartImage";
import { defaultProductImage } from "@/lib/images";
import type { Brand } from "@/lib/brands";
import type { Category } from "@/lib/store";
import { SORT_OPTIONS, type SortKey } from "@/lib/products-toolbar-helpers";

export type ActiveFilterSheet = "sort" | "brand" | "category" | "price" | "filters" | null;

export interface CatalogFilterSheetProps {
  sheet: ActiveFilterSheet;
  onClose: () => void;
  sort: SortKey;
  category: string;
  brand: string;
  min: string;
  max: string;
  stock: string;
  deals: string;
  rating: string;
  onlyNew: string;
  categories: Category[];
  brands: Brand[];
  resultCount: number;
  onUpdate: (patch: {
    sort?: SortKey;
    category?: string;
    brand?: string;
    min?: string;
    max?: string;
    stock?: string;
    deals?: string;
    rating?: string;
    new?: string;
  }) => void;
  onResetAll: () => void;
}

const SHEET_TITLES: Record<Exclude<ActiveFilterSheet, null>, string> = {
  sort: "الترتيب حسب",
  brand: "اختر الماركة",
  category: "اختر القسم",
  price: "نطاق السعر",
  filters: "خيارات التصفية",
};

export function CatalogFilterSheet({
  sheet,
  onClose,
  sort,
  category,
  brand,
  min,
  max,
  stock,
  deals,
  rating,
  onlyNew,
  categories,
  brands,
  resultCount,
  onUpdate,
  onResetAll,
}: CatalogFilterSheetProps) {
  const [brandQuery, setBrandQuery] = useState("");
  const [draftMin, setDraftMin] = useState(min);
  const [draftMax, setDraftMax] = useState(max);

  useEffect(() => {
    setDraftMin(min);
    setDraftMax(max);
  }, [min, max, sheet]);

  useEffect(() => {
    setBrandQuery("");
  }, [sheet]);

  useEffect(() => {
    if (!sheet) return undefined;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [sheet, onClose]);

  const activeCategories = useMemo(
    () =>
      categories
        .filter((c) => c.is_active !== false && c.slug !== "brands")
        .sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0)),
    [categories],
  );

  const filteredBrands = useMemo(() => {
    const active = brands.filter((b) => b.is_active !== false);
    const q = brandQuery.trim().toLowerCase();
    if (!q) return active;
    return active.filter((b) => b.name.toLowerCase().includes(q) || b.slug.toLowerCase().includes(q));
  }, [brands, brandQuery]);

  if (!sheet) return null;

  const title = SHEET_TITLES[sheet];

  return (
    <div
      className="fixed inset-0 z-[75] flex items-end justify-center sm:items-center sm:p-4 animate-in fade-in duration-150"
      role="dialog"
      aria-modal="true"
      aria-label={title}
    >
      <div
        className="fixed inset-0 bg-black/45 backdrop-blur-xs"
        onClick={onClose}
      />
      <div className="relative z-10 flex max-h-[82vh] w-full flex-col overflow-hidden rounded-t-3xl border-t border-border bg-card text-card-foreground shadow-lift sm:max-w-md sm:rounded-3xl sm:border animate-in slide-in-from-bottom sm:zoom-in-95 duration-200">
        {/* Mobile grab handle */}
        <div className="mx-auto mt-2.5 h-1.5 w-10 rounded-full bg-border sm:hidden" aria-hidden="true" />

        {/* Sheet Header */}
        <div className="flex items-center justify-between border-b border-border/70 px-5 py-3.5">
          <div className="flex items-center gap-2">
            <SlidersHorizontal strokeWidth={1.9} className="h-4 w-4 text-primary" aria-hidden="true" />
            <h2 className="font-display text-base font-extrabold text-foreground">{title}</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="إغلاق"
            className="flex h-8 w-8 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground"
          >
            <X strokeWidth={1.9} className="h-4 w-4" />
          </button>
        </div>

        {/* Sheet Body */}
        <div className="no-scrollbar flex-1 overflow-y-auto px-5 py-4">
          {sheet === "sort" && (
            <div className="space-y-1.5" role="radiogroup" aria-label="الترتيب">
              {SORT_OPTIONS.map((opt) => {
                const selected = sort === opt.value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    role="radio"
                    aria-checked={selected}
                    onClick={() => {
                      onUpdate({ sort: opt.value });
                      onClose();
                    }}
                    className={`flex min-h-[46px] w-full items-center justify-between rounded-2xl border px-4 py-2.5 text-sm font-bold transition-colors ${
                      selected
                        ? "border-primary bg-primary/8 text-primary"
                        : "border-border/70 bg-background text-foreground hover:border-primary/40"
                    }`}
                  >
                    <span>{opt.label}</span>
                    {selected && <Check strokeWidth={2.5} className="h-4 w-4 shrink-0 text-primary" />}
                  </button>
                );
              })}
            </div>
          )}

          {sheet === "brand" && (
            <div className="space-y-3">
              {brands.length > 6 && (
                <div className="relative">
                  <Search
                    strokeWidth={1.8}
                    className="pointer-events-none absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"
                  />
                  <input
                    type="search"
                    value={brandQuery}
                    onChange={(e) => setBrandQuery(e.target.value)}
                    placeholder="ابحث عن ماركة…"
                    aria-label="ابحث عن ماركة"
                    className="h-10 w-full rounded-xl border border-border bg-background pe-3 ps-9 text-xs font-semibold text-foreground outline-none focus:border-primary"
                  />
                </div>
              )}

              <div className="space-y-1.5">
                <button
                  type="button"
                  onClick={() => {
                    onUpdate({ brand: "" });
                    onClose();
                  }}
                  className={`flex min-h-[44px] w-full items-center justify-between rounded-2xl border px-4 py-2 text-sm font-bold transition-colors ${
                    !brand
                      ? "border-primary bg-primary/8 text-primary"
                      : "border-border/70 bg-background text-foreground hover:border-primary/40"
                  }`}
                >
                  <span>جميع الماركات</span>
                  {!brand && <Check strokeWidth={2.5} className="h-4 w-4 text-primary" />}
                </button>

                {filteredBrands.length === 0 ? (
                  <p className="py-6 text-center text-xs font-medium text-muted-foreground">
                    لا توجد ماركات متاحة حالياً
                  </p>
                ) : (
                  filteredBrands.map((b) => {
                    const selected = brand === b.slug || brand === b.id;
                    return (
                      <button
                        key={b.id}
                        type="button"
                        onClick={() => {
                          onUpdate({ brand: b.slug });
                          onClose();
                        }}
                        className={`flex min-h-[44px] w-full items-center justify-between gap-3 rounded-2xl border px-3.5 py-2 text-sm font-bold transition-colors ${
                          selected
                            ? "border-primary bg-primary/8 text-primary"
                            : "border-border/70 bg-background text-foreground hover:border-primary/40"
                        }`}
                      >
                        <span className="flex min-w-0 items-center gap-2.5">
                          {b.image && (
                            <span className="flex h-7 w-7 shrink-0 items-center justify-center overflow-hidden rounded-full border border-border/70 bg-white p-0.5">
                              <SmartImage
                                paths={[b.image]}
                                fallback={defaultProductImage}
                                alt={b.name}
                                size="card"
                                className="h-full w-full object-contain"
                              />
                            </span>
                          )}
                          <span className="truncate">{b.name}</span>
                        </span>
                        {selected && <Check strokeWidth={2.5} className="h-4 w-4 shrink-0 text-primary" />}
                      </button>
                    );
                  })
                )}
              </div>
            </div>
          )}

          {sheet === "category" && (
            <div className="space-y-1.5">
              <button
                type="button"
                onClick={() => {
                  onUpdate({ category: "" });
                  onClose();
                }}
                className={`flex min-h-[44px] w-full items-center justify-between rounded-2xl border px-4 py-2 text-sm font-bold transition-colors ${
                  !category
                    ? "border-primary bg-primary/8 text-primary"
                    : "border-border/70 bg-background text-foreground hover:border-primary/40"
                }`}
              >
                <span>جميع الأقسام</span>
                {!category && <Check strokeWidth={2.5} className="h-4 w-4 text-primary" />}
              </button>

              {activeCategories.length === 0 ? (
                <p className="py-6 text-center text-xs font-medium text-muted-foreground">
                  لا توجد أقسام متاحة حالياً
                </p>
              ) : (
                activeCategories.map((c) => {
                  const selected = category === c.slug;
                  return (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() => {
                        onUpdate({ category: c.slug });
                        onClose();
                      }}
                      className={`flex min-h-[44px] w-full items-center justify-between gap-2 rounded-2xl border px-4 py-2 text-sm font-bold transition-colors ${
                        selected
                          ? "border-primary bg-primary/8 text-primary"
                          : "border-border/70 bg-background text-foreground hover:border-primary/40"
                      }`}
                    >
                      <span className="truncate">
                        {c.parent_id ? "↳ " : ""}
                        {c.name}
                      </span>
                      {selected && <Check strokeWidth={2.5} className="h-4 w-4 shrink-0 text-primary" />}
                    </button>
                  );
                })
              )}
            </div>
          )}

          {sheet === "price" && (
            <div className="space-y-4">
              <div className="grid grid-cols-2 gap-3">
                <label className="block">
                  <span className="text-xs font-bold text-muted-foreground">أقل سعر</span>
                  <input
                    type="number"
                    min="0"
                    inputMode="numeric"
                    value={draftMin}
                    onChange={(e) => setDraftMin(e.target.value)}
                    placeholder="0"
                    className="mt-1.5 h-11 w-full rounded-xl border border-border bg-background px-3.5 text-sm font-bold tabular-nums text-foreground outline-none focus:border-primary"
                  />
                </label>
                <label className="block">
                  <span className="text-xs font-bold text-muted-foreground">أعلى سعر</span>
                  <input
                    type="number"
                    min="0"
                    inputMode="numeric"
                    value={draftMax}
                    onChange={(e) => setDraftMax(e.target.value)}
                    placeholder="بدون حد"
                    className="mt-1.5 h-11 w-full rounded-xl border border-border bg-background px-3.5 text-sm font-bold tabular-nums text-foreground outline-none focus:border-primary"
                  />
                </label>
              </div>

              <div className="flex items-center gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => {
                    onUpdate({ min: draftMin.trim(), max: draftMax.trim() });
                    onClose();
                  }}
                  className="flex-1 rounded-2xl bg-foreground py-3 text-xs font-extrabold text-background transition-opacity hover:opacity-90 active:scale-[0.99]"
                >
                  تطبيق السعر
                </button>
                {(min || max) && (
                  <button
                    type="button"
                    onClick={() => {
                      setDraftMin("");
                      setDraftMax("");
                      onUpdate({ min: "", max: "" });
                      onClose();
                    }}
                    className="rounded-2xl border border-border bg-background px-4 py-3 text-xs font-bold text-muted-foreground hover:text-foreground"
                  >
                    مسح
                  </button>
                )}
              </div>
            </div>
          )}

          {sheet === "filters" && (
            <div className="space-y-5">
              {/* Quick toggles */}
              <div className="space-y-2">
                <p className="text-xs font-bold text-muted-foreground">خيارات سريعة</p>
                <div className="grid grid-cols-1 gap-2">
                  {[
                    {
                      label: "المنتجات المتوفرة فقط",
                      active: stock === "1",
                      onToggle: () => onUpdate({ stock: stock === "1" ? "" : "1" }),
                    },
                    {
                      label: "منتجات عليها خصم وعروض",
                      active: deals === "1",
                      onToggle: () => onUpdate({ deals: deals === "1" ? "" : "1" }),
                    },
                    {
                      label: "وصل حديثاً (آخر 30 يوماً)",
                      active: onlyNew === "1",
                      onToggle: () => onUpdate({ new: onlyNew === "1" ? "" : "1" }),
                    },
                  ].map((item) => (
                    <button
                      key={item.label}
                      type="button"
                      onClick={item.onToggle}
                      aria-pressed={item.active}
                      className={`flex min-h-[44px] items-center justify-between rounded-2xl border px-4 py-2.5 text-sm font-bold transition-colors ${
                        item.active
                          ? "border-primary bg-primary/8 text-primary"
                          : "border-border/70 bg-background text-foreground hover:border-primary/40"
                      }`}
                    >
                      <span>{item.label}</span>
                      <span
                        className={`flex h-5 w-5 items-center justify-center rounded-md border ${
                          item.active
                            ? "border-primary bg-primary text-primary-foreground"
                            : "border-border bg-card"
                        }`}
                      >
                        {item.active && <Check strokeWidth={3} className="h-3.5 w-3.5" />}
                      </span>
                    </button>
                  ))}
                </div>
              </div>

              {/* Rating */}
              <div className="space-y-2">
                <p className="text-xs font-bold text-muted-foreground">التقييم</p>
                <div className="grid grid-cols-3 gap-2">
                  {[
                    { value: "", label: "الكل" },
                    { value: "4", label: "4 فأعلى" },
                    { value: "3", label: "3 فأعلى" },
                  ].map((r) => {
                    const selected = rating === r.value;
                    return (
                      <button
                        key={r.label}
                        type="button"
                        onClick={() => onUpdate({ rating: r.value })}
                        className={`flex min-h-[42px] items-center justify-center gap-1 rounded-xl border px-2 py-2 text-xs font-bold transition-colors ${
                          selected
                            ? "border-primary bg-primary/10 text-primary"
                            : "border-border/70 bg-background text-foreground hover:border-primary/40"
                        }`}
                      >
                        {r.value && <Star className="h-3.5 w-3.5 fill-gold text-gold" />}
                        <span>{r.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Footer Actions for multi-select filters sheet */}
        {sheet === "filters" && (
          <div className="flex items-center gap-2 border-t border-border/70 bg-card px-5 py-3.5 pb-[max(0.9rem,env(safe-area-inset-bottom))]">
            <button
              type="button"
              onClick={onClose}
              className="flex-1 rounded-2xl bg-foreground py-3 text-xs font-extrabold text-background tabular-nums transition-opacity hover:opacity-90"
            >
              عرض النتائج ({resultCount})
            </button>
            <button
              type="button"
              onClick={() => {
                onResetAll();
                onClose();
              }}
              className="rounded-2xl border border-border bg-background px-4 py-3 text-xs font-bold text-muted-foreground hover:text-foreground"
            >
              إعادة ضبط
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
