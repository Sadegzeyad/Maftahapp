import { Link } from "@tanstack/react-router";
import { SmartImage } from "@/components/SmartImage";
import defaultStoreLogo from "@/assets/logo.png";
import { BRAND_SUBTITLE, resolveStoreName } from "@/lib/brand";
import { useSettings } from "@/lib/store";

/** Store name colour is configurable from the dashboard; foreground is the default. */
export function brandColorClass(value?: string | null) {
  if (value === "gold") return "text-gold";
  if (value === "rose") return "text-rose";
  if (value === "gradient") return "text-gradient-gold";
  return "text-foreground";
}

export function BrandMark({
  size = "md",
  asLink = true,
  showSubtitle,
  className = "",
}: {
  size?: "sm" | "md" | "lg";
  asLink?: boolean;
  showSubtitle?: boolean;
  className?: string;
}) {
  const { data: settings } = useSettings();
  const storeName = resolveStoreName(settings?.store_name);
  const shouldShowSubtitle = showSubtitle ?? size !== "sm";

  const img = size === "lg" ? "h-14 w-14" : size === "sm" ? "h-9 w-9" : "h-11 w-11 sm:h-12 sm:w-12";
  const text =
    size === "lg"
      ? "text-lg md:text-xl"
      : size === "sm"
        ? "text-xs"
        : "text-[clamp(0.9rem,2.4vw,1.08rem)]";

  const inner = (
    <>
      {settings?.logo ? (
        <SmartImage
          paths={[settings.logo]}
          size="card"
          src={defaultStoreLogo}
          fallback={defaultStoreLogo}
          alt={storeName}
          eager
          wrapperClassName={`relative ${img} shrink-0 overflow-hidden rounded-xl border border-border/80 bg-white p-0.5 flex items-center justify-center shadow-2xs transition-transform duration-200 group-hover/brand:scale-[1.03]`}
          className="h-full w-full rounded-lg object-contain"
        />
      ) : (
        <span
          className={`relative ${img} shrink-0 overflow-hidden rounded-xl border border-border/80 bg-white p-0.5 flex items-center justify-center shadow-2xs transition-transform duration-200 group-hover/brand:scale-[1.03]`}
        >
          <img
            src={defaultStoreLogo}
            alt={storeName}
            decoding="async"
            className="h-full w-full rounded-lg object-contain"
          />
        </span>
      )}
      <span className="flex min-w-0 flex-col">
        <span
          suppressHydrationWarning
          className={`truncate font-display font-bold tracking-tight leading-tight ${text} ${brandColorClass(settings?.brand_text_color)}`}
        >
          {storeName}
        </span>
        {shouldShowSubtitle && (
          <span
            className={`truncate text-[10.5px] font-bold leading-tight ${
              settings?.brand_text_color === "gold" ? "text-rose" : "text-gold"
            }`}
          >
            {BRAND_SUBTITLE}
          </span>
        )}
      </span>
    </>
  );

  const containerClasses = `group/brand inline-flex min-w-0 shrink-0 items-center gap-2.5 ${className}`;

  if (!asLink) return <div className={containerClasses}>{inner}</div>;
  return (
    <Link to="/" className={containerClasses}>
      {inner}
    </Link>
  );
}
