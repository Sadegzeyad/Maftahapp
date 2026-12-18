import { useEffect, useState } from "react";
import { Link, useRouterState } from "@tanstack/react-router";
import defaultStoreLogo from "@/assets/logo.png";
import { SmartImage } from "@/components/SmartImage";
import { BRAND_NAME } from "@/lib/brand";
import { useCart } from "@/lib/cart";
import { getMobileNavActiveKey, type MobileNavTabKey } from "@/lib/mobile-home-helpers";
import { useSettings } from "@/lib/store";

function HomeNavIcon({ active }: { active: boolean }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      aria-hidden="true"
      className="h-[22px] w-[22px]"
      stroke="currentColor"
      strokeWidth={active ? 1.9 : 1.55}
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M4.2 10.75a2.1 2.1 0 0 1 .78-1.64l5.7-4.5a2.1 2.1 0 0 1 2.64 0l5.7 4.5a2.1 2.1 0 0 1 .78 1.64l-.6 7.5a2.1 2.1 0 0 1-2.1 1.95H6.9a2.1 2.1 0 0 1-2.1-1.95l-.6-7.5Z" />
      <path d="M10.25 16.3h3.5" />
    </svg>
  );
}

function CategoriesNavIcon({ active }: { active: boolean }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      aria-hidden="true"
      className="h-[22px] w-[22px]"
      stroke="currentColor"
      strokeWidth={active ? 1.9 : 1.55}
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <rect x="3.5" y="3.5" width="7" height="7" rx="2" />
      <rect x="13.5" y="3.5" width="7" height="7" rx="2" />
      <rect x="3.5" y="13.5" width="7" height="7" rx="2" />
      <circle cx="16.4" cy="16.4" r="3.1" />
      <path d="m18.8 18.8 1.95 1.95" />
    </svg>
  );
}

function NewArrivalEmblem() {
  return (
    <svg viewBox="0 0 88 44" aria-hidden="true" className="h-[34px] w-[66px] shrink-0">
      <g transform="rotate(-7 44 22)">
        <path
          d="M66 9.5c3.5 1.1 6.2 3.5 7.4 6.6"
          fill="none"
          stroke="currentColor"
          strokeOpacity="0.45"
          strokeWidth="1.2"
          strokeLinecap="round"
          strokeDasharray="1.8 2.4"
        />
        <text
          x="36"
          y="19"
          textAnchor="middle"
          fontSize="14.5"
          fontWeight="900"
          fontFamily="ui-sans-serif, system-ui, -apple-system, sans-serif"
          letterSpacing="-0.4"
          fill="#C9A769"
          stroke="#1F1B18"
          strokeWidth="3.2"
          paintOrder="stroke"
          strokeLinejoin="round"
        >
          NEW
        </text>
        <text
          x="44"
          y="33.5"
          textAnchor="middle"
          fontSize="14.5"
          fontWeight="900"
          fontFamily="ui-sans-serif, system-ui, -apple-system, sans-serif"
          letterSpacing="-0.5"
          fill="#FFFFFF"
          stroke="#1F1B18"
          strokeWidth="3.4"
          paintOrder="stroke"
          strokeLinejoin="round"
        >
          ARRIVAL
        </text>
      </g>
    </svg>
  );
}

function ArabicOffersEmblem() {
  return (
    <svg viewBox="0 0 88 44" aria-hidden="true" className="h-[34px] w-[68px] shrink-0">
      <g transform="rotate(-5 44 22)">
        <text
          x="44"
          y="18.5"
          textAnchor="middle"
          fontSize="13.5"
          fontWeight="900"
          fontFamily="Tajawal, ui-sans-serif, system-ui, sans-serif"
          fill="#D4A64A"
          stroke="#1F1B18"
          strokeWidth="3"
          paintOrder="stroke"
          strokeLinejoin="round"
        >
          عروض
        </text>
        <text
          x="44"
          y="34"
          textAnchor="middle"
          fontSize="14"
          fontWeight="900"
          fontFamily="Tajawal, ui-sans-serif, system-ui, sans-serif"
          fill="#FFFFFF"
          stroke="#1F1B18"
          strokeWidth="3.2"
          paintOrder="stroke"
          strokeLinejoin="round"
        >
          خاصة
        </text>
      </g>
    </svg>
  );
}

/**
 * Animated 3-phase center badge in the mobile bottom nav:
 * Phase 0: English ("NEW ARRIVAL") -> Phase 1: Brand Logo -> Phase 2: Arabic ("عروض خاصة")
 */
function AnimatedOffersCenterBadge({ active }: { active: boolean }) {
  const { data: settings } = useSettings();
  const [phase, setPhase] = useState<0 | 1 | 2>(0);

  useEffect(() => {
    const timer = window.setInterval(() => {
      setPhase((prev) => ((prev + 1) % 3) as 0 | 1 | 2);
    }, 2400);
    return () => window.clearInterval(timer);
  }, []);

  const textLayerCls = (visible: boolean) =>
    `absolute inset-0 flex items-center justify-center transition-all duration-400 ease-out ${
      visible
        ? "translate-y-0 scale-100 opacity-100"
        : "pointer-events-none translate-y-2 scale-90 opacity-0"
    }`;

  const logoLayerCls = (visible: boolean) =>
    `absolute inset-0 z-10 flex items-center justify-center transition-all duration-500 ease-[cubic-bezier(0.22,1.28,0.36,1)] ${
      visible
        ? "-translate-y-3.5 scale-100 opacity-100"
        : "pointer-events-none translate-y-2 scale-75 opacity-0"
    }`;

  return (
    <span
      data-center-phase={phase}
      className={`relative block h-[38px] w-[68px] overflow-visible transition-transform duration-200 ${
        active ? "scale-105" : ""
      }`}
    >
      {/* Phase 0: English (current NEW ARRIVAL) */}
      <span aria-hidden={phase !== 0} className={textLayerCls(phase === 0)}>
        <NewArrivalEmblem />
      </span>

      {/* Phase 1: Larger Brand Logo popping slightly above the bottom bar */}
      <span aria-hidden={phase !== 1} className={logoLayerCls(phase === 1)}>
        <span className="flex h-14 w-14 shrink-0 items-center justify-center overflow-hidden rounded-full border-2 border-gold/85 bg-white p-1 shadow-[0_8px_22px_rgba(31,27,24,0.22)] ring-2 ring-card">
          {settings?.logo ? (
            <SmartImage
              paths={[settings.logo]}
              size="card"
              src={defaultStoreLogo}
              fallback={defaultStoreLogo}
              alt={BRAND_NAME}
              eager
              wrapperClassName="h-full w-full"
              className="h-full w-full object-contain"
            />
          ) : (
            <img
              src={defaultStoreLogo}
              alt={BRAND_NAME}
              className="h-full w-full object-contain"
            />
          )}
        </span>
      </span>

      {/* Phase 2: Arabic (عروض خاصة) */}
      <span aria-hidden={phase !== 2} className={textLayerCls(phase === 2)}>
        <ArabicOffersEmblem />
      </span>
    </span>
  );
}

function CartBagNavIcon({ active }: { active: boolean }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      aria-hidden="true"
      className="h-[22px] w-[22px]"
      stroke="currentColor"
      strokeWidth={active ? 1.9 : 1.55}
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M8.8 8.2V6.8a3.2 3.2 0 0 1 6.4 0v1.4" />
      <path d="M6.4 8.2h11.2a2 2 0 0 1 1.96 1.62l1.14 5.9a3.8 3.8 0 0 1-3.73 4.53H7.03a3.8 3.8 0 0 1-3.73-4.53l1.14-5.9A2 2 0 0 1 6.4 8.2Z" />
      <path d="M10.4 11.75h3.2" />
    </svg>
  );
}

function AccountNavIcon({ active }: { active: boolean }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      aria-hidden="true"
      className="h-[22px] w-[22px]"
      stroke="currentColor"
      strokeWidth={active ? 1.9 : 1.55}
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <circle cx="12" cy="7.5" r="3.45" />
      <path d="M5.2 18.05c0-2.55 3.04-4.25 6.8-4.25s6.8 1.7 6.8 4.25c0 1.2-.95 1.95-2.3 1.95H7.5c-1.35 0-2.3-.75-2.3-1.95Z" />
    </svg>
  );
}

/**
 * Floating frosted-glass pill bottom navigation bar for mobile screens (< md).
 * الرئيسية · جميع الأقسام · [متحرك: NEW ARRIVAL -> الشعار -> عروض خاصة] · سلة التسوق · حسابي
 */
export function AppNav() {
  const { count } = useCart();
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const searchStr = useRouterState({ select: (s) => s.location.searchStr });

  if (pathname.startsWith("/admin")) return null;

  const activeKey: MobileNavTabKey | null = getMobileNavActiveKey(pathname, searchStr);

  const tabClass = (isActive: boolean) =>
    `flex min-w-0 flex-1 flex-col items-center justify-center gap-0.5 rounded-full px-1 py-1.5 transition-all duration-200 active:scale-95 ${
      isActive
        ? "bg-muted/95 text-foreground shadow-2xs dark:bg-primary/20 dark:text-primary"
        : "text-foreground/85 hover:text-foreground"
    }`;

  return (
    <nav
      aria-label="التنقل السريع"
      className="pointer-events-none fixed inset-x-0 bottom-0 z-40 px-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] md:hidden"
    >
      <div className="pointer-events-auto mx-auto flex max-w-md items-center justify-between gap-0.5 rounded-full border border-border/60 bg-card/88 p-1.5 shadow-lift backdrop-blur-xl">
        {/* 1. الرئيسية */}
        <Link
          to="/"
          aria-label="الرئيسية"
          aria-current={activeKey === "home" ? "page" : undefined}
          className={tabClass(activeKey === "home")}
        >
          <HomeNavIcon active={activeKey === "home"} />
          <span
            className={`whitespace-nowrap text-[10px] leading-none ${
              activeKey === "home" ? "font-extrabold" : "font-semibold"
            }`}
          >
            الرئيسية
          </span>
        </Link>

        {/* 2. جميع الأقسام */}
        <Link
          to="/categories"
          aria-label="جميع الأقسام"
          aria-current={activeKey === "categories" ? "page" : undefined}
          className={tabClass(activeKey === "categories")}
        >
          <CategoriesNavIcon active={activeKey === "categories"} />
          <span
            className={`whitespace-nowrap text-[10px] leading-none ${
              activeKey === "categories" ? "font-extrabold" : "font-semibold"
            }`}
          >
            جميع الأقسام
          </span>
        </Link>

        {/* 3. Animated Special Offers Center Slot: English -> Logo -> Arabic */}
        <Link
          to="/products"
          search={{ new: "1", q: "", sort: "newest" } as never}
          aria-label="عروض خاصة ووصل حديثاً"
          aria-current={activeKey === "new" ? "page" : undefined}
          className={`flex min-w-0 flex-1 items-center justify-center rounded-full px-1 py-0.5 transition-all duration-200 active:scale-95 ${
            activeKey === "new"
              ? "bg-muted/95 text-foreground shadow-2xs dark:bg-primary/20"
              : "text-foreground"
          }`}
        >
          <AnimatedOffersCenterBadge active={activeKey === "new"} />
        </Link>

        {/* 4. سلة التسوق */}
        <Link
          to="/cart"
          aria-label="سلة التسوق"
          aria-current={activeKey === "cart" ? "page" : undefined}
          className={`relative ${tabClass(activeKey === "cart")}`}
        >
          <span className="relative flex items-center justify-center">
            <CartBagNavIcon active={activeKey === "cart"} />
            {count > 0 && (
              <span className="absolute -end-2.5 -top-1.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-rose px-1 text-[9.5px] font-extrabold tabular-nums text-white shadow-2xs">
                {count}
              </span>
            )}
          </span>
          <span
            className={`whitespace-nowrap text-[10px] leading-none ${
              activeKey === "cart" ? "font-extrabold" : "font-semibold"
            }`}
          >
            سلة التسوق
          </span>
        </Link>

        {/* 5. حسابي */}
        <Link
          to="/account"
          aria-label="حسابي"
          aria-current={activeKey === "account" ? "page" : undefined}
          className={tabClass(activeKey === "account")}
        >
          <AccountNavIcon active={activeKey === "account"} />
          <span
            className={`whitespace-nowrap text-[10px] leading-none ${
              activeKey === "account" ? "font-extrabold" : "font-semibold"
            }`}
          >
            حسابي
          </span>
        </Link>
      </div>
    </nav>
  );
}
