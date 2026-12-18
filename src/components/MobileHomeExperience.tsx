import { memo, useEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigate } from "@tanstack/react-router";
import { Heart, Layers, Percent, ShoppingBag, Star } from "lucide-react";
import { toast } from "sonner";
import { SmartImage } from "@/components/SmartImage";
import { Watermark } from "@/components/Watermark";
import { useBanners } from "@/lib/banners";
import { useBannerLighting } from "@/lib/banner-lighting";
import { useProductBrand } from "@/lib/brands";
import { useCart } from "@/lib/cart";
import { useCurrency } from "@/lib/currency";
import { useFavorites } from "@/lib/favorites";
import { buildFallbackPaths } from "@/lib/image-pipeline";
import { fallbackFor } from "@/lib/images";
import {
  buildMobileCategoryTiles,
  computeDiscountPercent,
  type MobileCategoryTile,
} from "@/lib/mobile-home-helpers";
import { DEFAULT_HERO_BANNERS } from "@/lib/default-banners";
import { useProductsWithOptions } from "@/lib/options";
import { useReviewStats } from "@/lib/reviews";
import { priceOf, type Category, type Product } from "@/lib/store";

/**
 * Full-bleed edge-to-edge swipeable hero banner designed for mobile screens (< md).
 * Sits directly beneath the slim dark promo strip, with space at top for the overlaid
 * floating search header and a soft bottom transition for the overlapping 2-row category rail.
 */
export function MobileHeroBanner({ fallbackImage }: { fallbackImage: string }) {
  const { data: banners } = useBanners("hero");
  const { level } = useBannerLighting();
  const [activeIdx, setActiveIdx] = useState(0);
  const pausedRef = useRef(false);
  const touchStartX = useRef<number | null>(null);

  const slides = useMemo(() => {
    if (banners.length > 0) return banners;
    return DEFAULT_HERO_BANNERS;
  }, [banners]);

  useEffect(() => {
    setActiveIdx(0);
  }, [slides.length]);

  useEffect(() => {
    if (slides.length < 2) return undefined;
    const timer = window.setInterval(() => {
      if (!pausedRef.current) {
        setActiveIdx((prev) => (prev + 1) % slides.length);
      }
    }, 5500);
    return () => window.clearInterval(timer);
  }, [slides.length]);

  const current = Math.min(activeIdx, slides.length - 1);

  const handleTouchStart = (e: React.TouchEvent) => {
    pausedRef.current = true;
    touchStartX.current = e.touches[0]?.clientX ?? null;
  };

  const handleTouchEnd = (e: React.TouchEvent) => {
    const startX = touchStartX.current;
    const endX = e.changedTouches[0]?.clientX ?? null;
    if (startX !== null && endX !== null && slides.length > 1) {
      const delta = endX - startX;
      if (Math.abs(delta) > 36) {
        // RTL: swipe right advances to next, swipe left goes back
        setActiveIdx((prev) =>
          delta > 0 ? (prev + 1) % slides.length : (prev - 1 + slides.length) % slides.length,
        );
      }
    }
    touchStartX.current = null;
    window.setTimeout(() => {
      pausedRef.current = false;
    }, 4000);
  };

  return (
    <section
      aria-label="العروض الرئيسية"
      className="relative -mt-[92px] w-full overflow-hidden bg-muted md:hidden"
      onTouchStart={handleTouchStart}
      onTouchEnd={handleTouchEnd}
    >
      <div className="relative h-[445px] w-full sm:h-[475px]">
        {slides.map((slide, idx) => {
          const isCurrent = idx === current;
          const isArtworkOnly = "artworkOnly" in slide && slide.artworkOnly === true;
          const isLocalAsset = Boolean(slide.image && slide.image.startsWith("/"));
          const targetUrl = slide.cta_url?.trim() || "/products";
          const isExternal = targetUrl.startsWith("http");

          const mediaLayer = (
            <>
              {isLocalAsset && slide.image ? (
                <img
                  src={slide.image}
                  alt={slide.title}
                  loading={idx === 0 ? "eager" : "lazy"}
                  decoding="async"
                  className="absolute inset-0 h-full w-full object-cover object-center"
                />
              ) : (
                <SmartImage
                  size="detail"
                  paths={slide.image ? [slide.image] : []}
                  fallback={fallbackImage || fallbackFor()}
                  alt={slide.title}
                  eager={idx === 0}
                  wrapperClassName="absolute inset-0"
                  className="h-full w-full object-cover object-center"
                />
              )}
              {/* Subtle top scrim keeps the overlaid floating header readable over bright banners */}
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-x-0 top-0 z-[1] h-24 bg-gradient-to-b from-black/28 via-black/8 to-transparent"
              />
              {/* Soft configurable banner lighting scrim only for non-artwork DB banners */}
              {!isArtworkOnly && (
                <div
                  aria-hidden="true"
                  style={{ opacity: Math.min(level, 45) / 100 }}
                  data-banner-lighting
                  className="pointer-events-none absolute inset-x-0 bottom-0 z-[1] h-40 bg-gradient-to-t from-black/55 via-black/20 to-transparent"
                />
              )}
              {/* Bottom seamless blend into the storefront canvas where circular categories overlap */}
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-x-0 bottom-0 z-[2] h-10 bg-gradient-to-t from-background via-background/40 to-transparent"
              />

              {/* Compact editorial caption inside hero (only for non-artwork DB banners) */}
              {!isArtworkOnly && slide.title && (
                <div className="pointer-events-none absolute inset-x-4 bottom-16 z-[3] flex flex-col items-start gap-1 text-start">
                  {slide.badge && (
                    <span className="rounded-full bg-black/50 px-2.5 py-0.5 text-[10px] font-bold text-white backdrop-blur-xs">
                      {slide.badge}
                    </span>
                  )}
                  <h1 className="font-display max-w-[82%] text-xl font-extrabold leading-snug text-white drop-shadow-[0_2px_8px_rgba(0,0,0,0.45)]">
                    {slide.title}
                  </h1>
                  {slide.subtitle && (
                    <p className="line-clamp-1 max-w-[78%] text-xs font-bold text-amber-200 drop-shadow-[0_1px_4px_rgba(0,0,0,0.65)]">
                      {slide.subtitle}
                    </p>
                  )}
                </div>
              )}
            </>
          );

          return (
            <div
              key={slide.id}
              aria-hidden={!isCurrent}
              className={`absolute inset-0 transition-opacity duration-500 ease-out ${
                isCurrent ? "z-[2] opacity-100" : "pointer-events-none z-[1] opacity-0"
              }`}
            >
              {isExternal ? (
                <a
                  href={targetUrl}
                  target="_blank"
                  rel="noreferrer"
                  aria-label={slide.title || "عرض الإعلان"}
                  className="block h-full w-full"
                >
                  {mediaLayer}
                </a>
              ) : (
                <Link
                  to={targetUrl}
                  aria-label={slide.title || "عرض الإعلان"}
                  className="block h-full w-full"
                >
                  {mediaLayer}
                </Link>
              )}
            </div>
          );
        })}

        {/* Pagination Dots */}
        {slides.length > 1 && (
          <div
            className="absolute inset-x-0 bottom-10 z-10 flex items-center justify-center gap-1.5"
            role="tablist"
            aria-label="شرائح العروض"
          >
            {slides.map((s, idx) => {
              const active = idx === current;
              return (
                <button
                  key={s.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  aria-label={`عرض ${idx + 1}`}
                  onClick={() => {
                    pausedRef.current = true;
                    setActiveIdx(idx);
                  }}
                  className={`rounded-full transition-all duration-200 ${
                    active
                      ? "h-2 w-2 bg-foreground shadow-2xs ring-2 ring-white/70 dark:bg-white dark:ring-black/40"
                      : "h-1.5 w-1.5 bg-foreground/35 dark:bg-white/40"
                  }`}
                />
              );
            })}
          </div>
        )}
      </div>
    </section>
  );
}

/**
 * 2-row horizontal scrollable circular category & quick-entry strip.
 * Overlaps the soft bottom fade of the mobile hero banner just like NiceOne.
 */
export function MobileCategoryCirclesGrid({
  roots,
  allCategories,
}: {
  roots: Category[];
  allCategories: Category[];
}) {
  const tiles = useMemo(
    () => buildMobileCategoryTiles(roots, allCategories),
    [roots, allCategories],
  );

  if (tiles.length === 0) return null;

  const useTwoRows = tiles.length >= 5;

  return (
    <section
      aria-label="تصفح الأقسام السريعة"
      className="relative z-10 -mt-7 border-b border-border/60 bg-gradient-to-b from-transparent via-background/90 to-background pb-3.5 pt-1 md:hidden"
    >
      <div
        className={`no-scrollbar grid grid-flow-col auto-cols-[74px] gap-x-2.5 gap-y-3 overflow-x-auto px-3 pt-0.5 ${
          useTwoRows ? "grid-rows-2" : "grid-rows-1 justify-center"
        }`}
      >
        {tiles.map((tile) => (
          <MobileCategoryTileItem key={tile.id} tile={tile} />
        ))}
      </div>
    </section>
  );
}

function MobileCategoryTileItem({ tile }: { tile: MobileCategoryTile }) {
  return (
    <Link
      to="/products"
      search={tile.search as never}
      className="group flex w-[74px] flex-col items-center gap-1.5 active:scale-95 transition-transform duration-150"
    >
      <span className="flex h-[62px] w-[62px] items-center justify-center overflow-hidden rounded-full border border-border/70 bg-white shadow-soft ring-2 ring-background dark:bg-card">
        {tile.kind === "offers" ? (
          <span className="flex h-full w-full items-center justify-center bg-rose-soft/80 text-rose">
            <Percent strokeWidth={2.5} className="h-7 w-7" />
          </span>
        ) : tile.kind === "new" ? (
          <span className="flex h-full w-full flex-col items-center justify-center bg-secondary/70 px-1 text-center leading-tight text-foreground">
            <span className="text-[11px] font-black">وصل</span>
            <span className="text-[10px] font-extrabold text-primary">حديثاً</span>
          </span>
        ) : tile.kind === "bestseller" ? (
          <span className="flex h-full w-full flex-col items-center justify-center bg-gold-soft/80 px-1 text-center leading-tight text-foreground">
            <Star strokeWidth={2} className="mb-0.5 h-3.5 w-3.5 fill-amber-400 text-amber-400" />
            <span className="text-[9.5px] font-black">الأكثر مبيعاً</span>
          </span>
        ) : (
          <SmartImage
            paths={tile.image ? [tile.image] : []}
            fallback={fallbackFor(tile.slug)}
            alt={tile.label}
            size="card"
            width={64}
            height={64}
            sizes="64px"
            className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
          />
        )}
      </span>
      <span className="w-full truncate text-center text-[11px] font-bold leading-tight text-foreground">
        {tile.label}
      </span>
    </Link>
  );
}

/**
 * Mobile horizontal swipable product card modeled after NiceOne's crisp retail card:
 * square clean photo stage, top-end wishlist heart, optional bestseller tag,
 * bottom-end circular add-to-cart/options button, rating row, brand, 2-line title, and price with blush discount badge.
 */
const MobileProductCard = memo(function MobileProductCard({
  product,
  categories,
  eager = false,
}: {
  product: Product;
  categories: Category[];
  eager?: boolean;
}) {
  const cart = useCart();
  const navigate = useNavigate();
  const { formatUnit, format } = useCurrency();
  const { isFavorite, toggle } = useFavorites();
  const { data: stats } = useReviewStats();
  const { data: withOptions } = useProductsWithOptions();

  const hasOptions = withOptions?.has(product.id) ?? false;
  const category = categories.find((c) => c.id === product.category_id);
  const brand = useProductBrand(product, category);
  const cardFallbackPaths = buildFallbackPaths(
    product.images?.slice(1),
    category?.image,
    category?.cover_image,
  );
  const finalPrice = priceOf(product);
  const discountPct = computeDiscountPercent(product.price, product.discount_price);
  const fav = isFavorite(product.id);
  const stat = stats?.[product.id];
  const outOfStock = product.stock <= 0;

  const handleQuickAdd = () => {
    if (outOfStock) return;
    if (hasOptions) {
      void navigate({ to: "/product/$slug", params: { slug: product.slug } });
      return;
    }
    cart.add({
      id: product.id,
      name: product.name,
      slug: product.slug,
      price: finalPrice,
      image: product.images?.[0] ?? null,
    });
    toast.success("تمت الإضافة إلى السلة");
  };

  return (
    <article className="group flex w-[148px] shrink-0 snap-start flex-col overflow-hidden rounded-2xl border border-border/60 bg-card shadow-2xs transition-colors">
      {/* Square Image Stage */}
      <div className="relative aspect-square w-full overflow-hidden bg-white dark:bg-muted/25">
        <Link
          to="/product/$slug"
          params={{ slug: product.id }}
          className="block h-full w-full"
          aria-label={product.name}
        >
          <SmartImage
            paths={product.images}
            fallbackPaths={cardFallbackPaths}
            fallback={fallbackFor(category?.slug)}
            thumbnail
            size="card"
            alt={product.name}
            eager={eager}
            className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
          />
          <Watermark place="card" />
          {outOfStock && (
            <span className="absolute inset-0 flex items-center justify-center bg-background/85 text-[11px] font-extrabold text-destructive">
              نفدت الكمية
            </span>
          )}
        </Link>

        {/* Top-start subtle single badge (bestseller) */}
        {product.is_bestseller && !outOfStock && (
          <span className="pointer-events-none absolute start-2 top-2 z-10 rounded-full bg-primary/90 px-2 py-0.5 text-[9px] font-bold text-primary-foreground shadow-2xs">
            الأكثر مبيعاً
          </span>
        )}

        {/* Top-end Wishlist Heart */}
        <button
          type="button"
          onClick={() => {
            const added = toggle(product.id);
            toast.success(added ? "أُضيف إلى المفضلة" : "أُزيل من المفضلة");
          }}
          aria-label={
            fav ? `إزالة ${product.name} من المفضلة` : `إضافة ${product.name} إلى المفضلة`
          }
          className="absolute end-1.5 top-1.5 z-10 flex h-8 w-8 items-center justify-center rounded-full bg-white/80 text-foreground/80 backdrop-blur-xs transition-transform active:scale-90 dark:bg-card/80"
        >
          <Heart
            strokeWidth={1.8}
            className={`h-4 w-4 transition-colors ${
              fav ? "fill-rose text-rose" : "text-foreground/75"
            }`}
          />
        </button>

        {/* Bottom-end Circular Quick-Add / Options Button */}
        {!outOfStock && (
          <button
            type="button"
            onClick={handleQuickAdd}
            aria-label={
              hasOptions ? `اختيار خيارات ${product.name}` : `أضف ${product.name} إلى السلة`
            }
            className="absolute bottom-2 end-2 z-10 flex h-8 w-8 items-center justify-center rounded-full border border-border/70 bg-secondary/95 text-foreground shadow-xs transition-all hover:bg-primary hover:text-primary-foreground active:scale-90 dark:bg-card/95"
          >
            {hasOptions ? (
              <Layers strokeWidth={1.8} className="h-4 w-4" />
            ) : (
              <ShoppingBag strokeWidth={1.8} className="h-4 w-4" />
            )}
          </button>
        )}
      </div>

      {/* Product Details Body */}
      <div className="flex flex-1 flex-col gap-0.5 p-2.5 pt-2 text-start">
        {/* Rating Row */}
        {stat?.count ? (
          <div className="flex items-center gap-1 text-[10px] tabular-nums">
            <Star className="h-3 w-3 fill-amber-400 text-amber-400" aria-hidden="true" />
            <span className="font-bold text-foreground">{stat.avg.toFixed(1)}</span>
            <span className="text-muted-foreground">({stat.count})</span>
          </div>
        ) : null}

        {/* Brand or Category Kicker */}
        {(brand?.name || category?.name) && (
          <span className="truncate text-[10.5px] font-bold text-muted-foreground">
            {brand?.name || category?.name}
          </span>
        )}

        {/* Product Title */}
        <Link
          to="/product/$slug"
          params={{ slug: product.id }}
          className="line-clamp-2 min-h-[30px] text-[11.5px] font-semibold leading-[1.35] text-foreground transition-colors hover:text-primary"
        >
          {product.name}
        </Link>

        {/* Price Block */}
        <div className="mt-auto pt-1.5">
          {discountPct !== null ? (
            <div className="flex flex-col gap-0.5">
              <span className="truncate text-[10px] font-medium tabular-nums text-muted-foreground line-through">
                {format(Number(product.price))}
              </span>
              <div className="flex items-center justify-between gap-1">
                <span className="truncate text-[13px] font-extrabold tabular-nums text-primary">
                  {formatUnit(product.id, finalPrice)}
                </span>
                <span className="shrink-0 rounded-md bg-rose-soft px-1.5 py-0.5 text-[9.5px] font-extrabold tabular-nums text-rose">
                  -{discountPct}%
                </span>
              </div>
            </div>
          ) : (
            <span className="block truncate text-[13px] font-extrabold tabular-nums text-foreground">
              {formatUnit(product.id, finalPrice)}
            </span>
          )}
        </div>
      </div>
    </article>
  );
});

/**
 * Horizontal swipable mobile product section with clean NiceOne header ("Title" + underlined "عرض الكل").
 */
export function MobileProductRail({
  title,
  products,
  categories,
  viewAllSearch,
}: {
  title: string;
  products: Product[];
  categories: Category[];
  viewAllSearch: Record<string, string>;
}) {
  if (products.length === 0) return null;

  return (
    <section className="py-3 md:hidden">
      <div className="flex items-center justify-between gap-2 px-3.5 pb-2.5">
        <h2 className="font-sans text-[15px] font-extrabold tracking-tight text-foreground">
          {title}
        </h2>
        <Link
          to="/products"
          search={viewAllSearch as never}
          className="shrink-0 text-xs font-bold text-primary underline underline-offset-4 transition-opacity active:opacity-70"
        >
          عرض الكل
        </Link>
      </div>

      <div className="no-scrollbar flex snap-x snap-mandatory gap-2.5 overflow-x-auto px-3.5 pb-1.5">
        {products.map((p, idx) => (
          <MobileProductCard key={p.id} product={p} categories={categories} eager={idx < 3} />
        ))}
      </div>
    </section>
  );
}
