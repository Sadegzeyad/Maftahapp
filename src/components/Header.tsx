import { useEffect, useRef, useState } from "react";
import { Link, useNavigate, useRouterState } from "@tanstack/react-router";
import {
  Award,
  Check,
  ChevronDown,
  Heart,
  Home,
  Info,
  LayoutGrid,
  LogOut,
  MapPin,
  Megaphone,
  Menu,
  MessageCircle,
  Moon,
  Package,
  Scale,
  Search,
  ShieldCheck,
  ShoppingBag,
  Store,
  Sun,
  Truck,
  UserRound,
  X,
} from "lucide-react";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { useCart } from "@/lib/cart";
import { BrandMark } from "@/components/BrandMark";
import { CurrencySwitcher } from "@/components/CurrencySwitcher";
import { useFavorites } from "@/lib/favorites";
import { useAdmin } from "@/hooks/useAdmin";
import { WELCOME_KEY, useCustomerProfile, useSessionUser } from "@/lib/account";
import { OrderBell } from "@/components/admin/OrderBell";
import { NotificationBell } from "@/components/NotificationBell";
import { checkCartReminder } from "@/lib/notifications";
import { useSettings } from "@/lib/store";
import { useColorMode } from "@/lib/color-mode";
import { HeaderSearchBox } from "@/components/HeaderSearchBox";
import { useBanners } from "@/lib/banners";
import { YEMEN_GOVERNORATES } from "@/lib/yemen";
import {
  DEFAULT_DELIVERY_CITY,
  DELIVERY_CITY_STORAGE_KEY,
  resolveAnnouncementText,
} from "@/lib/mobile-home-helpers";

const accountLinks = [
  { to: "/account", label: "ملفي الشخصي", icon: UserRound },
  { to: "/loyalty", label: "نقاطي", icon: Award },
  { to: "/favorites", label: "المفضلة", icon: Heart },
] as const;

const navLinks = [
  { to: "/", label: "الرئيسية", icon: Home },
  { to: "/products", label: "المنتجات", icon: Package },
  { to: "/categories", label: "الأقسام", icon: LayoutGrid },
  { to: "/orders", label: "طلباتي", icon: Truck },
  { to: "/about", label: "من نحن", icon: Info },
  { to: "/contact", label: "تواصل معنا", icon: MessageCircle },
] as const;

const sideOnlyLinks = [
  { to: "/favorites", label: "المفضلة", icon: Heart },
  { to: "/influencer", label: "برنامج المؤثرين", icon: Megaphone },
  { to: "/compare", label: "مقارنة المنتجات", icon: Scale },
  { to: "/policy", label: "سياسة الإلغاء والإرجاع", icon: ShieldCheck },
] as const;

export function Header() {
  const [open, setOpen] = useState(false);
  const [mobileQuery, setMobileQuery] = useState("");
  const mobileInputRef = useRef<HTMLInputElement>(null);
  const [cityPickerOpen, setCityPickerOpen] = useState(false);
  const [deliveryCity, setDeliveryCity] = useState(DEFAULT_DELIVERY_CITY);
  const [scrolled, setScrolled] = useState(false);
  const navigate = useNavigate();
  const { count } = useCart();
  const { ids: favIds } = useFavorites();
  const { userId } = useSessionUser();
  const { data: profile } = useCustomerProfile(userId);
  const { isAdmin } = useAdmin();
  const qc = useQueryClient();
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const inAdmin = pathname.startsWith("/admin");
  const isHome = pathname === "/";
  const isCategories = pathname === "/categories";
  const isProducts = pathname === "/products";
  const { data: storeSettings } = useSettings();
  const { data: tickerBanners } = useBanners("ticker");

  const announcementText = resolveAnnouncementText(tickerBanners, storeSettings?.store_name);

  const shopLinks = [
    { href: storeSettings?.meta_shop_url, label: "متجرنا على فيسبوك", icon: ShoppingBag },
    { href: storeSettings?.instagram_shop_url, label: "متجرنا على إنستغرام", icon: Store },
  ].filter((l) => Boolean(l.href));

  const { isDark, toggle: toggleDarkMode } = useColorMode();

  useEffect(() => {
    try {
      const saved = localStorage.getItem(DELIVERY_CITY_STORAGE_KEY)?.trim();
      if (saved) setDeliveryCity(saved);
    } catch {
      /* ignore */
    }
  }, []);

  const selectDeliveryCity = (city: string) => {
    setDeliveryCity(city);
    setCityPickerOpen(false);
    try {
      localStorage.setItem(DELIVERY_CITY_STORAGE_KEY, city);
    } catch {
      /* ignore */
    }
    toast.success(`تم تحديد التوصيل إلى ${city}`);
  };

  useEffect(() => {
    if (!userId) return;
    try {
      if (sessionStorage.getItem(WELCOME_KEY) === userId) return;
      sessionStorage.setItem(WELCOME_KEY, userId);
    } catch {
      return;
    }
    const name = profile?.full_name?.trim();
    toast.success(`أهلًا عزيزي ${name || "بك في متجرنا"}`);
  }, [userId, profile?.full_name]);

  useEffect(() => {
    if (count > 0) {
      checkCartReminder(count, storeSettings?.store_name);
    }
  }, [count, storeSettings?.store_name]);

  useEffect(() => {
    setOpen(false);
    setCityPickerOpen(false);
  }, [pathname]);

  useEffect(() => {
    if (!open && !cityPickerOpen) return undefined;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setOpen(false);
        setCityPickerOpen(false);
      }
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open, cityPickerOpen]);

  const handleMobileSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const term = mobileQuery.trim();
    mobileInputRef.current?.blur();
    void navigate({
      to: "/products",
      search: (term
        ? { q: term, category: "", sort: "newest" }
        : { category: "", q: "", sort: "newest" }) as never,
    });
  };

  useEffect(() => {
    const onScroll = () => {
      const next = window.scrollY > 28;
      setScrolled((prev) => (prev === next ? prev : next));
    };
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  const signOut = async () => {
    await qc.cancelQueries();
    qc.clear();
    await supabase.auth.signOut();
    setOpen(false);
    toast.success("تم تسجيل الخروج");
  };

  const iconControlCls =
    "relative flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-foreground/80 transition-colors duration-150 hover:bg-secondary/80 hover:text-primary active:scale-95";

  return (
    <>
      {/* ==================== MOBILE HEADER (NiceOne-Inspired < md) ==================== */}
      {!inAdmin ? (
        !isProducts && (
          <>
            {/* 1. Slim Top Dark Promo Announcement Bar (non-sticky; hidden on /categories split-pane) */}
            {!isCategories && (
              <div className="flex h-8 w-full items-center justify-center bg-neutral-950 px-3 text-center text-[11px] font-bold text-white dark:bg-neutral-900 md:hidden">
                <span className="truncate">{announcementText}</span>
              </div>
            )}

            {/* 2. Homepage Overlaid Delivery Location + Currency Row (transparent over hero top) */}
            {isHome && (
              <div className="relative z-30 flex h-9 items-center justify-between gap-2 px-3 md:hidden">
                <button
                  type="button"
                  onClick={() => setCityPickerOpen(true)}
                  aria-label={`تغيير مدينة التوصيل (${deliveryCity})`}
                  className="flex min-w-0 items-center gap-1 rounded-full bg-black/30 px-2.5 py-1 text-[11px] font-bold text-white backdrop-blur-xs transition-colors active:scale-95"
                >
                  <MapPin strokeWidth={2} className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span className="truncate max-w-[160px]">توصيل إلى {deliveryCity}</span>
                  <ChevronDown strokeWidth={2} className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                </button>

                <div className="rounded-full bg-white/90 px-0.5 shadow-2xs backdrop-blur-xs dark:bg-card/90">
                  <CurrencySwitcher />
                </div>
              </div>
            )}

            {/* 3. Signature Floating / Sticky Mobile Search Row (56px height) */}
            <header
              className={`sticky top-0 z-40 transition-[background-color,box-shadow,border-color] duration-200 md:hidden ${
                isCategories
                  ? "border-b border-border/50 bg-card"
                  : isHome && !scrolled
                    ? "border-b border-transparent bg-transparent"
                    : "border-b border-border/75 bg-background/95 shadow-soft backdrop-blur-md"
              }`}
            >
              <div className="flex h-14 items-center gap-2 px-3">
              {/* Direct Inline Search Input (Zero Popup Modal) */}
              <form
                role="search"
                onSubmit={handleMobileSearchSubmit}
                className={`flex h-10 min-w-0 flex-1 items-center gap-1.5 rounded-full px-3 transition-colors focus-within:border-gold focus-within:ring-2 focus-within:ring-gold/25 ${
                  isCategories
                    ? "border border-border/60 bg-muted/65 dark:bg-muted/45"
                    : "border border-border/60 bg-white/95 shadow-soft backdrop-blur-sm dark:bg-card/95"
                }`}
              >
                <button
                  type="submit"
                  aria-label="بحث في المنتجات"
                  className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-foreground/75 transition-colors hover:text-gold"
                >
                  <Search strokeWidth={2} className="h-[17px] w-[17px]" aria-hidden="true" />
                </button>
                <input
                  ref={mobileInputRef}
                  type="search"
                  value={mobileQuery}
                  onChange={(e) => setMobileQuery(e.target.value)}
                  placeholder="ما الذي تبحث عنه؟"
                  aria-label="ما الذي تبحث عنه؟"
                  className="h-full min-w-0 flex-1 bg-transparent text-xs font-semibold text-foreground outline-none placeholder:text-muted-foreground/80 [&::-webkit-search-cancel-button]:hidden"
                />
                {mobileQuery && (
                  <button
                    type="button"
                    onClick={() => {
                      setMobileQuery("");
                      mobileInputRef.current?.focus();
                    }}
                    aria-label="مسح البحث"
                    className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-muted-foreground hover:bg-secondary hover:text-foreground"
                  >
                    <X strokeWidth={2} className="h-3.5 w-3.5" />
                  </button>
                )}
              </form>

              {!isCategories && (
                <>
                  {/* Circular Grid / Menu Drawer Button */}
                  <button
                    type="button"
                    onClick={() => setOpen((v) => !v)}
                    aria-label={open ? "إغلاق القائمة" : "فتح قائمة المتجر والأقسام"}
                    aria-expanded={open}
                    className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-border/50 bg-white/95 text-foreground shadow-soft backdrop-blur-sm transition-transform active:scale-95 dark:bg-card/95"
                  >
                    {open ? (
                      <X strokeWidth={1.9} className="h-[19px] w-[19px]" />
                    ) : (
                      <LayoutGrid strokeWidth={1.8} className="h-[19px] w-[19px]" />
                    )}
                  </button>

                  {/* Circular Notification Bell */}
                  <NotificationBell variant="mobile-circle" />
                </>
              )}
              </div>
            </header>
          </>
        )
      ) : (
        <header className="sticky top-0 z-40 border-b border-border bg-background/95 backdrop-blur-md md:hidden">
          <div className="flex h-14 items-center justify-between px-3">
            <BrandMark size="md" />
            <OrderBell />
          </div>
        </header>
      )}

      {/* ==================== DESKTOP HEADER (Preserved >= md) ==================== */}
      <header
        className={`sticky top-0 z-40 hidden border-b bg-background/95 backdrop-blur-md transition-[box-shadow,border-color,background-color] duration-200 md:block ${
          scrolled ? "border-border shadow-soft" : "border-border/80"
        }`}
      >
        {/* Primary Top Row: Brand · Interactive Search (Desktop) · Utility Controls */}
        <div className="mx-auto flex h-[68px] max-w-7xl items-center justify-between gap-5 px-6">
          {/* Brand */}
          <div className="min-w-0 shrink-0">
            <BrandMark size="md" />
          </div>

          {/* Centered Interactive Live Search Box on Desktop */}
          {!inAdmin && (
            <div className="flex min-w-0 flex-1 justify-center">
              <HeaderSearchBox />
            </div>
          )}

          {/* Utility Cluster */}
          <div className="flex shrink-0 items-center gap-1.5">
            {inAdmin ? (
              <OrderBell />
            ) : (
              <>
                <CurrencySwitcher />

                <button
                  type="button"
                  onClick={toggleDarkMode}
                  aria-label={isDark ? "تفعيل الوضع الفاتح" : "تفعيل الوضع الداكن"}
                  title={isDark ? "تفعيل الوضع الفاتح" : "تفعيل الوضع الداكن"}
                  className={iconControlCls}
                >
                  {isDark ? (
                    <Sun strokeWidth={1.75} className="h-[18px] w-[18px] text-amber-400" />
                  ) : (
                    <Moon strokeWidth={1.75} className="h-[18px] w-[18px]" />
                  )}
                </button>

                <NotificationBell />

                <Link
                  to="/favorites"
                  className={iconControlCls}
                  aria-label="المفضلة"
                  title="المفضلة"
                >
                  <Heart
                    strokeWidth={1.75}
                    className={`h-[18px] w-[18px] transition-colors ${
                      favIds.length > 0 ? "fill-rose text-rose" : ""
                    }`}
                  />
                  {favIds.length > 0 && (
                    <span className="absolute end-0.5 top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-rose px-1 text-[10px] font-extrabold tabular-nums text-white">
                      {favIds.length}
                    </span>
                  )}
                </Link>

                {userId ? (
                  <Link
                    to="/account"
                    className="flex h-9 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-xl border border-primary/30 bg-primary/8 px-3 text-xs font-bold text-primary transition-colors hover:border-primary/60 hover:bg-primary/12"
                    aria-label="حسابي"
                  >
                    <UserRound strokeWidth={1.75} className="h-4 w-4 shrink-0" />
                    <span className="max-w-[92px] truncate">
                      {profile?.full_name?.trim() || "حسابي"}
                    </span>
                  </Link>
                ) : (
                  <Link
                    to="/auth"
                    className="flex h-9 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-xl border border-border/80 bg-card/80 px-3 text-xs font-bold text-foreground transition-colors hover:border-primary/45 hover:text-primary"
                    aria-label="تسجيل الدخول"
                  >
                    <UserRound strokeWidth={1.75} className="h-4 w-4 shrink-0" />
                    <span>دخول</span>
                  </Link>
                )}

                <Link
                  to="/cart"
                  className="relative flex h-9 shrink-0 items-center gap-1.5 rounded-xl border border-border/80 bg-card/80 px-2.5 text-foreground/85 transition-colors hover:border-primary/45 hover:text-primary active:scale-95"
                  aria-label="سلة المشتريات"
                  title="سلة المشتريات"
                >
                  <ShoppingBag strokeWidth={1.75} className="h-[18px] w-[18px]" />
                  {count > 0 && (
                    <span className="flex h-5 min-w-5 items-center justify-center rounded-full gradient-gold px-1.5 text-[10px] font-extrabold tabular-nums text-primary-foreground">
                      {count}
                    </span>
                  )}
                </Link>
              </>
            )}
          </div>
        </div>

        {/* Slim Desktop Primary Navigation Strip — Airy, Balanced, Zero Crowding */}
        {!inAdmin && (
          <nav
            className="border-t border-border/55 bg-background/70"
            aria-label="روابط المتجر الرئيسية"
          >
            <div className="mx-auto flex h-10 max-w-7xl items-center justify-center gap-7 px-6 lg:gap-10">
              {navLinks.map((l) => (
                <Link
                  key={l.to}
                  to={l.to}
                  activeOptions={{ exact: l.to === "/" }}
                  activeProps={{ className: "text-primary font-extrabold after:scale-x-100" }}
                  className="relative whitespace-nowrap py-2 text-xs font-bold text-foreground/80 transition-colors hover:text-primary after:absolute after:bottom-0 after:start-0 after:h-[2px] after:w-full after:scale-x-0 after:rounded-full after:bg-primary after:transition-transform after:duration-200 lg:text-[13px]"
                >
                  {l.label}
                </Link>
              ))}
            </div>
          </nav>
        )}
      </header>

      {/* ==================== MOBILE DELIVERY CITY BOTTOM SHEET ==================== */}
      {cityPickerOpen && (
        <div
          className="fixed inset-0 z-[75] flex items-end justify-center md:hidden animate-in fade-in duration-150"
          role="dialog"
          aria-modal="true"
          aria-label="اختيار مدينة التوصيل"
        >
          <div
            className="fixed inset-0 bg-black/45 backdrop-blur-xs"
            onClick={() => setCityPickerOpen(false)}
          />
          <div className="relative z-10 flex max-h-[72vh] w-full flex-col rounded-t-3xl border-t border-border bg-card text-card-foreground shadow-lift animate-in slide-in-from-bottom duration-200">
            <div className="mx-auto mt-2.5 h-1.5 w-10 rounded-full bg-border" aria-hidden="true" />
            <div className="flex items-center justify-between border-b border-border/70 px-4 py-3">
              <div className="flex items-center gap-2">
                <MapPin strokeWidth={1.9} className="h-4 w-4 text-primary" />
                <h2 className="font-sans text-sm font-extrabold text-foreground">
                  اختر محافظة التوصيل
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setCityPickerOpen(false)}
                aria-label="إغلاق نافذة المدن"
                className="flex h-8 w-8 items-center justify-center rounded-full text-muted-foreground hover:bg-secondary"
              >
                <X strokeWidth={1.8} className="h-4 w-4" />
              </button>
            </div>
            <div className="no-scrollbar grid grid-cols-2 gap-2 overflow-y-auto p-4 pb-8">
              {YEMEN_GOVERNORATES.map((gov) => {
                const selected = deliveryCity === gov;
                return (
                  <button
                    key={gov}
                    type="button"
                    onClick={() => selectDeliveryCity(gov)}
                    className={`flex min-h-[42px] items-center justify-between gap-2 rounded-xl border px-3 py-2 text-start text-xs font-bold transition-colors active:scale-95 ${
                      selected
                        ? "border-primary bg-primary/10 text-primary"
                        : "border-border/80 bg-background text-foreground hover:border-primary/40"
                    }`}
                  >
                    <span className="truncate">{gov}</span>
                    {selected && <Check strokeWidth={2.5} className="h-3.5 w-3.5 shrink-0" />}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* ==================== CLEAN RTL SLIDE-OVER MOBILE DRAWER ==================== */}
      {open && (
        <div
          className="fixed inset-0 z-[70] md:hidden animate-in fade-in duration-200"
          role="dialog"
          aria-modal="true"
          aria-label="القائمة الجانبية للمتجر"
        >
          <div
            className="fixed inset-0 bg-foreground/25 backdrop-blur-xs dark:bg-black/65"
            onClick={() => setOpen(false)}
          />
          <nav
            className="fixed inset-y-0 start-0 flex w-[84vw] max-w-xs flex-col border-e border-border bg-card text-card-foreground shadow-lift animate-in slide-in-from-right duration-250"
            aria-label="قائمة الجوال"
          >
            {/* Drawer Header */}
            <div className="flex h-14 items-center justify-between border-b border-border/80 px-4">
              <BrandMark size="sm" asLink={false} />
              <button
                type="button"
                onClick={() => setOpen(false)}
                aria-label="إغلاق القائمة"
                className="flex h-9 w-9 items-center justify-center rounded-xl text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground"
              >
                <X strokeWidth={1.75} className="h-4.5 w-4.5" />
              </button>
            </div>

            {/* Scrollable Body */}
            <div className="no-scrollbar flex-1 space-y-5 overflow-y-auto px-3.5 py-4">
              {/* Quick Preferences: Currency, Delivery City, Theme */}
              <div className="space-y-2 rounded-xl border border-border/80 bg-muted/40 p-2.5">
                <div className="flex items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setOpen(false);
                      setCityPickerOpen(true);
                    }}
                    className="flex min-w-0 flex-1 items-center gap-1.5 rounded-lg border border-border/80 bg-card px-2.5 py-2 text-xs font-bold text-foreground"
                  >
                    <MapPin strokeWidth={1.8} className="h-3.5 w-3.5 shrink-0 text-primary" />
                    <span className="truncate">{deliveryCity}</span>
                  </button>
                  <div className="rounded-lg border border-border/80 bg-card">
                    <CurrencySwitcher />
                  </div>
                </div>

                <button
                  type="button"
                  onClick={toggleDarkMode}
                  className="flex w-full items-center justify-center gap-2 whitespace-nowrap rounded-lg border border-border/80 bg-card px-3 py-2 text-xs font-bold text-foreground transition-colors hover:border-primary/50"
                >
                  {isDark ? (
                    <>
                      <Sun strokeWidth={1.75} className="h-4 w-4 text-amber-400" />
                      <span>تفعيل الوضع الفاتح</span>
                    </>
                  ) : (
                    <>
                      <Moon strokeWidth={1.75} className="h-4 w-4 text-primary" />
                      <span>تفعيل الوضع الداكن</span>
                    </>
                  )}
                </button>
              </div>

              {/* Primary Navigation */}
              <div className="space-y-0.5">
                <p className="px-2 pb-1 text-[11px] font-bold text-muted-foreground">تصفح المتجر</p>
                {navLinks.map((l) => {
                  const Icon = l.icon;
                  const active = l.to === "/" ? pathname === "/" : pathname.startsWith(l.to);
                  return (
                    <Link
                      key={l.to}
                      to={l.to}
                      onClick={() => setOpen(false)}
                      className={`flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-bold transition-colors ${
                        active
                          ? "bg-primary/10 text-primary"
                          : "text-foreground/85 hover:bg-secondary/75 hover:text-primary"
                      }`}
                    >
                      <Icon strokeWidth={1.75} className="h-4 w-4 shrink-0" />
                      <span className="flex-1">{l.label}</span>
                    </Link>
                  );
                })}
              </div>

              {/* Extra Store Services */}
              <div className="space-y-0.5 border-t border-border/70 pt-4">
                <p className="px-2 pb-1 text-[11px] font-bold text-muted-foreground">خدمات أخرى</p>
                {sideOnlyLinks.map((l) => {
                  const Icon = l.icon;
                  const active = pathname.startsWith(l.to);
                  return (
                    <Link
                      key={l.to}
                      to={l.to}
                      onClick={() => setOpen(false)}
                      className={`flex items-center gap-3 rounded-xl px-3 py-2 text-xs font-bold transition-colors ${
                        active
                          ? "bg-primary/10 text-primary"
                          : "text-foreground/80 hover:bg-secondary/75 hover:text-primary"
                      }`}
                    >
                      <Icon strokeWidth={1.75} className="h-4 w-4 shrink-0 text-primary/80" />
                      <span>{l.label}</span>
                    </Link>
                  );
                })}
                {shopLinks.map((l) => (
                  <a
                    key={l.label}
                    href={l.href as string}
                    target="_blank"
                    rel="noreferrer"
                    onClick={() => setOpen(false)}
                    className="flex items-center gap-3 rounded-xl px-3 py-2 text-xs font-bold text-foreground/80 transition-colors hover:bg-secondary/75 hover:text-primary"
                  >
                    <l.icon strokeWidth={1.75} className="h-4 w-4 shrink-0 text-primary/80" />
                    <span>{l.label}</span>
                  </a>
                ))}
              </div>
            </div>

            {/* Drawer Footer / Account */}
            <div className="border-t border-border/80 bg-muted/25 p-3.5">
              {userId ? (
                <div className="flex flex-col gap-2">
                  <div className="grid grid-cols-3 gap-1.5">
                    {accountLinks.map((l) => {
                      const Icon = l.icon;
                      return (
                        <Link
                          key={l.to}
                          to={l.to}
                          onClick={() => setOpen(false)}
                          className="flex flex-col items-center justify-center gap-1 rounded-xl border border-border/80 bg-card py-2 text-center text-[11px] font-bold text-foreground transition-colors hover:border-primary/45 hover:text-primary"
                        >
                          <Icon strokeWidth={1.75} className="h-4 w-4 text-primary" />
                          <span>{l.label}</span>
                        </Link>
                      );
                    })}
                  </div>
                  {isAdmin && (
                    <Link
                      to="/admin"
                      onClick={() => setOpen(false)}
                      className="flex items-center justify-center gap-2 rounded-xl border border-primary/35 bg-primary/10 py-2.5 text-xs font-bold text-primary transition-colors hover:bg-primary/15"
                    >
                      <ShieldCheck strokeWidth={1.75} className="h-4 w-4" /> لوحة التحكم
                    </Link>
                  )}
                  <button
                    type="button"
                    onClick={() => void signOut()}
                    className="flex items-center justify-center gap-2 rounded-xl border border-destructive/35 bg-destructive/8 py-2.5 text-xs font-bold text-destructive transition-colors hover:bg-destructive/15"
                  >
                    <LogOut strokeWidth={1.75} className="h-4 w-4" /> تسجيل الخروج
                  </button>
                </div>
              ) : (
                <Link
                  to="/auth"
                  onClick={() => setOpen(false)}
                  className="flex items-center justify-center gap-2 rounded-xl gradient-gold py-3 text-xs font-bold text-primary-foreground shadow-soft transition-opacity hover:opacity-95"
                >
                  <ShieldCheck strokeWidth={1.75} className="h-4 w-4" /> تسجيل الدخول أو إنشاء حساب
                </Link>
              )}
            </div>
          </nav>
        </div>
      )}
    </>
  );
}
