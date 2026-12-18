import { useState, useMemo } from "react";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import {
  Search,
  CheckSquare,
  Square,
  RefreshCw,
  Megaphone,
  CheckCircle2,
  Clock,
  AlertTriangle,
  ExternalLink,
  ArrowRight,
  Package,
  Copy,
  Check,
  Rss,
} from "lucide-react";
import { useProducts, useCategories, priceOf } from "@/lib/store";
import { useCurrency } from "@/lib/currency";
import { SmartImage } from "@/components/SmartImage";
import { fallbackFor } from "@/lib/images";
import { syncProductsToMeta } from "@/lib/meta/api";
import { getMetaCatalogSyncState, setMetaCatalogAutoSync } from "@/lib/meta/catalog.functions";
import { isProductSyncedInCatalog, resolveMetaRetailerId } from "@/lib/meta/helpers";

export const Route = createFileRoute("/admin/ad-products")({
  head: () => ({
    meta: [{ title: "منتجات الإعلانات والكتالوج | لوحة التحكم" }, { name: "robots", content: "noindex" }],
  }),
  component: AdProductsPage,
});

function AdProductsPage() {
  const qc = useQueryClient();
  const navigate = useNavigate();
  const { symbol } = useCurrency();
  const fetchSyncState = useServerFn(getMetaCatalogSyncState);
  const toggleAutoSyncFn = useServerFn(setMetaCatalogAutoSync);

  const { data: products = [], isLoading: loadingProducts } = useProducts();
  const { data: categories = [] } = useCategories();
  const { data: syncState, isFetching: fetchingSync } = useQuery({
    queryKey: ["meta-catalog-sync-state"],
    queryFn: () => fetchSyncState(),
    staleTime: 60_000,
  });

  const autoSyncMutation = useMutation({
    mutationFn: (enabled: boolean) => toggleAutoSyncFn({ data: { enabled } }),
    onSuccess: (res) => {
      void qc.invalidateQueries({ queryKey: ["meta-catalog-sync-state"] });
      void qc.invalidateQueries({ queryKey: ["meta-settings"] });
      toast.success(
        res.enabled
          ? "تم تفعيل المزامنة التلقائية الفورية عند تعديل المنتج أو نفاد المخزون"
          : "تم إيقاف المزامنة التلقائية الفورية مع الكتالوج",
      );
    },
    onError: (e: Error) => toast.error(e.message || "تعذر تحديث إعداد المزامنة التلقائية"),
  });

  const syncMap = useMemo(() => syncState?.syncMap ?? {}, [syncState?.syncMap]);
  const catalogId = syncState?.catalogId ?? null;
  const autoSyncEnabled = syncState?.autoSyncEnabled !== false;
  const lastAutoSync = syncState?.lastAutoSync ?? null;

  const [search, setSearch] = useState("");
  const [selectedCategory, setSelectedCategory] = useState<string>("all");
  const [syncFilter, setSyncFilter] = useState<
    "all" | "synced" | "pending" | "failed" | "out_of_stock"
  >("all");
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [copiedFeed, setCopiedFeed] = useState(false);

  const xmlFeedUrl =
    typeof window !== "undefined"
      ? `${window.location.origin}/api/public/meta-feed.xml`
      : "https://ehabstore.com/api/public/meta-feed.xml";

  const copyFeedUrl = () => {
    navigator.clipboard.writeText(xmlFeedUrl);
    setCopiedFeed(true);
    toast.success("تم نسخ رابط خلاصة XML للكتالوج");
    setTimeout(() => setCopiedFeed(false), 2000);
  };

  const filteredProducts = useMemo(() => {
    const q = search.trim().toLowerCase();
    return products.filter((p) => {
      const retailerId = resolveMetaRetailerId(p);
      const matchSearch =
        !q ||
        p.name.toLowerCase().includes(q) ||
        retailerId.toLowerCase().includes(q) ||
        (p.sku && p.sku.toLowerCase().includes(q));

      const matchCategory = selectedCategory === "all" || p.category_id === selectedCategory;

      const isSynced = isProductSyncedInCatalog(syncMap, p.id);
      const hasError = Boolean(syncMap[p.id]?.error && !isSynced);
      const inStock = p.stock > 0;

      let matchSync = true;
      if (syncFilter === "synced") matchSync = isSynced && inStock;
      if (syncFilter === "pending") matchSync = !isSynced && !hasError;
      if (syncFilter === "failed") matchSync = hasError;
      if (syncFilter === "out_of_stock") matchSync = !inStock;

      return matchSearch && matchCategory && matchSync;
    });
  }, [products, search, selectedCategory, syncFilter, syncMap]);

  const toggleSelectAll = () => {
    if (selectedIds.size === filteredProducts.length && filteredProducts.length > 0) {
      setSelectedIds(new Set());
    } else {
      setSelectedIds(new Set(filteredProducts.map((p) => p.id)));
    }
  };

  const toggleSelect = (id: string) => {
    const next = new Set(selectedIds);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    setSelectedIds(next);
  };

  const syncMutation = useMutation({
    mutationFn: async (targetProducts: typeof products) => {
      const origin =
        typeof window !== "undefined" ? window.location.origin : "https://ehabstore.com";
      return syncProductsToMeta(targetProducts, origin);
    },
    onSuccess: (res) => {
      void qc.invalidateQueries({ queryKey: ["meta-catalog-sync-state"] });
      void qc.invalidateQueries({ queryKey: ["meta-settings"] });
      if (!res.success) {
        toast.error(res.error || "تعذرت المزامنة مع Meta Catalog");
        return;
      }
      toast.success(`تمت مزامنة ${res.synced_count} منتج بنجاح مع Meta Catalog`);
    },
    onError: (err: Error) => {
      toast.error(err?.message || "فشلت عملية المزامنة، يرجى التحقق من إعدادات الكتالوج.");
    },
  });

  const handleSyncSelected = () => {
    const toSync = products.filter((p) => selectedIds.has(p.id));
    if (toSync.length === 0) {
      toast.info("يرجى تحديد منتجات للمزامنة أولاً");
      return;
    }
    syncMutation.mutate(toSync);
  };

  const handleSyncAll = () => {
    if (products.length === 0) return;
    syncMutation.mutate(products);
  };

  const handleCreateAdForSelected = () => {
    if (selectedIds.size === 0) {
      toast.info("يرجى تحديد منتج واحد على الأقل لإنشاء الإعلان");
      return;
    }
    const idsString = Array.from(selectedIds).join(",");
    void navigate({
      to: "/admin/ads",
      search: { tab: "create", products: idsString } as never,
    });
  };

  const totalCount = products.length;
  const syncedCount = products.filter((p) => isProductSyncedInCatalog(syncMap, p.id)).length;
  const pendingCount = totalCount - syncedCount;
  const inStockCount = products.filter((p) => p.stock > 0).length;

  return (
    <div dir="rtl" className="mx-auto max-w-6xl space-y-6 pb-24">
      {/* Header */}
      <div className="flex flex-col gap-4 rounded-2xl border border-border bg-card p-6 shadow-sm md:flex-row md:items-center md:justify-between">
        <div className="flex items-center gap-3">
          <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-primary/10 text-primary">
            <Package className="h-5 w-5" />
          </div>
          <div>
            <h1 className="text-xl font-bold text-foreground">منتجات الإعلانات وكتالوج Meta</h1>
            <p className="text-xs text-muted-foreground">
              حالة المزامنة الفعلية المحفوظة على الخادم ومعرّفات المطابقة (retailer_id) الموحّدة مع Pixel وCAPI.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={copyFeedUrl}
            className="inline-flex items-center gap-1.5 rounded-xl border border-border bg-background px-3.5 py-2 text-xs font-semibold text-foreground transition hover:bg-muted"
          >
            {copiedFeed ? <Check className="h-3.5 w-3.5 text-emerald-600" /> : <Rss className="h-3.5 w-3.5 text-primary" />}
            نسخ رابط خلاصة XML
          </button>

          <button
            type="button"
            onClick={handleSyncAll}
            disabled={syncMutation.isPending || !catalogId}
            className="inline-flex items-center gap-2 rounded-xl bg-primary px-4 py-2 text-xs font-semibold text-primary-foreground transition hover:opacity-90 disabled:opacity-50"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${syncMutation.isPending ? "animate-spin" : ""}`} />
            مزامنة الكتالوج بالكامل
          </button>

          <Link
            to="/admin/meta"
            className="inline-flex items-center gap-1.5 rounded-xl border border-border bg-muted/40 px-3.5 py-2 text-xs font-semibold text-muted-foreground transition hover:bg-muted hover:text-foreground"
          >
            إعدادات Meta والكتالوج
          </Link>
        </div>
      </div>

      {/* Catalog Not Configured Notice + XML Feed Callout */}
      {!catalogId && !fetchingSync && (
        <div className="flex flex-col gap-3 rounded-2xl border border-amber-500/30 bg-amber-500/10 p-4 text-xs sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-2.5 text-amber-900 dark:text-amber-300">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
            <div>
              <p className="font-bold">معرّف كتالوج Meta (Catalog ID) غير محدد بعد</p>
              <p className="mt-0.5 opacity-90">
                اختر الكتالوج من{" "}
                <Link to="/admin/meta" className="underline font-semibold">
                  مركز تكامل Meta
                </Link>{" "}
                لتفعيل المزامنة الفورية عبر API، أو أضف رابط خلاصة XML المجدول مباشرة في Commerce Manager.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={copyFeedUrl}
            className="inline-flex shrink-0 items-center gap-1.5 rounded-xl border border-amber-600/30 bg-background px-3 py-1.5 font-semibold text-foreground hover:bg-muted"
          >
            <Copy className="h-3.5 w-3.5" />
            نسخ رابط XML
          </button>
        </div>
      )}

      {/* Event-Driven Auto-Sync Control */}
      <div className="flex flex-col gap-3 rounded-2xl border border-border bg-card p-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span className="font-bold text-foreground">
              المزامنة التلقائية الفورية (Event-Driven Catalog Sync)
            </span>
            <span className="text-muted-foreground" aria-hidden="true">
              ·
            </span>
            <span
              className={
                autoSyncEnabled
                  ? "font-semibold text-emerald-700 dark:text-emerald-400"
                  : "text-muted-foreground"
              }
            >
              {autoSyncEnabled ? "مفعّلة" : "متوقفة"}
            </span>
          </div>
          <p className="text-xs text-muted-foreground">
            تُحدّث السعر والخصم وتوفّر المخزون تلقائياً في Meta Catalog فور حفظ أي منتج أو عند اكتمال طلب يخفض المخزون إلى الصفر لإيقاف الإعلان عن المنتجات النافدة فوراً.
          </p>
          {lastAutoSync && (
            <p className="text-[11px] text-muted-foreground tabular-nums">
              آخر مزامنة فورية: {new Date(lastAutoSync.at).toLocaleString("ar-SA")} ·{" "}
              {lastAutoSync.ok
                ? `نجحت (${lastAutoSync.syncedCount} منتج)`
                : `تعذرت (${lastAutoSync.error || "خطأ اتصال"})`}
            </p>
          )}
        </div>

        <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-semibold text-foreground shrink-0">
          <input
            type="checkbox"
            checked={autoSyncEnabled}
            disabled={autoSyncMutation.isPending}
            onChange={(e) => autoSyncMutation.mutate(e.target.checked)}
            className="h-4 w-4 rounded accent-primary"
          />
          <span>تفعيل المزامنة الفورية</span>
        </label>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 tabular-nums">
        <div className="rounded-2xl border border-border bg-card p-4 shadow-sm">
          <span className="text-xs text-muted-foreground">إجمالي المنتجات</span>
          <p className="mt-1 text-2xl font-bold text-foreground">{totalCount}</p>
          <span className="text-[11px] text-muted-foreground">متوفر بالمخزون: {inStockCount}</span>
        </div>

        <div className="rounded-2xl border border-border bg-card p-4 shadow-sm">
          <span className="text-xs text-muted-foreground">متزامن فعلياً مع Meta</span>
          <p className="mt-1 text-2xl font-bold text-emerald-600 dark:text-emerald-400">{syncedCount}</p>
          <span className="text-[11px] text-muted-foreground">
            {catalogId ? `كتالوج #${catalogId}` : "يعتمد على الخادم"}
          </span>
        </div>

        <div className="rounded-2xl border border-border bg-card p-4 shadow-sm">
          <span className="text-xs text-muted-foreground">بانتظار المزامنة</span>
          <p className="mt-1 text-2xl font-bold text-amber-600 dark:text-amber-400">{pendingCount}</p>
          <span className="text-[11px] text-muted-foreground">لم تُرفع بعد عبر API</span>
        </div>

        <div className="rounded-2xl border border-border bg-card p-4 shadow-sm">
          <span className="text-xs text-muted-foreground">المنتجات المحددة</span>
          <p className="mt-1 text-2xl font-bold text-primary">{selectedIds.size}</p>
          <span className="text-[11px] text-muted-foreground">للمزامنة أو إنشاء حملة</span>
        </div>
      </div>

      {/* Filters */}
      <div className="flex flex-col gap-3 rounded-2xl border border-border bg-card p-4 shadow-sm md:flex-row md:items-center md:justify-between">
        <div className="relative flex-1">
          <Search className="absolute right-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <input
            type="text"
            placeholder="ابحث بالاسم أو SKU أو معرّف المطابقة (retailer_id)..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-full rounded-xl border border-input bg-background py-2 pl-4 pr-10 text-xs font-medium outline-none focus:border-primary"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            value={selectedCategory}
            onChange={(e) => setSelectedCategory(e.target.value)}
            className="rounded-xl border border-input bg-background px-3 py-2 text-xs font-medium outline-none focus:border-primary"
          >
            <option value="all">جميع التصنيفات</option>
            {categories.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>

          <select
            value={syncFilter}
            onChange={(e) =>
              setSyncFilter(
                e.target.value as "all" | "synced" | "pending" | "failed" | "out_of_stock",
              )
            }
            className="rounded-xl border border-input bg-background px-3 py-2 text-xs font-medium outline-none focus:border-primary"
          >
            <option value="all">كل الحالات</option>
            <option value="synced">متزامن ومتوفر</option>
            <option value="pending">بانتظار المزامنة</option>
            <option value="failed">فشلت مزامنته</option>
            <option value="out_of_stock">نافد المخزون</option>
          </select>

          <button
            type="button"
            onClick={toggleSelectAll}
            className="inline-flex items-center gap-1.5 rounded-xl border border-border bg-muted/30 px-3 py-2 text-xs font-semibold transition hover:bg-muted"
          >
            {selectedIds.size === filteredProducts.length && filteredProducts.length > 0 ? (
              <>
                <CheckSquare className="h-3.5 w-3.5 text-primary" />
                إلغاء تحديد الكل
              </>
            ) : (
              <>
                <Square className="h-3.5 w-3.5 text-muted-foreground" />
                تحديد الكل ({filteredProducts.length})
              </>
            )}
          </button>
        </div>
      </div>

      {/* Table */}
      {loadingProducts ? (
        <div className="py-16 text-center text-sm text-muted-foreground">جاري تحميل المنتجات…</div>
      ) : filteredProducts.length === 0 ? (
        <div className="rounded-2xl border border-border bg-card p-12 text-center shadow-sm">
          <p className="text-base font-bold text-foreground">لا توجد منتجات مطابقة للبحث</p>
          <p className="mt-1 text-xs text-muted-foreground">
            جرّب تغيير كلمات البحث أو إعادة ضبط الفلاتر.
          </p>
        </div>
      ) : (
        <div className="overflow-hidden rounded-2xl border border-border bg-card shadow-sm">
          <div className="overflow-x-auto">
            <table className="w-full text-right text-xs">
              <thead className="border-b border-border bg-muted/40 font-semibold text-muted-foreground">
                <tr>
                  <th className="w-12 px-4 py-3 text-center">
                    <button type="button" onClick={toggleSelectAll} className="p-1">
                      {selectedIds.size === filteredProducts.length && filteredProducts.length > 0 ? (
                        <CheckSquare className="h-4 w-4 text-primary" />
                      ) : (
                        <Square className="h-4 w-4 text-muted-foreground" />
                      )}
                    </button>
                  </th>
                  <th className="px-4 py-3">المنتج ومعرّف المطابقة</th>
                  <th className="px-4 py-3">التصنيف</th>
                  <th className="px-4 py-3">السعر</th>
                  <th className="px-4 py-3">المخزون</th>
                  <th className="px-4 py-3">حالة Meta Catalog</th>
                  <th className="px-4 py-3 text-left">إجراءات</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/60">
                {filteredProducts.map((p) => {
                  const isSelected = selectedIds.has(p.id);
                  const entry = syncMap[p.id];
                  const isSynced = isProductSyncedInCatalog(syncMap, p.id);
                  const retailerId = resolveMetaRetailerId(p);
                  const cat = categories.find((c) => c.id === p.category_id);
                  const price = priceOf(p);
                  const hasDiscount = p.discount_price && Number(p.discount_price) > 0;

                  return (
                    <tr
                      key={p.id}
                      className={`transition hover:bg-muted/30 ${
                        isSelected ? "bg-primary/5" : ""
                      }`}
                    >
                      <td className="px-4 py-3 text-center">
                        <button type="button" onClick={() => toggleSelect(p.id)} className="p-1">
                          {isSelected ? (
                            <CheckSquare className="h-4 w-4 text-primary" />
                          ) : (
                            <Square className="h-4 w-4 text-muted-foreground" />
                          )}
                        </button>
                      </td>

                      <td className="px-4 py-3">
                        <div className="flex items-center gap-3">
                          <div className="h-11 w-11 shrink-0 overflow-hidden rounded-xl border border-border bg-muted">
                            <SmartImage
                              paths={p.images ?? undefined}
                              size="card"
                              fallback={fallbackFor("product")}
                              alt={p.name}
                              className="h-full w-full object-cover"
                            />
                          </div>
                          <div className="min-w-0">
                            <p className="line-clamp-1 font-bold text-foreground">{p.name}</p>
                            <span className="font-mono text-[11px] text-muted-foreground" dir="ltr">
                              ID: {retailerId}
                            </span>
                          </div>
                        </div>
                      </td>

                      <td className="px-4 py-3 text-muted-foreground">{cat?.name || "عام"}</td>

                      <td className="px-4 py-3 tabular-nums">
                        <div className="flex flex-col">
                          <span className="font-bold text-foreground">
                            {price} {symbol}
                          </span>
                          {hasDiscount && (
                            <span className="text-[10px] text-muted-foreground line-through">
                              {p.price} {symbol}
                            </span>
                          )}
                        </div>
                      </td>

                      <td className="px-4 py-3 tabular-nums">
                        {p.stock > 0 ? (
                          <span className="inline-flex items-center rounded-md bg-emerald-500/10 px-2 py-0.5 text-[11px] font-semibold text-emerald-700 dark:text-emerald-400">
                            متوفر ({p.stock})
                          </span>
                        ) : (
                          <span className="inline-flex items-center rounded-md bg-destructive/10 px-2 py-0.5 text-[11px] font-semibold text-destructive">
                            نفد المخزون
                          </span>
                        )}
                      </td>

                      <td className="px-4 py-3">
                        {isSynced ? (
                          <div className="space-y-0.5">
                            <span className="inline-flex items-center gap-1 rounded-md bg-emerald-500/10 px-2 py-0.5 text-[11px] font-semibold text-emerald-700 dark:text-emerald-400">
                              <CheckCircle2 className="h-3 w-3" />
                              متزامن
                            </span>
                            {entry?.syncedAt && (
                              <p className="text-[10px] text-muted-foreground tabular-nums">
                                {new Date(entry.syncedAt).toLocaleDateString("ar-SA")}
                              </p>
                            )}
                          </div>
                        ) : entry?.error ? (
                          <div className="space-y-0.5">
                            <span className="inline-flex items-center gap-1 rounded-md bg-destructive/10 px-2 py-0.5 text-[11px] font-semibold text-destructive">
                              <AlertTriangle className="h-3 w-3" />
                              فشلت المزامنة
                            </span>
                            <p className="max-w-[180px] truncate text-[10px] text-destructive" title={entry.error}>
                              {entry.error}
                            </p>
                          </div>
                        ) : (
                          <span className="inline-flex items-center gap-1 rounded-md bg-amber-500/10 px-2 py-0.5 text-[11px] font-semibold text-amber-700 dark:text-amber-400">
                            <Clock className="h-3 w-3" />
                            بانتظار المزامنة
                          </span>
                        )}
                      </td>

                      <td className="px-4 py-3 text-left">
                        <div className="flex items-center justify-end gap-2">
                          <button
                            type="button"
                            onClick={() => {
                              setSelectedIds(new Set([p.id]));
                              void navigate({
                                to: "/admin/ads",
                                search: { tab: "create", products: p.id } as never,
                              });
                            }}
                            className="inline-flex items-center gap-1 rounded-xl bg-primary/10 px-2.5 py-1.5 text-[11px] font-semibold text-primary transition hover:bg-primary/20"
                          >
                            <Megaphone className="h-3 w-3" />
                            إنشاء إعلان
                          </button>

                          <Link
                            to="/product/$slug"
                            params={{ slug: p.slug }}
                            target="_blank"
                            className="rounded-xl border border-border p-1.5 text-muted-foreground hover:text-foreground"
                          >
                            <ExternalLink className="h-3.5 w-3.5" />
                          </Link>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Floating Bulk Action Bar */}
      {selectedIds.size > 0 && (
        <div className="fixed bottom-6 left-1/2 z-40 flex -translate-x-1/2 items-center gap-3 rounded-2xl border border-border bg-card/95 px-5 py-3 shadow-xl backdrop-blur-md">
          <div className="flex items-center gap-2 tabular-nums">
            <span className="flex h-6 w-6 items-center justify-center rounded-lg bg-primary text-xs font-bold text-primary-foreground">
              {selectedIds.size}
            </span>
            <span className="text-xs font-bold text-foreground">منتج محدد</span>
          </div>

          <div className="h-5 w-px bg-border" />

          <button
            type="button"
            onClick={handleSyncSelected}
            disabled={syncMutation.isPending || !catalogId}
            className="inline-flex items-center gap-1.5 rounded-xl border border-border bg-background px-3.5 py-2 text-xs font-semibold transition hover:bg-muted disabled:opacity-50"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${syncMutation.isPending ? "animate-spin" : ""}`} />
            مزامنة مع Meta
          </button>

          <button
            type="button"
            onClick={handleCreateAdForSelected}
            className="inline-flex items-center gap-2 rounded-xl bg-primary px-4 py-2 text-xs font-semibold text-primary-foreground shadow-sm transition hover:opacity-90"
          >
            <Megaphone className="h-3.5 w-3.5" />
            إنشاء إعلان للمحدد
            <ArrowRight className="h-3.5 w-3.5 rtl:rotate-180" />
          </button>
        </div>
      )}
    </div>
  );
}
