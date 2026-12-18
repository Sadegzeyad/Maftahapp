import { createFileRoute, Link } from "@tanstack/react-router";
import { useMemo } from "react";
import { UserRound, CheckCircle2, Star } from "lucide-react";
import hero from "@/assets/hero.jpg";
import { ProductGrid } from "@/components/ProductGrid";
import { AdStrip, HeroAds, TrustTicker } from "@/components/AdBanner";
import { SmartImage } from "@/components/SmartImage";
import { BrandCarousel } from "@/components/BrandCarousel";
import { StoreRating } from "@/components/StoreRating";
import {
  MobileCategoryCirclesGrid,
  MobileHeroBanner,
  MobileProductRail,
} from "@/components/MobileHomeExperience";

import { fallbackFor } from "@/lib/images";
import { useBrands } from "@/lib/brands";
import { useQuery } from "@tanstack/react-query";
import {
  settingsQuery,
  categoriesQuery,
  productsQuery,
  testimonialsQuery,
  useCategories,
  useProducts,
  useSettings,
  childrenOf,
  rootCategories,
  type Category,
} from "@/lib/store";

const title = "مفتاح الجمال — بوابتك الموثوقة لعالم الجمال";
const description =
  "مفتاح الجمال — بوابتك الموثوقة لعالم الجمال. تسوق أرقى منتجات العناية بالبشرة والشعر والمكياج والعطور الأصلية 100% بأسعار منافسة وتوصيل سريع.";

export const Route = createFileRoute("/")({
  loader: async ({ context }) => {
    try {
      await Promise.allSettled([
        context.queryClient.ensureQueryData(settingsQuery),
        context.queryClient.ensureQueryData(categoriesQuery),
        context.queryClient.ensureQueryData(productsQuery),
      ]);
    } catch {
      // Graceful fallback if offline
    }
  },
  head: () => ({
    meta: [
      { title },
      { name: "description", content: description },
      { property: "og:title", content: title },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
      { property: "og:description", content: description },
      { property: "og:url", content: "https://ehabstore.com" },
    ],
    links: [{ rel: "canonical", href: "https://ehabstore.com" }],
  }),
  component: Index,
});

function Index() {
  const { data: settings } = useSettings();
  const { data: categories = [] } = useCategories();
  const { data: brandsTable = [] } = useBrands();
  const { data: products = [] } = useProducts();
  const { data: testimonials = [] } = useQuery(testimonialsQuery);
  const allRoots = rootCategories(categories);
  const roots = allRoots.filter((c) => c.kind !== "brand");
  const brands = useMemo<Category[]>(() => {
    const catBrands = categories
      .filter((c) => c.kind === "brand")
      .sort((a, b) => a.sort_order - b.sort_order);
    const enriched = catBrands.map((c) => {
      if (c.image || c.cover_image) return c;
      const match = brandsTable.find(
        (b) => b.slug === c.slug || b.name.trim().toLowerCase() === c.name.trim().toLowerCase(),
      );
      return match?.image ? { ...c, image: match.image } : c;
    });
    const seenSlugs = new Set(enriched.map((c) => c.slug));
    const seenNames = new Set(enriched.map((c) => c.name.trim().toLowerCase()));
    const extra: Category[] = brandsTable
      .filter(
        (b) =>
          b.is_active !== false &&
          !seenSlugs.has(b.slug) &&
          !seenNames.has(b.name.trim().toLowerCase()),
      )
      .map((b) => ({
        id: b.id,
        name: b.name,
        slug: b.slug,
        image: b.image,
        sort_order: b.sort_order ?? 0,
        parent_id: null,
        description: b.description ?? null,
        icon: null,
        color: null,
        cover_image: null,
        is_active: true,
        kind: "brand",
        smart_rule: null,
        seo_title: null,
        seo_description: null,
        seo_keywords: null,
      }));
    return [...enriched, ...extra].sort((a, b) => a.sort_order - b.sort_order);
  }, [categories, brandsTable]);

  // تُحسب مرة واحدة لكل تحديث للمنتجات — لا تُعاد مع كل حرف يُكتب في البحث.
  const { bestsellers, latest, offers, suggested } = useMemo(() => {
    const best = products.filter((p) => p.is_bestseller).slice(0, 8);
    return {
      bestsellers: best,
      latest: products.slice(0, 8),
      offers: products.filter((p) => p.discount_price && p.discount_price > 0).slice(0, 8),
      suggested: products.filter((p) => p.is_featured && !best.includes(p)).slice(0, 4),
    };
  }, [products]);

  return (
    <div>
      {/* ==================== MOBILE STOREFRONT (NiceOne-Inspired < md) ==================== */}
      <div className="md:hidden">
        <MobileHeroBanner fallbackImage={hero} />
        <MobileCategoryCirclesGrid roots={roots} allCategories={categories} />

        {/* Offers First (Matches NiceOne's top deals rail right below circular categories) */}
        <MobileProductRail
          title="أقوى العروض والخصومات"
          products={offers}
          categories={categories}
          viewAllSearch={{ category: "offers", q: "", sort: "newest" }}
        />

        {/* Bestsellers */}
        <MobileProductRail
          title="الأكثر مبيعاً"
          products={bestsellers}
          categories={categories}
          viewAllSearch={{ category: "", q: "", sort: "bestseller" }}
        />

        <AdStrip placement="strip" />

        {/* New Arrivals */}
        <MobileProductRail
          title="وصل حديثاً"
          products={latest}
          categories={categories}
          viewAllSearch={{ new: "1", q: "", sort: "newest" }}
        />

        {/* Shop by Brand */}
        {brands.length > 0 && (
          <section className="px-3.5 py-3">
            <div className="flex items-center justify-between gap-2 pb-1">
              <h2 className="font-sans text-[15px] font-extrabold tracking-tight text-foreground">
                تسوق حسب الماركة
              </h2>
              <Link
                to="/categories"
                className="shrink-0 text-xs font-bold text-primary underline underline-offset-4"
              >
                عرض الكل
              </Link>
            </div>
            <BrandCarousel brands={brands} />
          </section>
        )}

        <AdStrip placement="content" />

        {/* Suggested */}
        <MobileProductRail
          title="مقترحاتنا لك"
          products={suggested}
          categories={categories}
          viewAllSearch={{ category: "", q: "", sort: "newest" }}
        />
      </div>

      {/* ==================== DESKTOP STOREFRONT (Preserved >= md) ==================== */}
      <div className="hidden md:block">
        {/* Unified smart search — opens the same instant search everywhere */}
        <div className="border-b border-border bg-card transition-colors">
          <div className="pt-3" />
          {roots.length > 0 && (
            <div className="circle-strip overflow-x-auto pb-3 [scrollbar-width:none]">
              <div className="circle-strip-track flex w-max gap-3 px-3">
                {[...roots, ...roots].map((c, i) => (
                  <Link
                    key={`${c.id}-${i}`}
                    to="/products"
                    search={{ category: c.slug, q: "", sort: "newest" }}
                    aria-hidden={i >= roots.length}
                    tabIndex={i >= roots.length ? -1 : 0}
                    className="flex w-20 shrink-0 flex-col items-center gap-1"
                  >
                    <span className="h-[72px] w-[72px] overflow-hidden rounded-full border-2 border-primary/40 bg-muted p-0.5 shadow-soft">
                      <SmartImage
                        paths={c.image ? [c.image] : c.cover_image ? [c.cover_image] : []}
                        fallback={fallbackFor(c.slug)}
                        alt={c.name}
                        size="card"
                        width={72}
                        height={72}
                        sizes="72px"
                        className="h-full w-full rounded-full object-cover"
                      />
                    </span>
                    <span className="line-clamp-2 w-full text-center text-[11px] leading-tight font-bold text-foreground">
                      {c.name}
                    </span>
                  </Link>
                ))}
              </div>
            </div>
          )}
        </div>

        <TrustTicker />

        <HeroAds fallbackImage={hero} />

        {/* Compact Action Strip below Banner */}
        <section className="border-b border-border/50 bg-background/80 py-3.5 md:py-4">
          <div className="mx-auto max-w-6xl px-4">
            <h1 className="sr-only">
              {settings?.hero_title || "مفتاح الجمال — بوابتك الموثوقة لعالم الجمال"}
            </h1>
            <div className="flex flex-wrap items-center justify-center gap-2.5 sm:gap-3">
              <Link
                to="/products"
                className="inline-flex min-h-[42px] items-center justify-center whitespace-nowrap rounded-xl gradient-gold px-6 py-2.5 text-xs font-bold text-primary-foreground shadow-soft transition-all duration-200 hover:opacity-95 active:scale-95 sm:px-8 sm:text-sm"
              >
                تسوق الآن
              </Link>
              <Link
                to="/products"
                search={{ category: "offers", q: "", sort: "newest" }}
                className="inline-flex min-h-[42px] items-center justify-center whitespace-nowrap rounded-xl border border-primary/35 bg-card px-6 py-2.5 text-xs font-bold text-primary shadow-soft transition-all duration-200 hover:bg-secondary hover:shadow-lift active:scale-95 sm:px-8 sm:text-sm"
              >
                عروض هذا الأسبوع
              </Link>
            </div>
          </div>
        </section>

        {/* Shop by brand — يُبنى تلقائياً من أقسام نوع «ماركة» */}
        {brands.length > 0 && (
          <section className="mx-auto max-w-6xl px-4 pt-6 pb-4 md:pt-8">
            <SectionTitle title="تسوق حسب الماركة" subtitle="ماركات أصلية مختارة بعناية" />
            <BrandCarousel brands={brands} />
          </section>
        )}

        {/* Quick categories */}
        <section className="mx-auto max-w-6xl px-4 pt-6 pb-8 md:pt-8">
          <SectionTitle title="تسوق حسب التصنيف" subtitle="اختر ما يناسب روتين جمالك اليومي" />
          <div className="mt-6 grid grid-cols-3 gap-3 sm:grid-cols-4 md:gap-4 lg:grid-cols-6">
            {roots.map((c) => (
              <div key={c.id} className="flex flex-col gap-2">
                <Link
                  to="/products"
                  search={{ category: c.slug, q: "", sort: "newest" }}
                  className="group overflow-hidden rounded-2xl border border-border bg-card p-2 shadow-soft transition-all duration-300 hover:-translate-y-1 hover:border-primary/40 hover:shadow-lift"
                >
                  <div className="aspect-square overflow-hidden rounded-xl bg-muted">
                    <SmartImage
                      paths={c.image ? [c.image] : c.cover_image ? [c.cover_image] : []}
                      fallback={fallbackFor(c.slug)}
                      alt={c.name}
                      size="card"
                      width={220}
                      height={220}
                      sizes="(max-width: 640px) 33vw, 180px"
                      className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-105"
                    />
                  </div>

                  <p className="pt-2 text-center text-xs font-bold text-foreground transition-colors group-hover:text-primary sm:text-sm">
                    {c.name}
                  </p>
                </Link>
                {childrenOf(categories, c.id).length > 0 && (
                  <div className="hidden flex-wrap justify-center gap-1.5 sm:flex">
                    {childrenOf(categories, c.id)
                      .slice(0, 3)
                      .map((sub) => (
                        <Link
                          key={sub.id}
                          to="/products"
                          search={{ category: sub.slug, q: "", sort: "newest" }}
                          className="rounded-lg border border-border bg-card px-2.5 py-1 text-[11px] font-medium text-muted-foreground transition-all hover:border-primary/50 hover:text-primary active:scale-95"
                        >
                          {sub.name}
                        </Link>
                      ))}
                  </div>
                )}
              </div>
            ))}
          </div>
        </section>

        <AdStrip placement="strip" />

        {/* Bestsellers */}
        {bestsellers.length > 0 && (
          <section className="mx-auto max-w-6xl px-4 py-8">
            <SectionRow
              title="الأكثر مبيعاً"
              subtitle="اختيارات عملائنا المفضلة"
              sort="bestseller"
            />
            <ProductGrid products={bestsellers} categories={categories} className="mt-4" />
          </section>
        )}

        {/* Offers */}
        {offers.length > 0 && (
          <section className="gradient-soft py-8">
            <div className="mx-auto max-w-6xl px-4">
              <SectionRow
                title="عروض وخصومات"
                subtitle="وفّر أكثر على منتجاتك المفضلة"
                category="offers"
              />
              <ProductGrid products={offers} categories={categories} className="mt-4" />
            </div>
          </section>
        )}

        {/* Latest */}
        <section className="mx-auto max-w-6xl px-4 py-8">
          <AdStrip placement="content" />
          <SectionRow title="وصل حديثاً" subtitle="أحدث ما أضيف إلى المتجر" />
          <ProductGrid products={latest} categories={categories} className="mt-4" />
        </section>

        {/* Suggested */}
        {suggested.length > 0 && (
          <section className="mx-auto max-w-6xl px-4 pb-8">
            <SectionRow title="منتجات مقترحة لك" subtitle="مختارة بعناية من فريقنا" />
            <ProductGrid products={suggested} categories={categories} className="mt-4" />
          </section>
        )}
      </div>

      {/* Compact Testimonials & Collapsible Store Rating */}
      <section className="mx-auto max-w-5xl px-4 py-6 md:py-8">
        <div className="text-center">
          <h2 className="font-display text-lg font-extrabold text-foreground md:text-2xl">
            آراء وتقييمات العملاء
          </h2>
          <p className="mt-1 text-xs text-muted-foreground">ثقتكم هي رأس مالنا ورضاكم غايتنا</p>
          <span className="mx-auto mt-2.5 block h-0.5 w-10 rounded-full bg-gold" />
        </div>

        {testimonials.length > 0 && (
          <div className="no-scrollbar mt-4 flex snap-x snap-mandatory gap-3 overflow-x-auto pb-1 sm:grid sm:grid-cols-2 sm:overflow-visible lg:grid-cols-3">
            {testimonials.map((t) => (
              <figure
                key={t.id}
                className="flex w-[260px] shrink-0 snap-start flex-col justify-between rounded-2xl border border-border/80 bg-card p-4 text-card-foreground shadow-2xs transition-all duration-200 hover:border-gold/45 hover:shadow-soft sm:w-auto"
              >
                <div>
                  <div className="flex items-center justify-between gap-2 text-[11px] font-bold">
                    <div className="flex items-center gap-0.5">
                      {Array.from({ length: 5 }).map((_, i) => (
                        <Star
                          key={i}
                          strokeWidth={1.75}
                          className={`h-3 w-3 ${
                            i < t.rating
                              ? "fill-amber-400 text-amber-400"
                              : "text-muted-foreground/25"
                          }`}
                        />
                      ))}
                    </div>
                    <span className="tabular-nums text-muted-foreground">{t.rating}/5</span>
                  </div>
                  <blockquote className="mt-2.5 line-clamp-3 text-xs leading-6 text-muted-foreground">
                    {t.content}
                  </blockquote>
                </div>
                <figcaption className="mt-3 flex items-center gap-2.5 border-t border-border/55 pt-2.5">
                  <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-gold-soft text-gold">
                    <UserRound strokeWidth={1.8} className="h-4 w-4" />
                  </span>
                  <div className="min-w-0">
                    <span className="block truncate text-xs font-extrabold text-foreground">
                      {t.customer_name}
                    </span>
                    <span className="inline-flex items-center gap-1 text-[10px] font-bold text-gold">
                      <CheckCircle2 strokeWidth={1.8} className="h-3 w-3" />
                      عميل موثوق
                    </span>
                  </div>
                </figcaption>
              </figure>
            ))}
          </div>
        )}

        <StoreRating />
      </section>

      {/* About */}
      <section className="mx-auto max-w-4xl px-4 py-8 text-center md:py-10">
        <div className="rounded-3xl border border-border/80 bg-card p-6 shadow-soft sm:p-8">
          <h2 className="font-display text-xl font-extrabold text-foreground md:text-2xl">
            عن مفتاح الجمال
          </h2>
          <p className="mt-1 text-xs font-extrabold tracking-wide text-gold sm:text-sm">
            بوابتك الموثوقة لعالم الجمال
          </p>
          <p className="mx-auto mt-3 max-w-2xl text-xs leading-7 text-muted-foreground sm:text-sm md:leading-8">
            {settings?.about ??
              "مفتاح الجمال — بوابتك الموثوقة لعالم الجمال. متجر متخصص في أرقى منتجات العناية بالبشرة والشعر والمكياج والعطور، نختار لك الأفضل عالمياً بجودة أصلية مضمونة وخدمة متميزة."}
          </p>
        </div>
      </section>
    </div>
  );
}

function SectionTitle({ title: t, subtitle }: { title: string; subtitle: string }) {
  return (
    <div className="text-center">
      <h2 className="font-display text-xl font-extrabold text-foreground md:text-3xl">{t}</h2>
      <p className="mt-1.5 text-xs text-muted-foreground sm:text-sm">{subtitle}</p>
      <span className="mx-auto mt-2.5 block h-0.5 w-12 rounded-full bg-gold" />
    </div>
  );
}

function SectionRow({
  title: t,
  subtitle,
  category = "",
  sort = "newest",
}: {
  title: string;
  subtitle: string;
  category?: string;
  sort?: "newest" | "bestseller";
}) {
  return (
    <div className="flex items-end justify-between gap-3">
      <div>
        <h2 className="font-display text-lg font-extrabold text-foreground md:text-2xl">{t}</h2>
        <p className="mt-1 text-xs text-muted-foreground sm:text-sm">{subtitle}</p>
      </div>
      <Link
        to="/products"
        search={{ category, q: "", sort }}
        className="shrink-0 rounded-xl border border-primary/40 bg-card px-4 py-2 text-xs font-bold text-primary shadow-soft transition-all duration-200 hover:bg-secondary hover:shadow-lift active:scale-95 sm:text-sm"
      >
        عرض الكل
      </Link>
    </div>
  );
}
