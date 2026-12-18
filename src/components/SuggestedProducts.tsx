import { memo, useMemo } from "react";
import { Link, useNavigate } from "@tanstack/react-router";
import { Heart, Layers, ShoppingBag, Star } from "lucide-react";
import { toast } from "sonner";
import { SmartImage } from "@/components/SmartImage";
import { Watermark } from "@/components/Watermark";
import { useProductBrand } from "@/lib/brands";
import { useCart } from "@/lib/cart";
import { useCurrency } from "@/lib/currency";
import { useFavorites } from "@/lib/favorites";
import { buildFallbackPaths } from "@/lib/image-pipeline";
import { fallbackFor } from "@/lib/images";
import { computeDiscountPercent } from "@/lib/mobile-home-helpers";
import { useProductsWithOptions } from "@/lib/options";
import { useReviewStats } from "@/lib/reviews";
import { pickSuggestedProducts } from "@/lib/suggested-products-helpers";
import { priceOf, useCategories, useProducts, type Category, type Product } from "@/lib/store";

const SuggestedProductCard = memo(function SuggestedProductCard({
  product,
  categories,
  showWishlist = true,
  showRating = true,
}: {
  product: Product;
  categories: Category[];
  showWishlist?: boolean;
  showRating?: boolean;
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
    <article className="group flex flex-col overflow-hidden rounded-2xl border border-border/65 bg-card shadow-2xs transition-all duration-200 hover:border-gold/45 hover:shadow-soft">
      {/* Square Clean Image Stage */}
      <div className="relative aspect-square w-full overflow-hidden bg-white dark:bg-muted/25">
        <Link
          to="/product/$slug"
          params={{ slug: product.slug }}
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
            className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
          />
          <Watermark place="card" />
          {outOfStock && (
            <span className="absolute inset-0 flex items-center justify-center bg-background/85 text-[10px] font-extrabold text-destructive">
              نفدت الكمية
            </span>
          )}
        </Link>

        {/* Top-start compact badge */}
        {!outOfStock && (product.is_bestseller || product.is_featured) && (
          <span
            className={`pointer-events-none absolute start-1.5 top-1.5 z-10 rounded-full px-2 py-0.5 text-[8.5px] font-bold shadow-2xs sm:text-[9.5px] ${
              product.is_bestseller
                ? "bg-primary/90 text-primary-foreground"
                : "bg-success text-white"
            }`}
          >
            {product.is_bestseller ? "الأكثر مبيعاً" : "الأكثر شهرة"}
          </span>
        )}

        {/* Top-end Wishlist Heart */}
        {showWishlist && (
          <button
            type="button"
            onClick={() => {
              const added = toggle(product.id);
              toast.success(added ? "أُضيف إلى المفضلة" : "أُزيل من المفضلة");
            }}
            aria-label={
              fav ? `إزالة ${product.name} من المفضلة` : `إضافة ${product.name} إلى المفضلة`
            }
            className="absolute end-1.5 top-1.5 z-10 flex h-7 w-7 items-center justify-center rounded-full bg-white/85 text-foreground/80 backdrop-blur-xs transition-transform active:scale-90 dark:bg-card/85 sm:h-8 sm:w-8"
          >
            <Heart
              strokeWidth={1.85}
              className={`h-3.5 w-3.5 transition-colors sm:h-4 sm:w-4 ${
                fav ? "fill-rose text-rose" : "text-foreground/75"
              }`}
            />
          </button>
        )}

        {/* Bottom-end Circular Quick-Add Bag Button */}
        {!outOfStock && (
          <button
            type="button"
            onClick={handleQuickAdd}
            aria-label={
              hasOptions ? `اختيار خيارات ${product.name}` : `أضف ${product.name} إلى السلة`
            }
            className="absolute bottom-1.5 end-1.5 z-10 flex h-8 w-8 items-center justify-center rounded-full border border-border/70 bg-secondary/95 text-foreground shadow-xs transition-all hover:border-gold hover:bg-primary hover:text-primary-foreground active:scale-90 dark:bg-card/95"
          >
            {hasOptions ? (
              <Layers strokeWidth={1.8} className="h-3.5 w-3.5 sm:h-4 sm:w-4" />
            ) : (
              <ShoppingBag strokeWidth={1.8} className="h-3.5 w-3.5 sm:h-4 sm:w-4" />
            )}
          </button>
        )}
      </div>

      {/* Compact Details Body */}
      <div className="flex flex-1 flex-col gap-0.5 p-2 pt-1.5 text-start sm:p-2.5">
        {showRating && stat?.count ? (
          <div className="flex items-center gap-0.5 text-[9.5px] tabular-nums sm:text-[10.5px]">
            <Star className="h-3 w-3 fill-amber-400 text-amber-400" aria-hidden="true" />
            <span className="font-bold text-foreground">{stat.avg.toFixed(1)}</span>
            <span className="text-muted-foreground">({stat.count})</span>
          </div>
        ) : null}

        {(brand?.name || category?.name) && (
          <span className="truncate text-[10px] font-bold text-muted-foreground sm:text-[11px]">
            {brand?.name || category?.name}
          </span>
        )}

        <Link
          to="/product/$slug"
          params={{ slug: product.slug }}
          className="line-clamp-2 min-h-[28px] text-[11px] font-semibold leading-[1.35] text-foreground transition-colors hover:text-gold sm:min-h-[32px] sm:text-xs"
        >
          {product.name}
        </Link>

        <div className="mt-auto pt-1">
          {discountPct !== null ? (
            <div className="flex flex-wrap items-center justify-between gap-1">
              <div className="min-w-0">
                <span className="block truncate text-[9.5px] font-medium tabular-nums text-muted-foreground line-through">
                  {format(Number(product.price))}
                </span>
                <span className="block truncate text-[12px] font-extrabold tabular-nums text-rose sm:text-[13px]">
                  {formatUnit(product.id, finalPrice)}
                </span>
              </div>
              <span className="shrink-0 rounded-md bg-rose-soft px-1.5 py-0.5 text-[9px] font-extrabold tabular-nums text-rose sm:text-[10px]">
                -{discountPct}%
              </span>
            </div>
          ) : (
            <span className="block truncate text-[12px] font-extrabold tabular-nums text-foreground sm:text-[13px]">
              {formatUnit(product.id, finalPrice)}
            </span>
          )}
        </div>
      </div>
    </article>
  );
});

/**
 * منتجات مقترحة («منتجات قد تنال إعجابك») لشاشات المفضلة وسلة التسوق.
 */
export function SuggestedProducts({
  title = "منتجات قد تنال إعجابك",
  excludeIds = [],
  limit = 9,
  showWishlist = true,
  showRating = true,
  className = "",
}: {
  title?: string;
  excludeIds?: string[];
  limit?: number;
  showWishlist?: boolean;
  showRating?: boolean;
  className?: string;
}) {
  const { data: products = [] } = useProducts();
  const { data: categories = [] } = useCategories();

  const list = useMemo(
    () => pickSuggestedProducts(products, excludeIds, limit),
    [products, excludeIds, limit],
  );

  if (list.length === 0) return null;

  return (
    <section className={`mt-8 text-start ${className}`}>
      <div className="mb-3.5 flex items-center justify-between gap-2">
        <h2 className="font-sans text-[16px] font-extrabold tracking-tight text-foreground sm:font-display sm:text-xl">
          {title}
        </h2>
        <Link
          to="/products"
          className="shrink-0 text-xs font-bold text-gold underline-offset-4 hover:underline"
        >
          عرض الكل
        </Link>
      </div>
      <div className="grid grid-cols-3 gap-2 sm:grid-cols-4 sm:gap-3 lg:grid-cols-5">
        {list.map((product) => (
          <SuggestedProductCard
            key={product.id}
            product={product}
            categories={categories}
            showWishlist={showWishlist}
            showRating={showRating}
          />
        ))}
      </div>
    </section>
  );
}
