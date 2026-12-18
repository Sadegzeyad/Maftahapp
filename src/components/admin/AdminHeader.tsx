import { useState, useEffect, useMemo, useRef } from "react";
import { Link, useNavigate, useRouterState } from "@tanstack/react-router";
import {
  ArrowRight,
  Bell,
  Check,
  ChevronDown,
  ExternalLink,
  KeyRound,
  LogOut,
  Moon,
  PanelLeftClose,
  PanelLeftOpen,
  Search,
  ShoppingBag,
  SlidersHorizontal,
  Sun,
  X,
} from "lucide-react";
import { useOrderAlerts } from "@/lib/order-alerts";
import { useAdminCurrency } from "@/lib/admin";
import { formatMoney } from "@/lib/store";
import { supabase } from "@/integrations/supabase/client";
import { useQueryClient } from "@tanstack/react-query";
import { useColorMode } from "@/lib/color-mode";
import { useAdminNavigation } from "@/lib/admin-navigation";
import { useAdmin } from "@/hooks/useAdmin";
import { getAdminNavGroups } from "@/components/admin/AdminSidebar";
import {
  buildAdminSearchLinks,
  filterAdminSearchLinks,
  getAdminRouteMeta,
} from "@/lib/admin-nav-helpers";

type AdminHeaderProps = {
  email?: string;
  storeName?: string;
  sidebarCollapsed: boolean;
  onToggleSidebarCollapse: () => void;
  onOpenMobileSidebar: () => void;
};

export function AdminHeader({
  email,
  sidebarCollapsed,
  onToggleSidebarCollapse,
  onOpenMobileSidebar,
}: AdminHeaderProps) {
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { label } = useAdminCurrency();
  const { config } = useAdminNavigation();
  const { isRestrictedStaff } = useAdmin();

  const { isDark, toggle: toggleDarkMode } = useColorMode();

  const [userMenuOpen, setUserMenuOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [searchModalOpen, setSearchModalOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");

  const userMenuRef = useRef<HTMLDivElement>(null);
  const notifRef = useRef<HTMLDivElement>(null);

  const { unread, count: unreadCount, markRead, markAllRead } = useOrderAlerts();

  useEffect(() => {
    function handleClickOutside(e: MouseEvent) {
      if (userMenuRef.current && !userMenuRef.current.contains(e.target as Node)) {
        setUserMenuOpen(false);
      }
      if (notifRef.current && !notifRef.current.contains(e.target as Node)) {
        setNotifOpen(false);
      }
    }
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setSearchModalOpen(true);
      } else if (e.key === "Escape") {
        setSearchModalOpen(false);
        setUserMenuOpen(false);
        setNotifOpen(false);
      }
    }
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, []);

  const signOut = async () => {
    await queryClient.cancelQueries();
    queryClient.clear();
    await supabase.auth.signOut();
    void navigate({ to: "/admin/login", replace: true });
  };

  const currentInfo = getAdminRouteMeta(pathname);

  const searchableLinks = useMemo(
    () => buildAdminSearchLinks(getAdminNavGroups(0, isRestrictedStaff), config),
    [isRestrictedStaff, config],
  );

  const filteredLinks = useMemo(
    () => filterAdminSearchLinks(searchableLinks, searchQuery),
    [searchableLinks, searchQuery],
  );

  const iconBtnCls =
    "relative flex h-9 w-9 items-center justify-center rounded-xl text-foreground/80 transition-colors hover:bg-secondary/80 hover:text-primary active:scale-95";

  return (
    <>
      <header className="sticky top-0 z-30 flex h-16 w-full items-center justify-between gap-3 border-b border-border/80 bg-card/90 px-4 backdrop-blur-md transition-colors sm:px-6">
        {/* Start Section: Sidebar Toggle + Clean Single Breadcrumb / Title */}
        <div className="flex min-w-0 items-center gap-2.5">
          <button
            type="button"
            onClick={onOpenMobileSidebar}
            aria-label="فتح القائمة"
            className={`${iconBtnCls} lg:hidden`}
          >
            <PanelLeftOpen strokeWidth={1.75} className="h-[18px] w-[18px]" />
          </button>

          <button
            type="button"
            onClick={onToggleSidebarCollapse}
            aria-label={sidebarCollapsed ? "توسيع القائمة" : "تصغير القائمة"}
            title={sidebarCollapsed ? "توسيع القائمة" : "تصغير القائمة"}
            className={`${iconBtnCls} hidden lg:flex`}
          >
            {sidebarCollapsed ? (
              <PanelLeftOpen strokeWidth={1.75} className="h-4 w-4" />
            ) : (
              <PanelLeftClose strokeWidth={1.75} className="h-4 w-4" />
            )}
          </button>

          <div className="min-w-0">
            <p className="text-[11px] font-semibold leading-none text-muted-foreground">
              {currentInfo.section}
            </p>
            <h1 className="mt-0.5 truncate font-display text-sm font-bold text-foreground sm:text-base">
              {currentInfo.title}
            </h1>
          </div>
        </div>

        {/* Center: Quick Search Trigger */}
        <div className="hidden max-w-xs flex-1 md:flex lg:max-w-sm">
          <button
            type="button"
            onClick={() => setSearchModalOpen(true)}
            className="flex w-full items-center justify-between rounded-xl border border-border/80 bg-background/80 px-3 py-1.5 text-xs text-muted-foreground transition-colors hover:border-primary/45 hover:bg-card"
          >
            <span className="flex items-center gap-2">
              <Search strokeWidth={1.75} className="h-3.5 w-3.5 text-primary" />
              <span>بحث سريع…</span>
            </span>
            <kbd className="rounded-md border border-border bg-card px-1.5 py-0.5 font-mono text-[10px] text-muted-foreground">
              Ctrl+K
            </kbd>
          </button>
        </div>

        {/* End Section: Store Preview, Theme, Order Alerts, Account Menu */}
        <div className="flex shrink-0 items-center gap-1 sm:gap-1.5">
          <button
            type="button"
            onClick={() => setSearchModalOpen(true)}
            aria-label="بحث"
            className={`${iconBtnCls} md:hidden`}
          >
            <Search strokeWidth={1.75} className="h-4 w-4" />
          </button>

          <a
            href="/"
            target="_blank"
            rel="noopener noreferrer"
            title="معاينة المتجر"
            className="hidden h-9 items-center gap-1.5 whitespace-nowrap rounded-xl border border-border/80 bg-background/70 px-3 text-xs font-bold text-foreground transition-colors hover:border-primary/45 hover:text-primary sm:flex"
          >
            <ExternalLink strokeWidth={1.75} className="h-3.5 w-3.5 text-primary" />
            <span>المتجر</span>
          </a>

          <button
            type="button"
            onClick={toggleDarkMode}
            aria-label={isDark ? "تفعيل الوضع الفاتح" : "تفعيل الوضع الداكن"}
            title={isDark ? "تفعيل الوضع الفاتح" : "تفعيل الوضع الداكن"}
            className={iconBtnCls}
          >
            {isDark ? (
              <Sun strokeWidth={1.75} className="h-4 w-4 text-amber-400" />
            ) : (
              <Moon strokeWidth={1.75} className="h-4 w-4" />
            )}
          </button>

          {/* Notifications Bell Dropdown */}
          <div className="relative" ref={notifRef}>
            <button
              type="button"
              onClick={() => setNotifOpen((v) => !v)}
              aria-label="الإشعارات والتنبيهات"
              aria-expanded={notifOpen}
              className={iconBtnCls}
            >
              <Bell strokeWidth={1.75} className="h-4 w-4" />
              {unreadCount > 0 && (
                <span className="absolute top-0.5 end-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-rose px-1 text-[10px] font-extrabold tabular-nums text-white">
                  {unreadCount > 99 ? "+99" : unreadCount}
                </span>
              )}
            </button>

            {notifOpen && (
              <div className="absolute end-0 top-11 z-50 w-80 sm:w-96 overflow-hidden rounded-2xl border border-border bg-card shadow-lift animate-in fade-in zoom-in-95 duration-150">
                <div className="flex items-center justify-between border-b border-border/80 bg-muted/40 px-4 py-3">
                  <div className="flex items-center gap-2">
                    <span className="font-display text-xs font-bold text-foreground">
                      إشعارات الطلبات
                    </span>
                    {unreadCount > 0 && (
                      <span className="text-[11px] font-bold tabular-nums text-primary">
                        ({unreadCount})
                      </span>
                    )}
                  </div>
                  {unreadCount > 0 && (
                    <button
                      type="button"
                      onClick={() => markAllRead()}
                      className="text-[11px] font-bold text-primary hover:underline"
                    >
                      تحديد الكل كمقروء
                    </button>
                  )}
                </div>

                <div className="max-h-80 divide-y divide-border/60 overflow-y-auto">
                  {unread.length === 0 ? (
                    <div className="p-8 text-center">
                      <Check strokeWidth={1.75} className="mx-auto mb-2 h-8 w-8 text-emerald-500/80" />
                      <p className="text-xs font-bold text-foreground">لا توجد طلبات جديدة معلقة</p>
                      <p className="mt-0.5 text-[11px] text-muted-foreground">
                        كافة الطلبات الواردة تمت مراجعتها
                      </p>
                    </div>
                  ) : (
                    unread.slice(0, 8).map((o) => (
                      <button
                        key={o.id}
                        type="button"
                        onClick={() => {
                          markRead(o.id);
                          setNotifOpen(false);
                          void navigate({ to: "/admin/orders", search: { order: o.id } });
                        }}
                        className="flex w-full items-start justify-between gap-3 p-3.5 text-right transition-colors hover:bg-secondary/60"
                      >
                        <div className="flex min-w-0 items-start gap-2.5">
                          <div className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-primary/20 bg-primary/10 text-primary">
                            <ShoppingBag strokeWidth={1.75} className="h-3.5 w-3.5" />
                          </div>
                          <div className="min-w-0">
                            <p className="truncate text-xs font-extrabold tabular-nums text-foreground">
                              #{o.order_number} — {o.customer_name}
                            </p>
                            <p className="mt-0.5 truncate text-[11px] text-muted-foreground">
                              {o.city ? `${o.city} · ` : ""}
                              {formatMoney(Number(o.total), label)}
                            </p>
                          </div>
                        </div>
                        <span className="shrink-0 text-[10px] tabular-nums text-muted-foreground">
                          {new Date(o.created_at).toLocaleTimeString("ar-EG", {
                            hour: "2-digit",
                            minute: "2-digit",
                          })}
                        </span>
                      </button>
                    ))
                  )}
                </div>

                <div className="border-t border-border/80 bg-muted/30 p-2.5 text-center">
                  <Link
                    to="/admin/orders"
                    onClick={() => setNotifOpen(false)}
                    className="inline-flex items-center gap-1.5 text-xs font-extrabold text-primary hover:underline"
                  >
                    <span>عرض كافة الطلبات</span>
                    <ArrowRight strokeWidth={1.75} className="h-3 w-3 rotate-180" />
                  </Link>
                </div>
              </div>
            )}
          </div>

          {/* User Profile Dropdown */}
          <div className="relative" ref={userMenuRef}>
            <button
              type="button"
              onClick={() => setUserMenuOpen((v) => !v)}
              aria-label="قائمة المستخدم"
              aria-expanded={userMenuOpen}
              className="flex h-9 items-center gap-2 rounded-xl border border-border/80 bg-background/70 p-1 ps-2 transition-colors hover:border-primary/45 hover:bg-card active:scale-95"
            >
              <div className="flex h-7 w-7 items-center justify-center rounded-lg gradient-gold text-xs font-bold text-primary-foreground">
                {email ? email[0]!.toUpperCase() : "A"}
              </div>
              <span
                dir="ltr"
                className="hidden max-w-[110px] truncate text-xs font-bold text-foreground sm:block"
              >
                {email ? email.split("@")[0] : "Admin"}
              </span>
              <ChevronDown strokeWidth={1.75} className="h-3.5 w-3.5 text-muted-foreground" />
            </button>

            {userMenuOpen && (
              <div className="absolute end-0 top-11 z-50 w-56 overflow-hidden rounded-2xl border border-border bg-card p-1.5 shadow-lift animate-in fade-in zoom-in-95 duration-150">
                <div className="border-b border-border/60 px-3 py-2.5">
                  <p className="text-xs font-extrabold text-foreground">حساب المشرف</p>
                  <p dir="ltr" className="truncate text-[11px] text-muted-foreground">
                    {email}
                  </p>
                </div>

                <div className="py-1">
                  {!config["/admin/site-settings"]?.hidden && (
                    <Link
                      to={
                        config["/admin/site-settings"]?.disabled ? "/admin" : "/admin/site-settings"
                      }
                      onClick={() => setUserMenuOpen(false)}
                      className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-xs font-bold text-foreground transition-colors hover:bg-secondary"
                    >
                      <SlidersHorizontal strokeWidth={1.75} className="h-4 w-4 text-primary" />
                      <span>إعدادات المتجر</span>
                    </Link>
                  )}

                  {!config["/admin/change-password"]?.hidden && (
                    <Link
                      to={
                        config["/admin/change-password"]?.disabled
                          ? "/admin"
                          : "/admin/change-password"
                      }
                      onClick={() => setUserMenuOpen(false)}
                      className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-xs font-bold text-foreground transition-colors hover:bg-secondary"
                    >
                      <KeyRound strokeWidth={1.75} className="h-4 w-4 text-primary" />
                      <span>تغيير كلمة المرور</span>
                    </Link>
                  )}

                  <a
                    href="/"
                    target="_blank"
                    rel="noopener noreferrer"
                    onClick={() => setUserMenuOpen(false)}
                    className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-xs font-bold text-foreground transition-colors hover:bg-secondary sm:hidden"
                  >
                    <ExternalLink strokeWidth={1.75} className="h-4 w-4 text-primary" />
                    <span>زيارة المتجر</span>
                  </a>
                </div>

                <div className="border-t border-border/60 pt-1">
                  <button
                    type="button"
                    onClick={signOut}
                    className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-xs font-bold text-destructive transition-colors hover:bg-destructive/10"
                  >
                    <LogOut strokeWidth={1.75} className="h-4 w-4" />
                    <span>تسجيل الخروج</span>
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      </header>

      {/* Global Quick Search Modal */}
      {searchModalOpen && (
        <div className="fixed inset-0 z-50 flex items-start justify-center p-4 pt-16 sm:pt-24 animate-in fade-in duration-150">
          <div
            className="fixed inset-0 bg-foreground/25 backdrop-blur-xs dark:bg-black/65"
            onClick={() => setSearchModalOpen(false)}
          />
          <div className="relative w-full max-w-lg overflow-hidden rounded-2xl border border-border bg-card shadow-lift animate-in zoom-in-95 duration-150">
            <div className="flex items-center gap-3 border-b border-border px-4 py-3">
              <Search strokeWidth={1.75} className="h-4.5 w-4.5 text-primary" />
              <input
                type="text"
                autoFocus
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="انتقل سريعاً إلى أي صفحة في لوحة التحكم…"
                className="flex-1 bg-transparent text-sm font-bold text-foreground outline-none placeholder:text-muted-foreground"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery("")}
                  aria-label="مسح البحث"
                  className="rounded-lg p-1 text-muted-foreground hover:bg-secondary"
                >
                  <X strokeWidth={1.75} className="h-4 w-4" />
                </button>
              )}
              <button
                type="button"
                onClick={() => setSearchModalOpen(false)}
                className="rounded-lg border border-border bg-muted px-2 py-1 text-[11px] font-bold text-muted-foreground hover:text-foreground"
              >
                ESC
              </button>
            </div>

            <div className="max-h-80 overflow-y-auto p-2">
              {filteredLinks.length === 0 ? (
                <div className="py-8 text-center text-xs text-muted-foreground">
                  لا توجد نتائج مطابقة لـ &quot;{searchQuery}&quot;
                </div>
              ) : (
                <div className="space-y-0.5">
                  {filteredLinks.map((item) => (
                    <Link
                      key={item.path}
                      to={item.path}
                      onClick={() => setSearchModalOpen(false)}
                      className="flex items-center justify-between rounded-xl px-3.5 py-2.5 text-xs font-bold text-foreground transition-colors hover:bg-secondary active:scale-[0.99]"
                    >
                      <span>{item.title}</span>
                      <span className="text-[11px] font-medium text-muted-foreground">
                        {item.group}
                      </span>
                    </Link>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </>
  );
}
