import { useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import {
  AlertTriangle,
  ArrowLeft,
  Banknote,
  Heart,
  Minus,
  Plus,
  RefreshCw,
  ShieldCheck,
  ShoppingBag,
  Trash2,
  Truck,
} from "lucide-react";
import { SuggestedProducts } from "@/components/SuggestedProducts";
import { SmartImage } from "@/components/SmartImage";
import { FreeShippingBar, DEFAULT_FREE_SHIPPING_THRESHOLD } from "@/components/FreeShippingBar";
import { useCart } from "@/lib/cart";
import { useFavorites } from "@/lib/favorites";
import { fallbackFor } from "@/lib/images";
import { useCurrency } from "@/lib/currency";
import { useSettings } from "@/lib/store";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { cartAvailabilityIssues, inspectCartItemAvailability } from "@/lib/cart-availability";
import { Button } from "@/components/ui/button";

const title = "سلة التسوق | مفتاح الجمال";
const description = "راجع منتجاتك قبل إتمام الطلب من مفتاح الجمال.";

export const Route = createFileRoute("/cart")({
  ssr: false,
  head: () => ({
    meta: [
      { title },
      { name: "description", content: description },
      { property: "og:title", content: title },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
      { property: "og:description", content: description },
      { property: "og:url", content: "https://ehabstore.com/cart" },
      { name: "robots", content: "noindex" },
    ],
    links: [{ rel: "canonical", href: "https://ehabstore.com/cart" }],
  }),
  component: CartPage,
});

function CartPage() {
  const { items, remove, setQuantity, clear } = useCart();
  const { ids: favIds } = useFavorites();
  const { unitFor, symbol, rate: currencyRate } = useCurrency();
  const { data: storeSettings } = useSettings();
  const [confirmClear, setConfirmClear] = useState(false);

  const totalCount = items.reduce((s, i) => s + i.quantity, 0);
  const total = items.reduce((s, i) => s + unitFor(i.id, i.price) * i.quantity, 0);
  const fmt = (n: number) =>
    `${Number(n || 0).toLocaleString("ar-EG", { maximumFractionDigits: 2 })} ${symbol}`;

  const st = storeSettings as unknown as { free_shipping_threshold?: number } | null;
  const freeThresholdBase = Number(st?.free_shipping_threshold) || DEFAULT_FREE_SHIPPING_THRESHOLD;
  const freeThresholdLocal = freeThresholdBase * (currencyRate || 1);
  const qualifiesFreeShipping = total >= freeThresholdLocal;

  const ids = [...new Set(items.map((i) => i.id))];
  const optionIds = [
    ...new Set(
      items
        .flatMap((i) => [i.colorValueId, i.sizeValueId])
        .filter((id): id is string => Boolean(id)),
    ),
  ];

  const {
    data: stock,
    isPending: checkingStock,
    isError: stockError,
    refetch: refetchStock,
  } = useQuery({
    queryKey: ["cart-stock", ids.join(","), optionIds.join(",")],
    enabled: ids.length > 0,
    staleTime: 30_000,
    refetchOnMount: "always",
    queryFn: async () => {
      const [products, options] = await Promise.all([
        supabase.from("products").select("id, stock, status").in("id", ids),
        optionIds.length
          ? supabase
              .from("product_option_values")
              .select("id, product_id, name, stock, is_available")
              .in("id", optionIds)
          : Promise.resolve({ data: [], error: null }),
      ]);
      if (products.error) throw products.error;
      if (options.error) throw options.error;
      return { products: products.data ?? [], options: options.data ?? [] };
    },
  });

  if (items.length === 0) {
    return (
      <div className="mx-auto max-w-5xl px-3.5 pb-24 pt-2 sm:px-4 md:py-12">
        {/* Mobile Top Row: "سلة التسوق" + Heart link to المفضلة */}
        <div className="flex h-12 items-center justify-between border-b border-border/60 md:hidden">
          <h1 className="font-sans text-lg font-extrabold text-foreground">سلة التسوق</h1>
          <Link
            to="/favorites"
            aria-label="المفضلة"
            className="relative flex h-9 w-9 items-center justify-center rounded-full text-foreground transition-colors active:bg-secondary"
          >
            <Heart
              strokeWidth={1.8}
              className={`h-5 w-5 ${favIds.length > 0 ? "fill-rose text-rose" : ""}`}
            />
            {favIds.length > 0 && (
              <span className="absolute end-0.5 top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-rose px-1 text-[9px] font-extrabold tabular-nums text-white">
                {favIds.length}
              </span>
            )}
          </Link>
        </div>

        {/* Clean Empty Cart State matching reference */}
        <div className="mx-auto flex max-w-md flex-col items-center px-2 pb-4 pt-10 text-center sm:pt-14">
          <div className="flex h-28 w-28 items-center justify-center rounded-full bg-gold-soft ring-[10px] ring-gold-soft/45">
            <ShoppingBag strokeWidth={1.6} className="h-11 w-11 text-gold" />
          </div>
          <h2 className="mt-6 font-display text-xl font-extrabold text-foreground sm:text-2xl">
            حقيبة التسوق الخاصة بك فارغة
          </h2>
          <p className="mt-2 max-w-xs text-sm leading-relaxed text-muted-foreground">
            أضف بعض المنتجات إلى السلة لإتمام طلبك
          </p>
          <Link
            to="/products"
            className="mt-6 flex w-full max-w-sm items-center justify-center rounded-2xl gradient-gold py-3.5 text-sm font-extrabold text-primary-foreground shadow-soft transition-all duration-200 hover:opacity-95 active:scale-[0.98]"
          >
            تسوق الآن
          </Link>
        </div>

        {/* منتجات قد تنال إعجابك */}
        <SuggestedProducts
          title="منتجات قد تنال إعجابك"
          excludeIds={ids}
          limit={9}
          showWishlist={false}
          showRating={false}
          className="mt-10"
        />
      </div>
    );
  }

  const outOfStock = stock ? cartAvailabilityIssues(items, stock.products, stock.options) : [];
  const itemAvailability = stock
    ? inspectCartItemAvailability(items, stock.products, stock.options)
    : null;
  const checkoutBlocked = checkingStock || stockError || outOfStock.length > 0;

  return (
    <div className="mx-auto max-w-6xl px-3.5 py-6 sm:px-4 md:py-12">
      {/* رأس الصفحة */}
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-border/70 pb-4">
        <div>
          <h1 className="font-display text-2xl font-extrabold text-foreground md:text-3xl">
            سلة التسوق
          </h1>
          <p className="mt-1 text-xs font-medium text-muted-foreground sm:text-sm">
            لديك <span className="font-bold tabular-nums text-foreground">{totalCount}</span>{" "}
            {totalCount === 1 ? "قطعة" : "قطع"} في السلة
          </p>
        </div>

        <div className="flex items-center gap-2">
          <Link
            to="/favorites"
            className="inline-flex items-center gap-1.5 rounded-xl border border-border/80 bg-card px-3 py-2 text-xs font-bold text-foreground transition-colors hover:border-gold/50 hover:text-gold"
          >
            <Heart
              strokeWidth={1.8}
              className={`h-3.5 w-3.5 ${favIds.length > 0 ? "fill-rose text-rose" : ""}`}
            />
            <span>المفضلة</span>
          </Link>

          {confirmClear ? (
            <div className="flex items-center gap-2 rounded-2xl border border-destructive/30 bg-destructive/5 px-3 py-1.5 text-xs">
              <span className="font-bold text-destructive">إفراغ السلة بالكامل؟</span>
              <button
                type="button"
                onClick={() => {
                  clear();
                  setConfirmClear(false);
                }}
                className="rounded-lg bg-destructive px-2.5 py-1 font-bold text-destructive-foreground transition-opacity hover:opacity-90"
              >
                نعم، أفرغها
              </button>
              <button
                type="button"
                onClick={() => setConfirmClear(false)}
                className="rounded-lg px-2 py-1 font-bold text-muted-foreground hover:text-foreground"
              >
                إلغاء
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setConfirmClear(true)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-border/80 bg-card px-3 py-2 text-xs font-bold text-muted-foreground transition-colors hover:border-destructive/40 hover:text-destructive"
            >
              <Trash2 className="h-3.5 w-3.5" />
              <span>إفراغ السلة</span>
            </button>
          )}
        </div>
      </div>

      {/* شريط التوصيل المجاني */}
      <div className="mt-5">
        <FreeShippingBar currentAmount={total} threshold={freeThresholdLocal} />
      </div>

      {/* تنبيه المخزون العام عند وجود مشكلة */}
      {outOfStock.length > 0 && (
        <div
          role="alert"
          className="mt-5 flex items-start gap-3 rounded-2xl border border-destructive/30 bg-destructive/8 p-4 text-xs text-destructive sm:text-sm"
        >
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          <div className="space-y-1">
            <p className="font-extrabold">تحتاج بعض العناصر لتعديل الكمية قبل إتمام الطلب</p>
            <p className="text-xs opacity-90">
              يمكنك ضبط الكمية للمتوفر بضغطة واحدة أو حذف العنصر غير المتوفر أدناه.
            </p>
          </div>
        </div>
      )}

      {/* الشبكة الرئيسية: العناصر + الملخص الثابت */}
      <div className="mt-7 grid gap-8 lg:grid-cols-[1fr_360px]">
        <div className="space-y-3.5">
          {items.map((item) => {
            const unitPrice = unitFor(item.id, item.price);
            const lineTotal = unitPrice * item.quantity;
            const stockInfo = itemAvailability?.get(item.key);
            const hasIssue = stockInfo?.status === "unavailable" || stockInfo?.status === "exceeds";
            const maxReached =
              stockInfo && stockInfo.maxAvailable > 0 && item.quantity >= stockInfo.maxAvailable;

            return (
              <article
                key={item.key}
                className={`flex gap-4 rounded-3xl border bg-card p-4 transition-colors sm:p-5 ${
                  hasIssue
                    ? "border-destructive/45 bg-destructive/[0.02]"
                    : "border-border/85 hover:border-gold/45"
                }`}
              >
                <Link
                  to="/product/$slug"
                  params={{ slug: item.slug }}
                  className="h-24 w-24 shrink-0 overflow-hidden rounded-2xl bg-muted sm:h-28 sm:w-28"
                >
                  <SmartImage
                    paths={item.image ? [item.image] : []}
                    fallback={fallbackFor()}
                    alt={item.name}
                    className="h-full w-full object-cover transition-transform duration-300 hover:scale-105"
                  />
                </Link>

                <div className="flex min-w-0 flex-1 flex-col justify-between">
                  <div>
                    <div className="flex items-start justify-between gap-2">
                      <Link
                        to="/product/$slug"
                        params={{ slug: item.slug }}
                        className="line-clamp-2 font-display text-sm font-bold text-foreground transition-colors hover:text-gold sm:text-base"
                      >
                        {item.name}
                      </Link>
                      <button
                        type="button"
                        onClick={() => remove(item.key)}
                        aria-label={`حذف ${item.name} من السلة`}
                        className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl text-muted-foreground transition-colors hover:bg-destructive/10 hover:text-destructive"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>

                    {(item.color || item.size) && (
                      <div className="mt-1.5 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-muted-foreground">
                        {item.color && (
                          <span className="inline-flex items-center gap-1.5 font-medium">
                            <span
                              className="h-3 w-3 shrink-0 rounded-full border border-border/80"
                              style={{ background: item.colorSwatch ?? "hsl(var(--muted))" }}
                              aria-hidden="true"
                            />
                            <span>
                              اللون:{" "}
                              <strong className="font-bold text-foreground">{item.color}</strong>
                            </span>
                          </span>
                        )}
                        {item.color && item.size && (
                          <span aria-hidden="true" className="text-border">
                            ·
                          </span>
                        )}
                        {item.size && (
                          <span className="font-medium">
                            المقاس:{" "}
                            <strong className="font-bold text-foreground">{item.size}</strong>
                          </span>
                        )}
                      </div>
                    )}

                    {stockInfo?.status === "unavailable" && (
                      <div className="mt-2 flex flex-wrap items-center gap-2 text-xs">
                        <span className="font-bold text-destructive">{stockInfo.message}</span>
                        <button
                          type="button"
                          onClick={() => remove(item.key)}
                          className="font-extrabold text-destructive underline underline-offset-2 hover:opacity-80"
                        >
                          حذف من السلة
                        </button>
                      </div>
                    )}

                    {stockInfo?.status === "exceeds" && (
                      <div className="mt-2 flex flex-wrap items-center gap-2 text-xs">
                        <span className="font-bold text-destructive">{stockInfo.message}</span>
                        <button
                          type="button"
                          onClick={() => setQuantity(item.key, stockInfo.maxAvailable)}
                          className="rounded-lg bg-primary/10 px-2.5 py-0.5 font-extrabold text-primary transition-colors hover:bg-primary/15"
                        >
                          ضبط للمتاح ({stockInfo.maxAvailable})
                        </button>
                      </div>
                    )}

                    {stockInfo?.status === "low" && (
                      <p className="mt-1.5 text-[11px] font-bold text-amber-700 dark:text-amber-400">
                        {stockInfo.message}
                      </p>
                    )}
                  </div>

                  {/* السعر والكمية */}
                  <div className="mt-3.5 flex flex-wrap items-end justify-between gap-3 border-t border-border/50 pt-3">
                    <div>
                      <span className="block font-display text-base font-extrabold tabular-nums text-primary sm:text-lg">
                        {fmt(lineTotal)}
                      </span>
                      {item.quantity > 1 && (
                        <span className="block text-[11px] font-medium tabular-nums text-muted-foreground">
                          سعر القطعة: {fmt(unitPrice)}
                        </span>
                      )}
                    </div>

                    <div className="flex items-center gap-1 rounded-xl border border-border bg-background p-0.5">
                      <button
                        type="button"
                        disabled={item.quantity <= 1}
                        onClick={() => setQuantity(item.key, item.quantity - 1)}
                        className="flex h-8 w-8 items-center justify-center rounded-lg text-foreground transition-colors hover:bg-secondary disabled:opacity-40"
                        aria-label={`إنقاص كمية ${item.name}`}
                      >
                        <Minus className="h-3.5 w-3.5" />
                      </button>
                      <span className="w-8 text-center text-xs font-extrabold tabular-nums text-foreground">
                        {item.quantity}
                      </span>
                      <button
                        type="button"
                        disabled={Boolean(maxReached) || stockInfo?.status === "unavailable"}
                        onClick={() => setQuantity(item.key, item.quantity + 1)}
                        className="flex h-8 w-8 items-center justify-center rounded-lg text-foreground transition-colors hover:bg-secondary disabled:opacity-40"
                        aria-label={`زيادة كمية ${item.name}`}
                      >
                        <Plus className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                </div>
              </article>
            );
          })}
        </div>

        {/* ملخص الطلب الجانبي */}
        <aside className="h-fit rounded-3xl border border-border/90 bg-card p-6 shadow-soft lg:sticky lg:top-24">
          <h2 className="font-display text-base font-extrabold text-foreground">ملخص الطلب</h2>

          <div className="mt-4 space-y-3 text-sm">
            <div className="flex items-center justify-between text-muted-foreground">
              <span>إجمالي المنتجات ({totalCount})</span>
              <span className="font-bold tabular-nums text-foreground">{fmt(total)}</span>
            </div>
            <div className="flex items-center justify-between text-muted-foreground">
              <span>التوصيل</span>
              <span className="text-xs font-bold text-foreground">
                {qualifiesFreeShipping ? (
                  <span className="text-success">مجاني</span>
                ) : (
                  "يُحسب حسب المحافظة"
                )}
              </span>
            </div>
            <div className="flex items-center justify-between border-t border-border/75 pt-3.5">
              <span className="text-sm font-extrabold text-foreground">المجموع التقديري</span>
              <span className="font-display text-lg font-black tabular-nums text-gold">
                {fmt(total)}
              </span>
            </div>
          </div>

          {stockError && (
            <div
              role="alert"
              className="mt-4 flex items-center justify-between gap-2 rounded-2xl border border-destructive/30 bg-destructive/8 p-3 text-xs text-destructive"
            >
              <span className="font-bold">تعذّر التحقق من توفر المخزون.</span>
              <button
                type="button"
                onClick={() => void refetchStock()}
                className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-background px-2.5 py-1 font-extrabold text-foreground hover:text-primary"
              >
                <RefreshCw className="h-3 w-3" />
                إعادة
              </button>
            </div>
          )}

          {checkoutBlocked ? (
            <Button disabled className="mt-6 h-12 w-full rounded-2xl text-sm font-extrabold">
              {checkingStock
                ? "جارٍ التحقق من توفر المخزون..."
                : outOfStock.length > 0
                  ? "عدّل الكميات غير المتوفرة للمتابعة"
                  : "متابعة إتمام الطلب"}
            </Button>
          ) : (
            <Link
              to="/checkout"
              className="mt-6 flex w-full items-center justify-center gap-2 rounded-2xl gradient-gold py-3.5 text-sm font-extrabold text-primary-foreground shadow-soft transition-all duration-200 hover:opacity-95 active:scale-[0.98]"
            >
              <span>متابعة إتمام الطلب</span>
              <ArrowLeft className="h-4 w-4" />
            </Link>
          )}

          <Link
            to="/products"
            className="mt-2.5 block w-full rounded-2xl border border-border bg-background py-3 text-center text-xs font-bold text-foreground transition-colors hover:border-gold/60 hover:text-gold"
          >
            متابعة التسوق وإضافة منتجات أخرى
          </Link>

          <ul className="mt-5 space-y-2.5 border-t border-border/65 pt-4 text-xs text-muted-foreground">
            <li className="flex items-center gap-2">
              <ShieldCheck className="h-4 w-4 shrink-0 text-gold" />
              <span>منتجات أصلية 100% وتغليف محكم</span>
            </li>
            <li className="flex items-center gap-2">
              <Truck className="h-4 w-4 shrink-0 text-gold" />
              <span>توصيل سريع داخل صنعاء وشحن لكافة المحافظات</span>
            </li>
            <li className="flex items-center gap-2">
              <Banknote className="h-4 w-4 shrink-0 text-gold" />
              <span>الدفع عند الاستلام أو عبر التحويل والمحافظ</span>
            </li>
          </ul>
        </aside>
      </div>

      {/* منتجات مقترحة لإكمال السلة */}
      <div className="mt-12 border-t border-border/60 pt-4">
        <SuggestedProducts
          title="منتجات قد تنال إعجابك"
          excludeIds={ids}
          limit={9}
          showWishlist={false}
          showRating={false}
        />
      </div>
    </div>
  );
}
