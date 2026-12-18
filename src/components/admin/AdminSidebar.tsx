import { useEffect, useState } from "react";
import { Link, useRouterState } from "@tanstack/react-router";
import {
  BarChart3,
  BellRing,
  Boxes,
  Sparkles,
  Building2,
  ChevronDown,
  CreditCard,
  Database,
  FileSpreadsheet,
  FileText,
  Gift,
  Globe,
  Image as ImageIcon,
  LayoutGrid,
  LogOut,
  Megaphone,
  Package,
  Palette,
  Receipt,
  ShoppingBag,
  ShoppingCart,
  SlidersHorizontal,
  Star,
  Target,
  Ticket,
  TrendingUp,
  Truck,
  UserCog,
  Users,
  Coins,
  X,
  Cloud,
  ArrowUpDown,
  Sliders,
} from "lucide-react";
import { SmartImage } from "@/components/SmartImage";
import { useOrderAlerts } from "@/lib/order-alerts";
import { useAdmin } from "@/hooks/useAdmin";
import { useAdminNavigation } from "@/lib/admin-navigation";
import { filterVisibleNavGroups, isGroupActive } from "@/lib/admin-nav-helpers";

export type NavItem = {
  to: string;
  label: string;
  icon: React.ComponentType<{ className?: string; strokeWidth?: number }>;
  exact?: boolean;
  badge?: number | string | undefined;
};

export type NavGroup = {
  title: string;
  items: NavItem[];
};

export function getAdminNavGroups(
  unreadOrdersCount: number,
  isRestrictedStaff = false,
): NavGroup[] {
  if (isRestrictedStaff) {
    return [
      {
        title: "الطلبات والمنتجات",
        items: [
          {
            to: "/admin/orders",
            label: "الطلبات",
            icon: ShoppingBag,
            badge: unreadOrdersCount > 0 ? unreadOrdersCount : undefined,
          },
          { to: "/admin/products", label: "المنتجات", icon: Package },
        ],
      },
      {
        title: "الإعدادات المتاحة",
        items: [
          { to: "/admin/delivery", label: "مناطق التوصيل", icon: Truck },
          { to: "/admin/payments", label: "طرق الدفع", icon: CreditCard },
          { to: "/admin/content", label: "الآراء والمحتوى", icon: FileText },
          { to: "/admin/reviews", label: "إدارة المراجعات", icon: Star },
          { to: "/admin/currencies", label: "العملات والصرف", icon: Coins },
        ],
      },
    ];
  }

  return [
    {
      title: "الرئيسية والمبيعات",
      items: [
        { to: "/admin", label: "الرئيسية", icon: BarChart3, exact: true },
        {
          to: "/admin/orders",
          label: "الطلبات",
          icon: ShoppingBag,
          badge: unreadOrdersCount > 0 ? unreadOrdersCount : undefined,
        },
        { to: "/admin/profits", label: "الأرباح والمحاسبة", icon: TrendingUp },
        { to: "/admin/invoices", label: "الفواتير وسندات القبض", icon: Receipt },
        { to: "/admin/abandoned-carts", label: "السلات المتروكة", icon: ShoppingCart },
        { to: "/admin/customers", label: "العملاء", icon: Users },
      ],
    },
    {
      title: "الكتالوج والمخزون",
      items: [
        { to: "/admin/products", label: "المنتجات", icon: Package },
        { to: "/admin/product-import", label: "مركز الاستيراد", icon: Database },
        { to: "/admin/product-sorting", label: "ترتيب وتثبيت المنتجات", icon: ArrowUpDown },
        { to: "/admin/categories", label: "التصنيفات", icon: LayoutGrid },
        { to: "/admin/inventory", label: "إدارة المخزون", icon: Boxes },
        { to: "/admin/bulk-editor", label: "التعديل الجماعي", icon: FileSpreadsheet },
        { to: "/admin/suppliers", label: "الموردون والتكاليف", icon: Building2 },
        { to: "/admin/ai-copy", label: "كاتب الوصف الذكي", icon: Sparkles },
      ],
    },
    {
      title: "التسويق والإعلانات",
      items: [
        { to: "/admin/meta", label: "Meta Pixel & CAPI", icon: Globe },
        { to: "/admin/ads", label: "الحملات الإعلانية", icon: Target },
        { to: "/admin/ad-products", label: "منتجات الإعلانات", icon: Package },
        { to: "/admin/coupons", label: "الكوبونات والخصومات", icon: Ticket },
        { to: "/admin/banners", label: "العروض والبانرات", icon: Megaphone },
        { to: "/admin/ad-spaces", label: "المساحات الإعلانية", icon: SlidersHorizontal },
        { to: "/admin/visual-placement", label: "المحرر المرئي", icon: Sliders },
        { to: "/admin/loyalty", label: "برنامج الولاء", icon: Gift },
        { to: "/admin/influencers", label: "إدارة المؤثرين", icon: Users },
        { to: "/admin/content", label: "الآراء والمحتوى", icon: FileText },
        { to: "/admin/reviews", label: "إدارة المراجعات", icon: Star },
        { to: "/admin/notifications", label: "إشعارات الويب", icon: BellRing },
      ],
    },
    {
      title: "الإعدادات والنظام",
      items: [
        { to: "/admin/site-settings", label: "إعدادات المتجر", icon: SlidersHorizontal },
        { to: "/admin/appearance", label: "المظهر والواجهة", icon: Palette },
        { to: "/admin/payments", label: "طرق الدفع", icon: CreditCard },
        { to: "/admin/delivery", label: "مناطق التوصيل", icon: Truck },
        { to: "/admin/currencies", label: "العملات والصرف", icon: Coins },
        { to: "/admin/data", label: "النسخ والاستيراد", icon: Database },
        { to: "/admin/google-drive", label: "مزامنة Google Drive", icon: Cloud },
        { to: "/admin/users", label: "المستخدمون والصلاحيات", icon: UserCog },
        { to: "/admin/audit", label: "سجل العمليات", icon: FileText },
        { to: "/admin/media-audit", label: "صحة الصور والتخزين", icon: ImageIcon },
      ],
    },
  ];
}

type AdminSidebarProps = {
  collapsed: boolean;
  onToggleCollapse: () => void;
  mobileOpen: boolean;
  onCloseMobile: () => void;
  logo?: string | undefined;
  storeName?: string | undefined;
  email?: string | undefined;
  onSignOut: () => void;
};

export function AdminSidebar({
  collapsed,
  mobileOpen,
  onCloseMobile,
  logo,
  storeName = "مفتاح الجمال",
  email,
  onSignOut,
}: AdminSidebarProps) {
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const { isRestrictedStaff } = useAdmin();
  const { count: unreadCount } = useOrderAlerts();
  const { config } = useAdminNavigation();
  const navGroups = filterVisibleNavGroups(
    getAdminNavGroups(unreadCount, isRestrictedStaff),
    config,
  );

  // Keep core operational sections and whichever section hosts the active route expanded
  const [openGroups, setOpenGroups] = useState<Record<string, boolean>>(() => ({
    "الرئيسية والمبيعات": true,
    "الكتالوج والمخزون": true,
    "الطلبات والمنتجات": true,
    "الإعدادات المتاحة": true,
  }));

  useEffect(() => {
    setOpenGroups((prev) => {
      let changed = false;
      const next = { ...prev };
      for (const group of navGroups) {
        if (isGroupActive(group, pathname) && !next[group.title]) {
          next[group.title] = true;
          changed = true;
        }
      }
      return changed ? next : prev;
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pathname]);

  const toggleGroup = (title: string) => {
    setOpenGroups((prev) => ({ ...prev, [title]: !prev[title] }));
  };

  const renderNavContent = (isMobileView = false) => {
    const isMini = collapsed && !isMobileView;

    return (
      <div className="flex h-full flex-col overflow-hidden bg-sidebar text-sidebar-foreground">
        {/* Top: Logo & Branding aligned to AdminHeader h-16 */}
        <div
          className={`flex h-16 shrink-0 items-center gap-3 border-b border-sidebar-border/80 px-4 transition-all ${
            isMini ? "justify-center px-2" : ""
          }`}
        >
          <div className="shrink-0 overflow-hidden rounded-xl border border-border/70 bg-white p-0.5">
            <SmartImage
              paths={logo ? [logo] : []}
              size="card"
              fallback="/favicon.png"
              alt={storeName}
              className="h-9 w-9 rounded-lg object-contain"
            />
          </div>

          {!isMini && (
            <div className="min-w-0 flex-1">
              <p className="truncate font-display text-sm font-bold text-foreground">{storeName}</p>
              <p dir="ltr" className="truncate text-[11px] text-muted-foreground">
                {email || "admin@store.com"}
              </p>
            </div>
          )}

          {isMobileView && (
            <button
              type="button"
              onClick={onCloseMobile}
              className="flex h-9 w-9 items-center justify-center rounded-xl text-muted-foreground transition-colors hover:bg-secondary/80 hover:text-foreground"
              aria-label="إغلاق القائمة"
            >
              <X strokeWidth={1.75} className="h-4.5 w-4.5" />
            </button>
          )}
        </div>

        {/* Navigation Groups */}
        <nav
          aria-label="قائمة لوحة التحكم"
          className="flex-1 min-h-0 space-y-3 overflow-y-auto px-2.5 py-3.5 no-scrollbar"
        >
          {navGroups.map((group, groupIdx) => {
            const expanded = isMini ? true : Boolean(openGroups[group.title]);
            const hasActive = isGroupActive(group, pathname);

            return (
              <div
                key={group.title}
                className={
                  isMini && groupIdx > 0 ? "border-t border-sidebar-border/60 pt-2.5" : ""
                }
              >
                {!isMini && (
                  <button
                    type="button"
                    onClick={() => toggleGroup(group.title)}
                    aria-expanded={expanded}
                    className={`flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-[11px] font-extrabold tracking-wide transition-colors ${
                      hasActive && !expanded
                        ? "text-primary"
                        : "text-muted-foreground hover:text-foreground"
                    }`}
                  >
                    <span>{group.title}</span>
                    <ChevronDown
                      strokeWidth={1.75}
                      className={`h-3.5 w-3.5 transition-transform duration-200 ${
                        expanded ? "rotate-180" : ""
                      }`}
                    />
                  </button>
                )}

                {expanded && (
                  <div className="mt-1 space-y-0.5">
                    {group.items.map((item) => {
                      const active = item.exact
                        ? pathname === item.to
                        : pathname.startsWith(item.to);
                      const Icon = item.icon;
                      const disabled = config[item.to]?.disabled ?? false;

                      return (
                        <Link
                          key={item.to}
                          to={item.to}
                          onClick={(event) => {
                            if (disabled) {
                              event.preventDefault();
                              return;
                            }
                            if (isMobileView) onCloseMobile();
                          }}
                          aria-disabled={disabled}
                          aria-current={active ? "page" : undefined}
                          title={isMini ? item.label : undefined}
                          className={`group relative flex items-center gap-2.5 rounded-xl px-3 py-2 text-xs transition-colors duration-150 ${
                            isMini ? "justify-center px-2 py-2.5" : ""
                          } ${
                            disabled
                              ? "pointer-events-none cursor-not-allowed opacity-40"
                              : active
                                ? "bg-primary/10 font-extrabold text-primary"
                                : "font-semibold text-muted-foreground hover:bg-secondary/75 hover:text-foreground"
                          }`}
                        >
                          <Icon
                            strokeWidth={active ? 2 : 1.75}
                            className={`h-[17px] w-[17px] shrink-0 transition-colors ${
                              active
                                ? "text-primary"
                                : "text-muted-foreground group-hover:text-foreground"
                            }`}
                          />

                          {!isMini && <span className="flex-1 truncate">{item.label}</span>}

                          {item.badge !== undefined && !isMini && (
                            <span
                              className={`rounded-full px-1.5 py-0.5 text-[10px] font-extrabold tabular-nums ${
                                active
                                  ? "bg-primary text-primary-foreground"
                                  : "bg-rose text-white"
                              }`}
                            >
                              {item.badge}
                            </span>
                          )}

                          {item.badge !== undefined && isMini && (
                            <span className="absolute top-1.5 end-1.5 h-2 w-2 rounded-full bg-rose ring-2 ring-sidebar" />
                          )}
                        </Link>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })}
        </nav>

        {/* Bottom: Single Clean Sign Out Action */}
        <div className="shrink-0 border-t border-sidebar-border/80 p-2.5">
          <button
            type="button"
            onClick={onSignOut}
            title="تسجيل الخروج"
            className={`flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-xs font-bold text-destructive transition-colors hover:bg-destructive/10 active:scale-95 ${
              isMini ? "justify-center px-2" : ""
            }`}
          >
            <LogOut strokeWidth={1.75} className="h-4 w-4 shrink-0" />
            {!isMini && <span>تسجيل الخروج</span>}
          </button>
        </div>
      </div>
    );
  };

  return (
    <>
      {/* Desktop Sidebar (Sticky, Collapsible) */}
      <aside
        className={`hidden shrink-0 transition-all duration-300 ease-in-out lg:block ${
          collapsed ? "w-[72px]" : "w-64"
        }`}
      >
        <div className="sticky top-0 h-screen border-e border-sidebar-border/80 bg-sidebar">
          {renderNavContent(false)}
        </div>
      </aside>

      {/* Mobile Drawer (Slide-in from inline-start for RTL) */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 animate-in fade-in duration-200 lg:hidden">
          <div
            className="fixed inset-0 bg-foreground/25 backdrop-blur-xs dark:bg-black/65"
            onClick={onCloseMobile}
          />
          <div className="fixed inset-y-0 start-0 w-72 max-w-[85vw] border-e border-border bg-sidebar shadow-lift animate-in slide-in-from-right duration-250">
            {renderNavContent(true)}
          </div>
        </div>
      )}
    </>
  );
}
