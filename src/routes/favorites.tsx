import { useMemo, useState } from "react";
import { createFileRoute, Link, useRouter } from "@tanstack/react-router";
import { ChevronRight, Heart, ShoppingBag, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { SuggestedProducts } from "@/components/SuggestedProducts";
import { SmartImage } from "@/components/SmartImage";
import { AdStrip } from "@/components/AdBanner";
import { useFavorites } from "@/lib/favorites";
import { useCategories, useProducts } from "@/lib/store";
import { useCurrency } from "@/lib/currency";
import { useCart } from "@/lib/cart";
import { fallbackFor } from "@/lib/images";

const title = "المفضلة | مفتاح الجمال";
const description =
  "المفضلة في مفتاح الجمال: تابع التخفيضات واحفظ منتجاتك المفضلة وأضفها للسلة بضغطة واحدة.";

export const Route = createFileRoute("/favorites")({
  head: () => ({
    meta: [
      { title },
      { name: "description", content: description },
      { property: "og:title", content: title },
      { property: "og:image", content: "https://www.ehabstore.com/icon-512.png" },
      { name: "twitter:image", content: "https://www.ehabstore.com/icon-512.png" },
      { property: "og:description", content: description },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
    links: [{ rel: "canonical", href: "https://ehabstore.com/favorites" }],
  }),
  component: FavoritesPage,
});

function FavoritesPage() {
  const router = useRouter();
  const { ids, toggle } = useFavorites();
  const { data: products = [], isLoading } = useProducts();
  const { data: categories = [] } = useCategories();
  const { format, formatUnit } = useCurrency();
  const { add } = useCart();
  const [filter, setFilter] = useState<string>("all");

  const list = useMemo(() => products.filter((p) => ids.includes(p.id)), [products, ids]);

  const priceOf = (p: (typeof list)[number]) =>
    p.discount_price != null && Number(p.discount_price) > 0
      ? Number(p.discount_price)
      : Number(p.price);
  const isDeal = (p: (typeof list)[number]) =>
    p.discount_price != null &&
    Number(p.discount_price) > 0 &&
    Number(p.discount_price) < Number(p.price);

  const total = list.reduce((s, p) => s + priceOf(p), 0);
  const savings = list.reduce(
    (s, p) => s + (isDeal(p) ? Number(p.price) - Number(p.discount_price) : 0),
    0,
  );
  const deals = list.filter(isDeal);

  const chips = useMemo(() => {
    const counts = new Map<string, number>();
    list.forEach((p) => {
      if (p.category_id) counts.set(p.category_id, (counts.get(p.category_id) ?? 0) + 1);
    });
    return categories
      .filter((c) => counts.has(c.id))
      .map((c) => ({ id: c.id, name: c.name, count: counts.get(c.id) ?? 0 }));
  }, [list, categories]);

  const shown = useMemo(() => {
    if (filter === "all") return list;
    if (filter === "deals") return deals;
    return list.filter((p) => p.category_id === filter);
  }, [filter, list, deals]);

  const addMany = (items: typeof list) => {
    items.forEach((p) =>
      add({
        id: p.id,
        name: p.name,
        slug: p.slug,
        price: priceOf(p),
        image: p.images?.[0] ?? null,
        sku: p.sku ?? null,
      }),
    );
    toast.success(`تمت إضافة ${items.length} منتج إلى السلة`);
  };

  return (
    <div className="mx-auto max-w-5xl px-3.5 pb-28 pt-2 sm:px-4 md:pb-16 md:pt-8">
      {/* Clean Mobile Header Bar (NiceOne-style: centered title + back chevron) */}
      <div className="relative flex h-12 items-center justify-center border-b border-border/60 md:hidden">
        <button
          type="button"
          onClick={() => router.history.back()}
          aria-label="العودة للخلف"
          className="absolute start-0 flex h-9 w-9 items-center justify-center rounded-full text-foreground transition-colors active:bg-secondary"
        >
          <ChevronRight strokeWidth={2} className="h-5 w-5" />
        </button>
        <h1 className="flex items-center gap-1.5 font-sans text-base font-extrabold text-foreground">
          <span>المفضلة</span>
          {list.length > 0 && (
            <span className="rounded-full bg-rose-soft px-2 py-0.5 text-[11px] font-extrabold tabular-nums text-rose">
              {list.length}
            </span>
          )}
        </h1>
      </div>

      {/* Desktop Header */}
      <header className="hidden items-center justify-between gap-4 border-b border-border/70 pb-4 md:flex">
        <div>
          <h1 className="flex items-center gap-2.5 font-display text-2xl font-extrabold text-foreground">
            <span>المفضلة</span>
            {list.length > 0 && (
              <span className="rounded-full bg-rose-soft px-2.5 py-0.5 font-sans text-xs font-extrabold tabular-nums text-rose">
                {list.length}
              </span>
            )}
          </h1>
          <p className="mt-1 text-xs font-medium text-muted-foreground">
            احفظ منتجاتك المفضلة وتابع التخفيضات وأضفها للسلة في الوقت المناسب لك.
          </p>
        </div>
      </header>

      {list.length > 0 && (
        <div className="mt-4 rounded-2xl border border-border/80 bg-card p-4 shadow-2xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-sm font-bold text-foreground">
              إجمالي المفضلة: <span className="tabular-nums text-gold">{format(total)}</span>
            </p>
            {savings > 0 && (
              <span className="rounded-full bg-success-subtle px-3 py-1 text-xs font-bold text-success">
                توفير {format(savings)}
              </span>
            )}
          </div>
          {deals.length > 0 && (
            <p className="mt-1.5 text-xs text-muted-foreground">
              يوجد {deals.length} من منتجاتك المفضلة عليها تخفيض الآن
            </p>
          )}
        </div>
      )}

      {list.length > 0 && (
        <div className="no-scrollbar mt-4 -mx-3.5 flex gap-2 overflow-x-auto px-3.5 pb-1 sm:-mx-4 sm:px-4">
          {[
            { id: "all", name: "الكل", count: list.length },
            ...(deals.length ? [{ id: "deals", name: "تخفيضات", count: deals.length }] : []),
            ...chips,
          ].map((c) => (
            <button
              key={c.id}
              type="button"
              onClick={() => setFilter(c.id)}
              className={`shrink-0 rounded-full border px-4 py-1.5 text-xs font-bold transition ${
                filter === c.id
                  ? "border-primary bg-primary text-primary-foreground"
                  : "border-border bg-card text-foreground hover:border-gold/50"
              }`}
            >
              {c.name} ({c.count})
            </button>
          ))}
        </div>
      )}

      {isLoading ? (
        <div className="mt-6 space-y-3">
          {Array.from({ length: 3 }).map((_, i) => (
            <div key={i} className="h-24 animate-pulse rounded-2xl bg-muted" />
          ))}
        </div>
      ) : list.length > 0 ? (
        <ul className="mt-4 grid gap-3 sm:grid-cols-2">
          {shown.map((p) => (
            <li
              key={p.id}
              className="flex flex-col justify-between rounded-2xl border border-border/80 bg-card p-3.5 shadow-2xs transition-colors hover:border-gold/45"
            >
              <div className="flex gap-3">
                <Link to="/product/$slug" params={{ slug: p.slug }} className="relative shrink-0">
                  <SmartImage
                    paths={p.images}
                    fallback={fallbackFor(p.name)}
                    alt={p.name}
                    width={80}
                    height={80}
                    className="h-20 w-20 rounded-xl object-cover"
                  />
                  {isDeal(p) && (
                    <span className="absolute -end-1 -top-1 rounded-full bg-rose px-2 py-0.5 text-[10px] font-bold text-white">
                      خصم
                    </span>
                  )}
                </Link>
                <div className="min-w-0 flex-1">
                  <Link
                    to="/product/$slug"
                    params={{ slug: p.slug }}
                    className="line-clamp-2 text-sm font-bold text-foreground hover:text-gold"
                  >
                    {p.name}
                  </Link>
                  <div className="mt-1.5 flex items-center gap-2">
                    <span className="text-sm font-extrabold tabular-nums text-primary">
                      {formatUnit(p.id, priceOf(p))}
                    </span>
                    {isDeal(p) && (
                      <span className="text-xs tabular-nums text-muted-foreground line-through">
                        {format(Number(p.price))}
                      </span>
                    )}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    toggle(p.id);
                    toast.success("أُزيل المنتج من المفضلة");
                  }}
                  aria-label="حذف من المفضلة"
                  className="h-9 w-9 shrink-0 rounded-xl text-muted-foreground transition hover:bg-secondary hover:text-destructive"
                >
                  <Trash2 className="mx-auto h-4 w-4" />
                </button>
              </div>
              <button
                type="button"
                onClick={() => addMany([p])}
                className="mt-3 flex w-full items-center justify-center gap-2 rounded-xl gradient-gold py-2.5 text-xs font-extrabold text-primary-foreground shadow-2xs transition hover:opacity-95 active:scale-[0.99]"
              >
                <ShoppingBag className="h-4 w-4" />
                <span>أضف للسلة</span>
              </button>
            </li>
          ))}
        </ul>
      ) : (
        /* Clean NiceOne-inspired Empty State */
        <div className="mx-auto flex max-w-md flex-col items-center px-4 pb-6 pt-10 text-center sm:pt-14">
          <div className="flex h-24 w-24 items-center justify-center rounded-full bg-rose-soft/90 ring-8 ring-rose-soft/35">
            <Heart strokeWidth={1.75} className="h-10 w-10 text-rose/80" />
          </div>
          <h2 className="mt-6 font-display text-xl font-extrabold text-foreground sm:text-2xl">
            المفضلة فارغة!
          </h2>
          <p className="mt-2 max-w-xs text-sm leading-relaxed text-muted-foreground">
            أضف ما ترغب فيه هنا وقم بشرائه في الوقت المناسب لك
          </p>
          <Link
            to="/products"
            className="mt-6 inline-flex min-w-[168px] items-center justify-center rounded-xl gradient-gold px-8 py-3 text-sm font-extrabold text-primary-foreground shadow-soft transition-all hover:opacity-95 active:scale-[0.98]"
          >
            تسوق الآن
          </Link>
        </div>
      )}

      <AdStrip placement="strip" />

      {/* منتجات مقترحة — تظهر في الحالتين (فارغة أو ممتلئة) */}
      <SuggestedProducts title="منتجات قد تنال إعجابك" excludeIds={ids} limit={9} />

      {shown.length > 0 && (
        <div className="fixed inset-x-0 bottom-[74px] z-30 mx-auto max-w-5xl px-4 md:bottom-4">
          <div className="space-y-2 rounded-2xl border border-border/70 bg-background/90 p-2 shadow-lift backdrop-blur-md">
            <button
              type="button"
              onClick={() => addMany(shown)}
              className="flex w-full items-center justify-center gap-2 rounded-xl gradient-gold py-3 text-sm font-extrabold text-primary-foreground shadow-soft transition hover:opacity-95"
            >
              <ShoppingBag className="h-4 w-4" />
              <span>
                إضافة المعروض إلى السلة ({shown.length}) •{" "}
                {format(shown.reduce((s, p) => s + priceOf(p), 0))}
              </span>
            </button>
            {deals.length > 0 && filter !== "deals" && (
              <button
                type="button"
                onClick={() => addMany(deals)}
                className="w-full rounded-xl border border-gold/50 bg-card py-2.5 text-xs font-bold text-foreground transition hover:border-gold"
              >
                إضافة المنتجات المخفضة فقط ({deals.length})
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
