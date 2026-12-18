import { useState, useMemo } from "react";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import {
  AlertTriangle,
  ArrowUpRight,
  Calendar,
  CheckCircle2,
  Clock,
  CreditCard,
  Eye,
  Monitor,
  Package,
  PhoneOff,
  Plus,
  RefreshCw,
  ShoppingBag,
  Smartphone,
  Truck,
  Users,
  Wallet,
  XCircle,
} from "lucide-react";
import {
  statusColor,
  statusLabels,
  useAllProducts,
  useOrderItems,
  useOrders,
  useAdminCurrency,
  type Order,
} from "@/lib/admin";
import { formatMoney } from "@/lib/store";
import { SmartImage } from "@/components/SmartImage";
import { useAdminNavigation } from "@/lib/admin-navigation";
import { getDashboardStats } from "@/lib/admin/dashboard.functions";

export const Route = createFileRoute("/admin/")({
  head: () => ({
    meta: [
      { title: "لوحة الإدارة | مفتاح الجمال" },
      { name: "description", content: "متابعة مبيعات وطلبات مفتاح الجمال." },
      { property: "og:title", content: "لوحة الإدارة | مفتاح الجمال" },
      { property: "og:description", content: "متابعة مبيعات وطلبات مفتاح الجمال." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: AdminHome,
});

const DAY = 86400000;

type PeriodOption = "today" | "week" | "month" | "all" | "custom";

function AdminHome() {
  const navigate = useNavigate();
  const { data: orders = [], refetch: refetchOrders, isFetching } = useOrders();
  const { data: items = [] } = useOrderItems(orders.map((order) => order.id));
  const { data: products = [] } = useAllProducts();
  const { label } = useAdminCurrency();
  const { config } = useAdminNavigation();

  // إحصائيات الزوار (آخر 30 يوماً)
  const { data: pageViews = [] } = useQuery({
    queryKey: ["admin-page-views"],
    staleTime: 60000,
    queryFn: async () => {
      const since = new Date(Date.now() - 30 * DAY).toISOString();
      const client = supabase as unknown as {
        from: (table: string) => {
          select: (cols: string) => {
            gte: (col: string, val: string) => {
              order: (col: string, opts: { ascending: boolean }) => {
                limit: (n: number) => Promise<{
                  data:
                    | {
                        country: string | null;
                        device: string | null;
                        session_id: string | null;
                        created_at: string;
                      }[]
                    | null;
                }>;
              };
            };
          };
        };
      };
      const { data } = await client
        .from("page_views")
        .select("country,device,session_id,created_at")
        .gte("created_at", since)
        .order("created_at", { ascending: false })
        .limit(10000);
      return data ?? [];
    },
  });

  const visitorStats = useMemo(() => {
    const todayStr = new Date().toISOString().slice(0, 10);
    const weekAgo = Date.now() - 7 * DAY;
    const today = pageViews.filter((v) => v.created_at.slice(0, 10) === todayStr).length;
    const week = pageViews.filter((v) => new Date(v.created_at).getTime() >= weekAgo).length;
    const unique = new Set(pageViews.map((v) => v.session_id).filter(Boolean)).size;
    const countries = new Map<string, number>();
    const devices = new Map<string, number>();
    pageViews.forEach((v) => {
      if (v.country) countries.set(v.country, (countries.get(v.country) ?? 0) + 1);
      if (v.device) devices.set(v.device, (devices.get(v.device) ?? 0) + 1);
    });
    return {
      today,
      week,
      total: pageViews.length,
      unique,
      countries: [...countries.entries()].sort((a, b) => b[1] - a[1]).slice(0, 4),
      devices: [...devices.entries()].sort((a, b) => b[1] - a[1]),
    };
  }, [pageViews]);

  // Period filter state
  const [period, setPeriod] = useState<PeriodOption>("week");
  const [chartMetric, setChartMetric] = useState<"revenue" | "orders">("revenue");
  const [customStart, setCustomStart] = useState("");
  const [customEnd, setCustomEnd] = useState("");

  const periodDays = period === "today" ? 1 : period === "week" ? 7 : period === "month" ? 30 : 60;
  const { data: serverStats } = useQuery({
    queryKey: ["admin", "dashboard-stats", periodDays],
    queryFn: () => getDashboardStats({ data: { days: periodDays } }),
    staleTime: 60_000,
  });

  const { filteredOrders, periodLabel, daysCount } = useMemo(() => {
    const now = new Date();
    const todayStr = now.toISOString().slice(0, 10);

    if (period === "today") {
      const filtered = orders.filter((o) => o.created_at.slice(0, 10) === todayStr);
      return { filteredOrders: filtered, periodLabel: "اليوم", daysCount: 1 };
    }

    if (period === "week") {
      const since = Date.now() - 7 * DAY;
      const filtered = orders.filter((o) => new Date(o.created_at).getTime() >= since);
      return { filteredOrders: filtered, periodLabel: "آخر 7 أيام", daysCount: 7 };
    }

    if (period === "month") {
      const since = Date.now() - 30 * DAY;
      const filtered = orders.filter((o) => new Date(o.created_at).getTime() >= since);
      return { filteredOrders: filtered, periodLabel: "آخر 30 يوم", daysCount: 30 };
    }

    if (period === "custom" && customStart && customEnd) {
      const startMs = new Date(customStart).getTime();
      const endMs = new Date(customEnd).getTime() + DAY;
      const filtered = orders.filter((o) => {
        const t = new Date(o.created_at).getTime();
        return t >= startMs && t <= endMs;
      });
      const diffDays = Math.max(1, Math.round((endMs - startMs) / DAY));
      return {
        filteredOrders: filtered,
        periodLabel: `${customStart} — ${customEnd}`,
        daysCount: diffDays,
      };
    }

    return { filteredOrders: orders, periodLabel: "كافة الفترات", daysCount: 60 };
  }, [orders, period, customStart, customEnd]);

  const liveFiltered = filteredOrders.filter(
    (o) => o.status !== "cancelled" && o.status !== "returned",
  );
  const periodRevenue =
    serverStats && period !== "custom"
      ? serverStats.total_sales
      : liveFiltered.reduce((sum, o) => sum + Number(o.total || 0), 0);

  const periodOrdersCount =
    serverStats && period !== "custom" ? serverStats.orders_count : filteredOrders.length;

  const avgOrderValue =
    serverStats && period !== "custom" && serverStats.avg_order_value
      ? serverStats.avg_order_value
      : periodOrdersCount > 0
        ? periodRevenue / (liveFiltered.length || 1)
        : 0;

  const allPhones = new Set(orders.map((o) => o.phone).filter(Boolean));
  const totalCustomers = allPhones.size;

  const firstOrderByPhone = new Map<string, string>();
  [...orders]
    .sort((a, b) => a.created_at.localeCompare(b.created_at))
    .forEach((o) => {
      if (!firstOrderByPhone.has(o.phone)) firstOrderByPhone.set(o.phone, o.created_at);
    });
  const newCustomers30d = [...firstOrderByPhone.values()].filter(
    (d) => Date.now() - new Date(d).getTime() < 30 * DAY,
  ).length;

  const totalProducts = products.length;
  const inStockProducts = products.filter((p) => p.stock > 0).length;
  const lowStock = products.filter((p) => p.stock <= 5);

  const pendingPayments = orders.filter((o) => o.payment_status === "pending");
  const noContact = orders.filter((o) => o.status === "no_contact");
  const awaiting = orders.filter((o) => o.status === "new" || o.status === "reviewing");
  const late = orders.filter(
    (o) =>
      !["completed", "delivered", "cancelled", "returned"].includes(o.status) &&
      Date.now() - new Date(o.created_at).getTime() > 2 * DAY,
  );

  const chartData = useMemo(() => {
    const numDays = Math.min(daysCount, 30);
    const dayMap = new Map<string, { total: number; ordersCount: number }>();

    for (let i = numDays - 1; i >= 0; i--) {
      const d = new Date();
      d.setDate(d.getDate() - i);
      const key = d.toISOString().slice(0, 10);
      dayMap.set(key, { total: 0, ordersCount: 0 });
    }

    filteredOrders.forEach((o) => {
      const key = o.created_at.slice(0, 10);
      if (dayMap.has(key)) {
        const curr = dayMap.get(key)!;
        const isLive = o.status !== "cancelled" && o.status !== "returned";
        dayMap.set(key, {
          total: curr.total + (isLive ? Number(o.total || 0) : 0),
          ordersCount: curr.ordersCount + 1,
        });
      }
    });

    return [...dayMap.entries()].map(([dateStr, val]) => {
      const dateObj = new Date(dateStr);
      return {
        date: dateStr,
        day:
          numDays <= 7
            ? dateObj.toLocaleDateString("ar-EG", { weekday: "short" })
            : dateObj.toLocaleDateString("ar-EG", { day: "numeric", month: "numeric" }),
        total: Math.round(val.total),
        ordersCount: val.ordersCount,
      };
    });
  }, [filteredOrders, daysCount]);

  const topProducts = useMemo(() => {
    const soldCount = new Map<
      string,
      { qty: number; total: number; image?: string | undefined; id?: string | undefined }
    >();

    items.forEach((i) => {
      const prod = products.find((p) => p.name === i.product_name);
      const prev = soldCount.get(i.product_name) ?? {
        qty: 0,
        total: 0,
        image: prod?.images?.[0],
        id: prod?.id,
      };
      soldCount.set(i.product_name, {
        qty: prev.qty + i.quantity,
        total: prev.total + Number(i.price) * i.quantity,
        image: prev.image || prod?.images?.[0],
        id: prev.id || prod?.id,
      });
    });

    return [...soldCount.entries()].sort((a, b) => b[1].qty - a[1].qty).slice(0, 5);
  }, [items, products]);

  const todayArabic = useMemo(() => {
    return new Intl.DateTimeFormat("ar-EG", {
      weekday: "long",
      day: "numeric",
      month: "long",
      year: "numeric",
    }).format(new Date());
  }, []);

  const canAddProduct = !config["/admin/products"]?.hidden && !config["/admin/products"]?.disabled;

  return (
    <div className="space-y-6 pb-8">
      {/* 1. Clean Top Executive Toolbar */}
      <div className="flex flex-col gap-4 border-b border-border/70 pb-5 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <p className="text-xs font-medium text-muted-foreground">{todayArabic}</p>
          <h2 className="mt-1 font-display text-2xl font-bold tracking-tight text-foreground sm:text-3xl">
            ملخص الأداء والعمليات
          </h2>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center rounded-xl border border-border/80 bg-card p-1">
            {(
              [
                ["today", "اليوم"],
                ["week", "7 أيام"],
                ["month", "30 يوماً"],
                ["all", "الكل"],
                ["custom", "مخصص"],
              ] as const
            ).map(([key, text]) => (
              <button
                key={key}
                type="button"
                onClick={() => setPeriod(key)}
                className={`inline-flex items-center gap-1 rounded-lg px-3 py-1.5 text-xs font-bold transition-colors ${
                  period === key
                    ? "bg-primary/12 text-primary"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                {key === "custom" && <Calendar strokeWidth={1.75} className="h-3.5 w-3.5" />}
                <span>{text}</span>
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => void refetchOrders()}
            disabled={isFetching}
            title="تحديث البيانات"
            aria-label="تحديث البيانات"
            className="flex h-9 w-9 items-center justify-center rounded-xl border border-border/80 bg-card text-muted-foreground transition-colors hover:border-primary/50 hover:text-primary active:scale-95 disabled:opacity-50"
          >
            <RefreshCw
              strokeWidth={1.75}
              className={`h-4 w-4 ${isFetching ? "animate-spin text-primary" : ""}`}
            />
          </button>

          {canAddProduct && (
            <Link
              to="/admin/products"
              className="inline-flex h-9 items-center gap-1.5 whitespace-nowrap rounded-xl gradient-gold px-3.5 text-xs font-bold text-primary-foreground shadow-2xs transition-opacity hover:opacity-95 active:scale-95"
            >
              <Plus strokeWidth={2} className="h-4 w-4" />
              <span>منتج جديد</span>
            </Link>
          )}
        </div>
      </div>

      {period === "custom" && (
        <div className="flex flex-wrap items-center gap-3 rounded-2xl border border-border/80 bg-card px-4 py-3">
          <span className="text-xs font-bold text-foreground">الفترة المخصصة:</span>
          <label className="flex items-center gap-2 text-xs text-muted-foreground">
            <span>من</span>
            <input
              type="date"
              value={customStart}
              onChange={(e) => setCustomStart(e.target.value)}
              className="rounded-lg border border-border bg-background px-2.5 py-1 text-xs text-foreground outline-none focus:border-primary"
            />
          </label>
          <label className="flex items-center gap-2 text-xs text-muted-foreground">
            <span>إلى</span>
            <input
              type="date"
              value={customEnd}
              onChange={(e) => setCustomEnd(e.target.value)}
              className="rounded-lg border border-border bg-background px-2.5 py-1 text-xs text-foreground outline-none focus:border-primary"
            />
          </label>
        </div>
      )}

      {/* 2. Primary KPI Row (Single-Elevation, Tabular Figures) */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-2xl border border-border/80 bg-card p-5">
          <div className="flex items-center justify-between text-xs font-semibold text-muted-foreground">
            <span>إجمالي المبيعات</span>
            <Wallet strokeWidth={1.75} className="h-4 w-4 text-primary" />
          </div>
          <p className="mt-2.5 text-2xl font-extrabold tabular-nums tracking-tight text-foreground sm:text-[26px]">
            {formatMoney(periodRevenue, label)}
          </p>
          <p className="mt-2 border-t border-border/50 pt-2 text-[11px] text-muted-foreground">
            النطاق: <span className="font-bold text-foreground">{periodLabel}</span>
          </p>
        </div>

        <div className="rounded-2xl border border-border/80 bg-card p-5">
          <div className="flex items-center justify-between text-xs font-semibold text-muted-foreground">
            <span>إجمالي الطلبات</span>
            <ShoppingBag strokeWidth={1.75} className="h-4 w-4 text-blue-600 dark:text-blue-400" />
          </div>
          <p className="mt-2.5 text-2xl font-extrabold tabular-nums tracking-tight text-foreground sm:text-[26px]">
            {periodOrdersCount}{" "}
            <span className="text-xs font-semibold text-muted-foreground">طلب</span>
          </p>
          <p className="mt-2 border-t border-border/50 pt-2 text-[11px] text-muted-foreground">
            متوسط الطلب:{" "}
            <span className="font-bold tabular-nums text-foreground">
              {formatMoney(Math.round(avgOrderValue), label)}
            </span>
          </p>
        </div>

        <div className="rounded-2xl border border-border/80 bg-card p-5">
          <div className="flex items-center justify-between text-xs font-semibold text-muted-foreground">
            <span>المنتجات النشطة</span>
            <Package strokeWidth={1.75} className="h-4 w-4 text-primary" />
          </div>
          <p className="mt-2.5 text-2xl font-extrabold tabular-nums tracking-tight text-foreground sm:text-[26px]">
            {totalProducts}{" "}
            <span className="text-xs font-semibold text-muted-foreground">صنف</span>
          </p>
          <p className="mt-2 border-t border-border/50 pt-2 text-[11px] text-muted-foreground">
            متوفر في المخزون:{" "}
            <span className="font-bold tabular-nums text-emerald-600 dark:text-emerald-400">
              {inStockProducts} صنف
            </span>
          </p>
        </div>

        <div className="rounded-2xl border border-border/80 bg-card p-5">
          <div className="flex items-center justify-between text-xs font-semibold text-muted-foreground">
            <span>قاعدة العملاء</span>
            <Users strokeWidth={1.75} className="h-4 w-4 text-amber-600 dark:text-amber-400" />
          </div>
          <p className="mt-2.5 text-2xl font-extrabold tabular-nums tracking-tight text-foreground sm:text-[26px]">
            {totalCustomers}{" "}
            <span className="text-xs font-semibold text-muted-foreground">عميل</span>
          </p>
          <p className="mt-2 border-t border-border/50 pt-2 text-[11px] text-muted-foreground">
            جدد خلال 30 يوماً:{" "}
            <span className="font-bold tabular-nums text-primary">+{newCustomers30d}</span>
          </p>
        </div>
      </div>

      {/* 3. Order Status Pipeline Strip */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
        <StatusCard
          icon={Clock}
          label="طلبات جديدة"
          count={orders.filter((o) => o.status === "new").length}
          accent="text-blue-600 dark:text-blue-400"
          onClick={() => void navigate({ to: "/admin/orders", search: { status: "new" } })}
        />
        <StatusCard
          icon={Package}
          label="قيد التجهيز"
          count={orders.filter((o) => o.status === "processing").length}
          accent="text-purple-600 dark:text-purple-400"
          onClick={() => void navigate({ to: "/admin/orders", search: { status: "processing" } })}
        />
        <StatusCard
          icon={Truck}
          label="تم الشحن"
          count={orders.filter((o) => o.status === "shipped").length}
          accent="text-cyan-600 dark:text-cyan-400"
          onClick={() => void navigate({ to: "/admin/orders", search: { status: "shipped" } })}
        />
        <StatusCard
          icon={CheckCircle2}
          label="مكتملة"
          count={orders.filter((o) => o.status === "completed").length}
          accent="text-emerald-600 dark:text-emerald-400"
          onClick={() => void navigate({ to: "/admin/orders", search: { status: "completed" } })}
        />
        <StatusCard
          icon={XCircle}
          label="ملغية ومرتجعة"
          count={orders.filter((o) => o.status === "cancelled" || o.status === "returned").length}
          accent="text-rose-600 dark:text-rose-400"
          onClick={() => void navigate({ to: "/admin/orders", search: { status: "cancelled" } })}
        />
        <StatusCard
          icon={CreditCard}
          label="دفع قيد المراجعة"
          count={pendingPayments.length}
          accent="text-amber-600 dark:text-amber-400"
          onClick={() => void navigate({ to: "/admin/orders", search: { payment: "pending" } })}
        />
      </div>

      {/* 4. Low Stock Alert Banner (Only when relevant) */}
      {lowStock.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-amber-500/30 bg-amber-500/8 px-4 py-3.5">
          <div className="flex min-w-0 flex-1 items-start gap-2.5">
            <AlertTriangle strokeWidth={1.75} className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
            <div className="min-w-0">
              <p className="text-xs font-extrabold text-foreground">
                مخزون منخفض ({lowStock.length} أصناف)
              </p>
              <p className="mt-0.5 truncate text-[11px] text-muted-foreground">
                {lowStock
                  .slice(0, 5)
                  .map((p) => `${p.name} (${p.stock === 0 ? "نفد" : p.stock})`)
                  .join(" · ")}
              </p>
            </div>
          </div>
          {!config["/admin/inventory"]?.hidden && (
            <Link
              to={config["/admin/inventory"]?.disabled ? "/admin" : "/admin/inventory"}
              className="whitespace-nowrap rounded-xl border border-amber-500/35 bg-card px-3 py-1.5 text-xs font-bold text-foreground transition-colors hover:border-primary hover:text-primary"
            >
              إدارة المخزون
            </Link>
          )}
        </div>
      )}

      {/* 5. Sales Chart & Top Selling Products */}
      <div className="grid gap-5 lg:grid-cols-3">
        <div className="flex flex-col justify-between rounded-2xl border border-border/80 bg-card p-5 lg:col-span-2">
          <div>
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border/60 pb-3.5">
              <div>
                <h3 className="font-display text-sm font-bold text-foreground">
                  حركة المبيعات ({periodLabel})
                </h3>
                <p className="mt-0.5 text-[11px] text-muted-foreground">
                  متوسط يومي:{" "}
                  <span className="font-bold tabular-nums text-foreground">
                    {formatMoney(Math.round(periodRevenue / Math.max(1, chartData.length)), label)}
                  </span>{" "}
                  خلال {chartData.length} يوم
                </p>
              </div>

              <div className="flex items-center gap-1 rounded-xl border border-border/80 bg-background/60 p-1">
                <button
                  type="button"
                  onClick={() => setChartMetric("revenue")}
                  className={`rounded-lg px-2.5 py-1 text-xs font-bold transition-colors ${
                    chartMetric === "revenue"
                      ? "bg-card text-primary shadow-2xs"
                      : "text-muted-foreground hover:text-foreground"
                  }`}
                >
                  المبيعات ({label})
                </button>
                <button
                  type="button"
                  onClick={() => setChartMetric("orders")}
                  className={`rounded-lg px-2.5 py-1 text-xs font-bold transition-colors ${
                    chartMetric === "orders"
                      ? "bg-card text-primary shadow-2xs"
                      : "text-muted-foreground hover:text-foreground"
                  }`}
                >
                  الطلبات
                </button>
              </div>
            </div>

            <div className="mt-4 h-64 w-full" dir="ltr">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={chartData} margin={{ top: 10, right: 8, left: -16, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="currentColor" opacity={0.08} />
                  <XAxis
                    dataKey="day"
                    tick={{ fontSize: 11, fill: "currentColor", opacity: 0.65 }}
                  />
                  <YAxis
                    tick={{ fontSize: 11, fill: "currentColor", opacity: 0.65 }}
                    allowDecimals={false}
                  />
                  <Tooltip
                    formatter={(v: number) => [
                      chartMetric === "revenue" ? formatMoney(Number(v), label) : `${v} طلب`,
                      chartMetric === "revenue" ? "المبيعات" : "عدد الطلبات",
                    ]}
                    contentStyle={{
                      backgroundColor: "var(--card)",
                      borderColor: "var(--border)",
                      borderRadius: "0.75rem",
                      fontSize: "12px",
                      fontWeight: "bold",
                      color: "var(--foreground)",
                    }}
                  />
                  <Bar
                    dataKey={chartMetric === "revenue" ? "total" : "ordersCount"}
                    fill="var(--primary)"
                    radius={[6, 6, 0, 0]}
                  />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>
        </div>

        {/* Top Selling Products */}
        <div className="flex flex-col justify-between rounded-2xl border border-border/80 bg-card p-5">
          <div>
            <div className="flex items-center justify-between border-b border-border/60 pb-3.5">
              <h3 className="font-display text-sm font-bold text-foreground">الأكثر مبيعاً</h3>
              <Link
                to="/admin/products"
                className="inline-flex items-center gap-1 text-xs font-bold text-primary hover:underline"
              >
                <span>الكل</span>
                <ArrowUpRight className="h-3.5 w-3.5" />
              </Link>
            </div>

            <ul className="mt-2 divide-y divide-border/50">
              {topProducts.map(([name, data], idx) => (
                <li key={name} className="flex items-center justify-between gap-3 py-2.5">
                  <div className="flex min-w-0 items-center gap-2.5">
                    <span className="w-4 shrink-0 text-center text-xs font-bold tabular-nums text-muted-foreground">
                      {idx + 1}.
                    </span>
                    <SmartImage
                      paths={data.image ? [data.image] : []}
                      fallback="/favicon.png"
                      alt={name}
                      className="h-9 w-9 shrink-0 rounded-lg border border-border/70 object-cover"
                    />
                    <span className="truncate text-xs font-bold text-foreground">{name}</span>
                  </div>
                  <div className="shrink-0 text-end">
                    <span className="block text-xs font-extrabold tabular-nums text-foreground">
                      {data.qty} قطعة
                    </span>
                    <span className="block text-[11px] tabular-nums text-muted-foreground">
                      {formatMoney(data.total, label)}
                    </span>
                  </div>
                </li>
              ))}

              {topProducts.length === 0 && (
                <li className="py-12 text-center text-xs text-muted-foreground">
                  لا توجد مبيعات مسجلة حتى الآن
                </li>
              )}
            </ul>
          </div>
        </div>
      </div>

      {/* 6. Recent Orders Table & Compact Visitor Insights */}
      <div className="grid gap-5 lg:grid-cols-3">
        <div className="rounded-2xl border border-border/80 bg-card p-5 lg:col-span-2">
          <div className="flex items-center justify-between border-b border-border/60 pb-3.5">
            <h3 className="font-display text-sm font-bold text-foreground">أحدث الطلبات</h3>
            <Link
              to="/admin/orders"
              className="inline-flex items-center gap-1 text-xs font-bold text-primary hover:underline"
            >
              <span>كافة الطلبات ({orders.length})</span>
              <ArrowUpRight className="h-3.5 w-3.5" />
            </Link>
          </div>

          <div className="mt-3 overflow-x-auto">
            <table className="w-full text-right text-xs">
              <thead>
                <tr className="border-b border-border/60 text-muted-foreground">
                  <th className="px-2.5 py-2.5 font-semibold">الطلب</th>
                  <th className="px-2.5 py-2.5 font-semibold">العميل</th>
                  <th className="px-2.5 py-2.5 font-semibold">المدينة</th>
                  <th className="px-2.5 py-2.5 font-semibold">الحالة</th>
                  <th className="px-2.5 py-2.5 font-semibold">الإجمالي</th>
                  <th className="px-2.5 py-2.5 text-center font-semibold">عرض</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/50">
                {orders.slice(0, 6).map((o) => (
                  <tr key={o.id} className="transition-colors hover:bg-secondary/35">
                    <td className="px-2.5 py-3 font-extrabold tabular-nums text-foreground">
                      #{o.order_number}
                    </td>
                    <td className="px-2.5 py-3">
                      <span className="block font-bold text-foreground">{o.customer_name}</span>
                      <span dir="ltr" className="block text-[11px] tabular-nums text-muted-foreground">
                        {o.phone}
                      </span>
                    </td>
                    <td className="px-2.5 py-3 text-muted-foreground">{o.city || "—"}</td>
                    <td className="px-2.5 py-3">
                      <span
                        className={`inline-block rounded-full px-2.5 py-0.5 text-[10px] font-bold ${statusColor[o.status]}`}
                      >
                        {statusLabels[o.status]}
                      </span>
                    </td>
                    <td className="px-2.5 py-3 font-extrabold tabular-nums text-foreground">
                      {formatMoney(Number(o.total), o.currency_label || label)}
                    </td>
                    <td className="px-2.5 py-3 text-center">
                      <button
                        type="button"
                        onClick={() =>
                          void navigate({ to: "/admin/orders", search: { order: o.id } })
                        }
                        className="inline-flex items-center gap-1 rounded-lg border border-border/80 bg-background px-2.5 py-1 text-[11px] font-bold text-foreground transition-colors hover:border-primary hover:text-primary"
                      >
                        <Eye strokeWidth={1.75} className="h-3 w-3" />
                        <span>تفاصيل</span>
                      </button>
                    </td>
                  </tr>
                ))}

                {orders.length === 0 && (
                  <tr>
                    <td colSpan={6} className="py-10 text-center text-xs text-muted-foreground">
                      لا توجد طلبات مسجلة حتى الآن
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>

        {/* Compact Visitor Insights */}
        <div className="flex flex-col justify-between rounded-2xl border border-border/80 bg-card p-5">
          <div>
            <div className="flex items-center justify-between border-b border-border/60 pb-3.5">
              <h3 className="font-display text-sm font-bold text-foreground">زيارات المتجر</h3>
              <span className="text-[11px] text-muted-foreground">آخر 30 يوماً</span>
            </div>

            <div className="mt-4 grid grid-cols-2 gap-3 border-b border-border/60 pb-4">
              <div>
                <p className="text-[11px] text-muted-foreground">اليوم</p>
                <p className="mt-0.5 text-lg font-extrabold tabular-nums text-foreground">
                  {visitorStats.today}
                </p>
              </div>
              <div>
                <p className="text-[11px] text-muted-foreground">الأسبوع</p>
                <p className="mt-0.5 text-lg font-extrabold tabular-nums text-foreground">
                  {visitorStats.week}
                </p>
              </div>
              <div>
                <p className="text-[11px] text-muted-foreground">الإجمالي</p>
                <p className="mt-0.5 text-lg font-extrabold tabular-nums text-foreground">
                  {visitorStats.total}
                </p>
              </div>
              <div>
                <p className="text-[11px] text-muted-foreground">زوار فريدون</p>
                <p className="mt-0.5 text-lg font-extrabold tabular-nums text-foreground">
                  {visitorStats.unique}
                </p>
              </div>
            </div>

            <div className="mt-4 space-y-4">
              <div>
                <p className="mb-2 text-[11px] font-bold text-muted-foreground">أعلى الدول</p>
                {visitorStats.countries.length === 0 ? (
                  <p className="text-[11px] text-muted-foreground">لا توجد بيانات دول بعد</p>
                ) : (
                  <div className="space-y-2">
                    {visitorStats.countries.map(([country, count]) => (
                      <div key={country} className="flex items-center justify-between gap-2 text-xs">
                        <span className="font-semibold text-foreground">{country}</span>
                        <span className="font-bold tabular-nums text-muted-foreground">{count}</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="border-t border-border/60 pt-3">
                <p className="mb-2 text-[11px] font-bold text-muted-foreground">الأجهزة</p>
                {visitorStats.devices.length === 0 ? (
                  <p className="text-[11px] text-muted-foreground">لا توجد زيارات مسجلة بعد</p>
                ) : (
                  <div className="space-y-2">
                    {visitorStats.devices.map(([device, count]) => {
                      const pct = Math.round((count / (visitorStats.total || 1)) * 100);
                      return (
                        <div key={device} className="flex items-center justify-between gap-2 text-xs">
                          <span className="flex items-center gap-1.5 font-semibold text-foreground">
                            {device === "جوال" ? (
                              <Smartphone strokeWidth={1.75} className="h-3.5 w-3.5 text-muted-foreground" />
                            ) : (
                              <Monitor strokeWidth={1.75} className="h-3.5 w-3.5 text-muted-foreground" />
                            )}
                            <span>{device}</span>
                          </span>
                          <span className="font-bold tabular-nums text-muted-foreground">
                            {pct}%
                          </span>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* 7. Urgent Operational Follow-Ups */}
      <div>
        <h3 className="mb-3 font-display text-sm font-bold text-foreground">المتابعة التشغيلية</h3>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <FollowUpCard title="بانتظار التأكيد" icon={Clock} orders={awaiting} label={label} />
          <FollowUpCard title="تعذر التواصل" icon={PhoneOff} orders={noContact} label={label} />
          <FollowUpCard
            title="متأخرة (+48 ساعة)"
            icon={AlertTriangle}
            orders={late}
            label={label}
          />
          <FollowUpCard
            title="دفع قيد المراجعة"
            icon={CreditCard}
            orders={pendingPayments}
            label={label}
          />
        </div>
      </div>
    </div>
  );
}

function StatusCard({
  icon: Icon,
  label,
  count,
  accent,
  onClick,
}: {
  icon: React.ComponentType<{ className?: string; strokeWidth?: number }>;
  label: string;
  count: number;
  accent: string;
  onClick: () => void;
}) {
  const { config } = useAdminNavigation();
  const disabled = config["/admin/orders"]?.disabled ?? false;
  if (config["/admin/orders"]?.hidden) return null;
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className="rounded-2xl border border-border/80 bg-card p-3.5 text-right transition-colors hover:border-primary/45 disabled:cursor-not-allowed disabled:opacity-40"
    >
      <div className="flex items-center justify-between">
        <Icon strokeWidth={1.75} className={`h-4 w-4 ${accent}`} />
        <span className="text-lg font-extrabold tabular-nums text-foreground">{count}</span>
      </div>
      <p className="mt-2 text-xs font-semibold text-muted-foreground">{label}</p>
    </button>
  );
}

function FollowUpCard({
  title,
  icon: Icon,
  orders,
  label,
}: {
  title: string;
  icon: React.ComponentType<{ className?: string; strokeWidth?: number }>;
  orders: Order[];
  label: string;
}) {
  const navigate = useNavigate();

  return (
    <div className="rounded-2xl border border-border/80 bg-card p-4">
      <div className="flex items-center justify-between border-b border-border/60 pb-2.5">
        <span className="flex items-center gap-1.5 text-xs font-bold text-foreground">
          <Icon strokeWidth={1.75} className="h-3.5 w-3.5 text-primary" />
          <span>{title}</span>
        </span>
        <span className="text-xs font-extrabold tabular-nums text-primary">{orders.length}</span>
      </div>

      <ul className="mt-2 divide-y divide-border/50 text-xs">
        {orders.slice(0, 3).map((o) => (
          <li key={o.id}>
            <button
              type="button"
              onClick={() => void navigate({ to: "/admin/orders", search: { order: o.id } })}
              className="flex w-full items-center justify-between gap-2 py-2 text-right transition-colors hover:text-primary"
            >
              <span className="font-bold tabular-nums text-foreground">#{o.order_number}</span>
              <span className="max-w-[90px] truncate text-[11px] text-muted-foreground">
                {o.customer_name}
              </span>
              <span className="font-bold tabular-nums text-primary">
                {formatMoney(Number(o.total), o.currency_label ?? label)}
              </span>
            </button>
          </li>
        ))}

        {orders.length === 0 && (
          <li className="py-4 text-center text-[11px] text-muted-foreground">
            لا توجد حالات معلقة
          </li>
        )}
      </ul>
    </div>
  );
}
