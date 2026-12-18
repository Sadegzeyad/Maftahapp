import { useEffect, useState } from "react";
import { Link } from "@tanstack/react-router";
import {
  Activity,
  AlertTriangle,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronUp,
  Clock,
  Copy,
  CreditCard,
  Home,
  MapPin,
  MessageCircle,
  Package,
  PackageCheck,
  Phone,
  RefreshCw,
  Share2,
  ShoppingCart,
  Store,
  Truck,
  XCircle,
} from "lucide-react";
import { toast } from "sonner";
import { whatsappLink } from "@/lib/whatsapp";
import { getOrderStatusMeta, getPaymentStatusMeta } from "@/lib/order-status";
import {
  formatRelativeArabicTime,
  formatShortArabicDateTime,
  getTrackingTimelineState,
  mapEventsToStepTimestamps,
  type OrderActivityEvent,
  type TrackingStepKey,
} from "@/lib/order-tracking-helpers";

export interface TrackedOrderInfo {
  id: string;
  status: string;
  payment_status?: string | null | undefined;
  cityName?: string | undefined;
  district?: string | null | undefined;
  total?: number | undefined;
  currency_label?: string | undefined;
  order_number?: number | string | undefined;
  customer_name?: string | null | undefined;
  created_at?: string | undefined;
  updated_at?: string | undefined;
  events?: OrderActivityEvent[] | undefined;
  items?: unknown[] | undefined;
}

interface OrderTrackingMapProps {
  order?: TrackedOrderInfo | null | undefined;
  isDemo?: boolean | undefined;
  storePhone?: string | undefined;
  storeWhatsApp?: string | undefined;
  storeName?: string | undefined;
  onShowDetailsToggle?: (() => void) | undefined;
  showDetailsState?: boolean | undefined;
  onRefresh?: (() => void) | undefined;
  isRefreshing?: boolean | undefined;
  onCopyTrackingLink?: (() => void) | undefined;
}

const getWavyPathPoint = (t: number): [number, number] => {
  const x =
    Math.pow(1 - t, 3) * 50 +
    3 * Math.pow(1 - t, 2) * t * 130 +
    3 * (1 - t) * Math.pow(t, 2) * 250 +
    Math.pow(t, 3) * 350;
  const y =
    Math.pow(1 - t, 3) * 100 +
    3 * Math.pow(1 - t, 2) * t * 40 +
    3 * (1 - t) * Math.pow(t, 2) * 160 +
    Math.pow(t, 3) * 100;
  return [x, y];
};

function StepIcon({ stepKey }: { stepKey: TrackingStepKey }) {
  switch (stepKey) {
    case "received":
      return <Clock strokeWidth={1.85} className="h-4 w-4" />;
    case "confirmed":
      return <CheckCircle2 strokeWidth={1.85} className="h-4 w-4" />;
    case "preparing":
      return <Package strokeWidth={1.85} className="h-4 w-4" />;
    case "shipped":
      return <Truck strokeWidth={1.85} className="h-4 w-4" />;
    case "delivered":
      return <PackageCheck strokeWidth={1.85} className="h-4 w-4" />;
  }
}

export default function OrderTrackingMap({
  order,
  isDemo = false,
  storePhone = "+967773828658",
  storeWhatsApp = "967773828658",
  storeName = "مفتاح الجمال",
  onShowDetailsToggle,
  showDetailsState = false,
  onRefresh,
  isRefreshing = false,
  onCopyTrackingLink,
}: OrderTrackingMapProps) {
  const [progress, setProgress] = useState(0.08);
  const [mounted, setMounted] = useState(false);
  const [copied, setCopied] = useState(false);
  const [showLog, setShowLog] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  const orderStatus = order?.status || "new";
  const statusMeta = getOrderStatusMeta(orderStatus);
  const paymentMeta = order?.payment_status ? getPaymentStatusMeta(order.payment_status) : null;
  const timeline = getTrackingTimelineState(orderStatus);

  useEffect(() => {
    if (!mounted) return undefined;

    if (isDemo) {
      setProgress(0.52);
      return undefined;
    }

    if (statusMeta.stage === "transit") {
      setProgress(0.56);
      let forward = true;
      const timer = window.setInterval(() => {
        forward = !forward;
        setProgress(forward ? 0.72 : 0.54);
      }, 1400);
      return () => window.clearInterval(timer);
    }

    setProgress(timeline.routeProgress);
    return undefined;
  }, [mounted, isDemo, statusMeta.stage, timeline.routeProgress]);

  if (!mounted) {
    return (
      <div className="flex h-56 w-full items-center justify-center rounded-3xl border border-border bg-card shadow-soft">
        <span className="text-sm font-bold text-muted-foreground">جاري تحميل لوحة التتبع…</span>
      </div>
    );
  }

  const [truckX, truckY] = getWavyPathPoint(progress);
  const lastUpdatedText = formatRelativeArabicTime(order?.updated_at ?? order?.created_at);
  const activityEvents = order?.events ?? [];
  const stepTimestamps = mapEventsToStepTimestamps(activityEvents);

  const copyOrderId = () => {
    if (!order?.order_number) return;
    void navigator.clipboard.writeText(String(order.order_number));
    setCopied(true);
    toast.success(`تم نسخ رقم الطلب #${order.order_number}`);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div className="space-y-5">
      {/* 1. Interactive Route Visualization Card */}
      <div className="relative min-h-[196px] w-full overflow-hidden rounded-3xl border border-border/90 gradient-soft p-5 shadow-soft sm:p-6">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_center,var(--card),transparent_70%)] opacity-60"
        />

        {!isDemo && order && (
          <div className="relative z-10 flex flex-wrap items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-border/80 bg-card/90 px-3 py-1 text-[11px] font-bold text-foreground shadow-2xs backdrop-blur-xs">
              <span
                className={`h-2 w-2 rounded-full ${
                  timeline.isLiveActive ? "animate-pulse bg-emerald-500" : statusMeta.dotClass
                }`}
              />
              <span>
                {timeline.isLiveActive ? "تتبع مباشر مفعّل" : statusMeta.customerLabel}
              </span>
            </span>
            {!timeline.isCancelled && !timeline.isReturned && (
              <span className="rounded-full border border-primary/25 bg-card/90 px-3 py-1 text-[11px] font-extrabold tabular-nums text-primary shadow-2xs backdrop-blur-xs">
                نسبة الإنجاز {timeline.progressPct}%
              </span>
            )}
          </div>
        )}

        <div className="relative mt-4 h-32 w-full select-none">
          <svg viewBox="0 0 400 140" className="h-full w-full" preserveAspectRatio="none">
            <path
              d="M 50,100 C 130,40 170,160 250,100 C 290,70 310,120 350,100"
              fill="none"
              stroke="var(--border)"
              strokeWidth="10"
              strokeLinecap="round"
              opacity="0.65"
            />
            <path
              d="M 50,100 C 130,40 170,160 250,100 C 290,70 310,120 350,100"
              fill="none"
              stroke="var(--primary)"
              strokeWidth="3.5"
              strokeLinecap="round"
              strokeDasharray={timeline.isCancelled || timeline.isReturned ? "6 6" : undefined}
              className="transition-all duration-300"
            />
            <circle cx="50" cy="100" r="5" fill="var(--primary)" opacity="0.6" />
            <circle cx="350" cy="100" r="5" fill="var(--primary)" opacity="0.6" />
          </svg>

          {/* Warehouse Pin */}
          <div
            className="absolute"
            style={{ left: "12.5%", bottom: "28.5%", transform: "translate(-50%, 50%)" }}
          >
            <div className="relative flex flex-col items-center">
              <div className="absolute bottom-12 rounded-2xl border border-border/80 bg-card/95 px-3 py-1.5 text-center shadow-soft backdrop-blur-xs">
                <p className="text-[11px] font-extrabold leading-tight text-foreground">المستودع</p>
                <p className="mt-0.5 whitespace-nowrap text-[10px] font-medium leading-tight text-muted-foreground">
                  مركز التوزيع
                </p>
              </div>
              <div className="relative z-10 flex h-10 w-10 items-center justify-center rounded-2xl border-2 border-card gradient-gold text-primary-foreground shadow-soft">
                <Store strokeWidth={1.75} className="h-[18px] w-[18px]" />
              </div>
            </div>
          </div>

          {/* Customer Address Pin */}
          <div
            className="absolute"
            style={{ left: "87.5%", bottom: "28.5%", transform: "translate(-50%, 50%)" }}
          >
            <div className="relative flex flex-col items-center">
              <div className="absolute bottom-12 rounded-2xl border border-border/80 bg-card/95 px-3 py-1.5 text-center shadow-soft backdrop-blur-xs">
                <p className="text-[11px] font-extrabold leading-tight text-foreground">الوجهة</p>
                <p className="mt-0.5 whitespace-nowrap text-[10px] font-medium leading-tight text-muted-foreground">
                  {order?.cityName || "عنوانك"}
                </p>
              </div>
              <div className="relative z-10 flex h-10 w-10 items-center justify-center rounded-2xl border-2 border-card gradient-gold text-primary-foreground shadow-soft">
                <Home strokeWidth={1.75} className="h-[18px] w-[18px]" />
              </div>
            </div>
          </div>

          {/* Dynamic Moving Truck */}
          <div
            className="absolute transition-all duration-1000 ease-in-out"
            style={{
              left: `${(truckX / 400) * 100}%`,
              top: `${(truckY / 140) * 100}%`,
              transform: "translate(-50%, -50%)",
            }}
          >
            <div className="relative z-20 flex h-11 w-11 items-center justify-center rounded-2xl border-2 border-card gradient-gold text-primary-foreground shadow-lift">
              <Truck strokeWidth={1.85} className="h-5 w-5" />
            </div>
          </div>
        </div>

        {/* Compact Preview Overlay when no order is selected */}
        {isDemo && (
          <div className="absolute inset-0 z-20 flex flex-col items-center justify-center bg-card/85 p-5 text-center backdrop-blur-xs">
            <div className="max-w-sm space-y-2.5">
              <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-2xl border border-primary/25 bg-primary/10 text-primary shadow-soft">
                <Activity strokeWidth={1.75} className="h-5 w-5" />
              </div>
              <h3 className="font-display text-base font-bold text-foreground">
                مسار شحنتك المباشر في 5 مراحل واضحة
              </h3>
              <p className="text-xs leading-relaxed text-muted-foreground">
                أدخل رقم الطلب ورقم الجوال بالأعلى لمتابعة حالة التأكيد والتجهيز والشحن والتسليم
                لحظة بلحظة مع إمكانية تحميل الفاتورة الرسمية.
              </p>
              <div className="pt-1">
                <Link
                  to="/products"
                  className="inline-flex items-center gap-1.5 rounded-xl border border-primary/30 bg-primary/8 px-4 py-2 text-xs font-extrabold text-primary transition-colors hover:bg-primary/15"
                >
                  <span>تصفح منتجات المتجر</span>
                  <ChevronLeft strokeWidth={1.75} className="h-3.5 w-3.5" />
                </Link>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* 2. Active Order Status, 5-Stage Timeline & Actions Card */}
      {!isDemo && order && (
        <div className="space-y-5 rounded-3xl border border-border/90 bg-card p-5 shadow-soft sm:p-6">
          {/* Header Row: Order Number, Copy/Share/Refresh, Status & Payment */}
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl border border-primary/20 bg-primary/10 text-primary">
                <Package strokeWidth={1.75} className="h-6 w-6" />
              </div>
              <div>
                <span className="mb-1 block text-[11px] font-bold leading-none text-muted-foreground">
                  رقم الطلب
                </span>
                <div className="flex items-center gap-1">
                  <span className="font-display text-2xl font-extrabold leading-none tracking-wide tabular-nums text-foreground">
                    #{order.order_number}
                  </span>
                  <button
                    type="button"
                    onClick={copyOrderId}
                    className="rounded-lg p-1.5 text-muted-foreground transition-colors hover:bg-secondary hover:text-primary"
                    title="نسخ رقم الطلب"
                    aria-label="نسخ رقم الطلب"
                  >
                    {copied ? (
                      <Check strokeWidth={2} className="h-4 w-4 text-emerald-500" />
                    ) : (
                      <Copy strokeWidth={1.75} className="h-4 w-4" />
                    )}
                  </button>
                  {onCopyTrackingLink && (
                    <button
                      type="button"
                      onClick={onCopyTrackingLink}
                      className="rounded-lg p-1.5 text-muted-foreground transition-colors hover:bg-secondary hover:text-primary"
                      title="نسخ رابط التتبع"
                      aria-label="نسخ رابط التتبع"
                    >
                      <Share2 strokeWidth={1.75} className="h-4 w-4" />
                    </button>
                  )}
                </div>
              </div>
            </div>

            <div className="flex flex-col items-end gap-1.5 text-end">
              <div className="flex flex-wrap items-center justify-end gap-1.5">
                <span
                  className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-extrabold ${statusMeta.badgeClass}`}
                >
                  <span className={`h-2 w-2 rounded-full ${statusMeta.dotClass}`} />
                  {statusMeta.customerLabel}
                </span>
                {paymentMeta && (
                  <span
                    className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-bold ${paymentMeta.badgeClass}`}
                  >
                    <CreditCard strokeWidth={1.75} className="h-3 w-3" />
                    {paymentMeta.label}
                  </span>
                )}
              </div>

              <div className="flex items-center gap-2 text-[11px] font-medium text-muted-foreground">
                {lastUpdatedText && <span>آخر تحديث: {lastUpdatedText}</span>}
                {onRefresh && (
                  <button
                    type="button"
                    onClick={onRefresh}
                    disabled={isRefreshing}
                    className="inline-flex items-center gap-1 rounded-lg border border-border/80 bg-background px-2 py-0.5 text-[11px] font-bold text-primary transition-colors hover:border-primary/45 hover:bg-secondary disabled:opacity-50"
                  >
                    <RefreshCw
                      strokeWidth={1.85}
                      className={`h-3 w-3 ${isRefreshing ? "animate-spin" : ""}`}
                    />
                    <span>تحديث</span>
                  </button>
                )}
              </div>
            </div>
          </div>

          {/* Contextual Attention / Exception Alert Banner */}
          {(timeline.isAttentionNeeded || timeline.isCancelled || timeline.isReturned) && (
            <div
              className={`flex flex-col gap-3 rounded-2xl border p-4 text-xs sm:flex-row sm:items-center sm:justify-between ${
                timeline.isCancelled || timeline.isReturned
                  ? "border-rose-500/25 bg-rose-500/8 text-rose-800 dark:text-rose-200"
                  : "border-amber-500/30 bg-amber-500/10 text-amber-900 dark:text-amber-200"
              }`}
            >
              <div className="flex items-start gap-2.5">
                {timeline.isCancelled || timeline.isReturned ? (
                  <XCircle strokeWidth={1.85} className="mt-0.5 h-4.5 w-4.5 shrink-0" />
                ) : (
                  <AlertTriangle strokeWidth={1.85} className="mt-0.5 h-4.5 w-4.5 shrink-0" />
                )}
                <p className="font-bold leading-relaxed">{timeline.guidance}</p>
              </div>
              <a
                href={whatsappLink(
                  storeWhatsApp,
                  `مرحباً ${storeName}، أحتاج متابعة بخصوص طلبي رقم #${order.order_number} (الحالة: ${statusMeta.customerLabel})`,
                )}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-xl bg-emerald-600 px-3.5 py-2 text-xs font-extrabold text-white transition-colors hover:bg-emerald-700"
              >
                <MessageCircle strokeWidth={1.75} className="h-3.5 w-3.5" />
                <span>تواصل فوري</span>
              </a>
            </div>
          )}

          {/* 5-Step Visual Journey Timeline */}
          <div className="rounded-2xl border border-border/80 bg-muted/35 p-4">
            <div className="mb-3 flex items-center justify-between text-xs">
              <span className="font-extrabold text-foreground">مراحل تجهيز وتوصيل الشحنة</span>
              {!timeline.isCancelled && !timeline.isReturned && (
                <span className="font-bold tabular-nums text-primary">
                  المرحلة {Math.min(timeline.activeIndex + 1, 5)} من 5
                </span>
              )}
            </div>

            {/* Progress Track Bar */}
            <div className="mb-4 h-1.5 w-full overflow-hidden rounded-full bg-border/80">
              <div
                className={`h-full rounded-full transition-all duration-500 ${
                  timeline.isDelivered
                    ? "bg-emerald-500"
                    : timeline.isCancelled || timeline.isReturned
                      ? "bg-rose-500"
                      : "gradient-gold"
                }`}
                style={{ width: `${timeline.progressPct}%` }}
              />
            </div>

            <ol className="grid grid-cols-5 gap-1.5">
              {timeline.steps.map((step) => {
                const isDone = step.state === "done";
                const isCurrent = step.state === "current";
                const isStepCancelled = step.state === "cancelled";
                const recordedAt = stepTimestamps[step.key];

                return (
                  <li key={step.key} className="flex flex-col items-center text-center">
                    <div
                      className={`flex h-9 w-9 items-center justify-center rounded-full border-2 transition-all ${
                        isDone
                          ? "border-primary bg-primary text-primary-foreground"
                          : isCurrent
                            ? "border-primary bg-card text-primary ring-4 ring-primary/15"
                            : isStepCancelled
                              ? "border-rose-500 bg-rose-500/10 text-rose-600 dark:text-rose-400"
                              : "border-border bg-card text-muted-foreground"
                      }`}
                    >
                      {isDone ? (
                        <Check strokeWidth={2.5} className="h-4 w-4" />
                      ) : (
                        <StepIcon stepKey={step.key} />
                      )}
                    </div>
                    <span
                      className={`mt-2 text-[10px] font-bold leading-tight sm:text-[11px] ${
                        isCurrent || isDone ? "text-foreground" : "text-muted-foreground"
                      }`}
                    >
                      <span className="sm:hidden">{step.shortLabel}</span>
                      <span className="hidden sm:inline">{step.label}</span>
                    </span>
                    {recordedAt && (
                      <span className="mt-0.5 hidden text-[10px] font-medium tabular-nums text-muted-foreground sm:block">
                        {formatShortArabicDateTime(recordedAt)}
                      </span>
                    )}
                  </li>
                );
              })}
            </ol>

            {/* Clear Next-Step Guidance */}
            {!timeline.isAttentionNeeded && !timeline.isCancelled && !timeline.isReturned && (
              <p className="mt-4 border-t border-border/60 pt-3 text-center text-xs font-medium leading-relaxed text-muted-foreground">
                {timeline.guidance}
              </p>
            )}

            {/* Collapsible Verified Chronological Activity Log */}
            {activityEvents.length > 0 && (
              <div className="mt-3 border-t border-border/60 pt-3">
                <button
                  type="button"
                  onClick={() => setShowLog((prev) => !prev)}
                  className="flex w-full items-center justify-between text-xs font-bold text-primary transition-colors hover:opacity-80"
                >
                  <span className="inline-flex items-center gap-1.5">
                    <Clock strokeWidth={1.75} className="h-3.5 w-3.5" />
                    <span>السجل الزمني الموثّق للشحنة ({activityEvents.length})</span>
                  </span>
                  {showLog ? (
                    <ChevronUp strokeWidth={1.75} className="h-3.5 w-3.5" />
                  ) : (
                    <ChevronLeft strokeWidth={1.75} className="h-3.5 w-3.5" />
                  )}
                </button>

                {showLog && (
                  <ol className="mt-3 space-y-2.5 border-s-2 border-primary/25 ps-3.5">
                    {[...activityEvents].reverse().map((ev, idx) => {
                      const evMeta = getOrderStatusMeta(ev.status);
                      return (
                        <li
                          key={`${ev.status}-${ev.timestamp}-${idx}`}
                          className="relative flex flex-wrap items-center justify-between gap-2 text-xs"
                        >
                          <span
                            className={`absolute -start-[19px] h-2.5 w-2.5 rounded-full border-2 border-card ${evMeta.dotClass}`}
                          />
                          <div className="flex items-center gap-1.5">
                            <span className="font-extrabold text-foreground">{ev.label}</span>
                            {ev.source === "notification" && (
                              <span className="rounded-md bg-emerald-500/10 px-1.5 py-0.5 text-[10px] font-bold text-emerald-700 dark:text-emerald-300">
                                تنبيه واتساب
                              </span>
                            )}
                          </div>
                          <span className="text-[11px] font-medium tabular-nums text-muted-foreground">
                            {formatShortArabicDateTime(ev.timestamp)}
                          </span>
                        </li>
                      );
                    })}
                  </ol>
                )}
              </div>
            )}
          </div>

          {/* ETA & Destination Info Row */}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="flex items-center gap-3 rounded-2xl border border-border/80 bg-background/70 p-3.5">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-primary/20 bg-primary/8 text-primary">
                <Clock strokeWidth={1.75} className="h-5 w-5" />
              </div>
              <div className="min-w-0">
                <span className="block text-[11px] font-bold text-muted-foreground">
                  الوقت التقديري للوصول
                </span>
                <p className="truncate text-sm font-extrabold text-foreground">{statusMeta.eta}</p>
              </div>
            </div>

            <div className="flex items-center gap-3 rounded-2xl border border-border/80 bg-background/70 p-3.5">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-primary/20 bg-primary/8 text-primary">
                <MapPin strokeWidth={1.75} className="h-5 w-5" />
              </div>
              <div className="min-w-0">
                <span className="block text-[11px] font-bold text-muted-foreground">
                  وجهة التوصيل
                </span>
                <p className="truncate text-sm font-extrabold text-foreground">
                  {order.cityName || "صنعاء"}
                  {order.district ? ` · ${order.district}` : ""}
                </p>
              </div>
            </div>
          </div>

          {/* Direct Contact Actions */}
          <div className="grid grid-cols-2 gap-3">
            <a
              href={`tel:${storePhone}`}
              className="flex items-center justify-center gap-2 rounded-2xl border border-border bg-background py-3 text-xs font-extrabold text-foreground shadow-2xs transition-all hover:border-primary/45 hover:bg-secondary hover:text-primary active:scale-95"
            >
              <Phone strokeWidth={1.75} className="h-4 w-4 text-primary" />
              <span>اتصال بالمتجر</span>
            </a>

            <a
              href={whatsappLink(
                storeWhatsApp,
                `مرحباً ${storeName}، أود الاستفسار بخصوص طلبي رقم #${order.order_number}`,
              )}
              target="_blank"
              rel="noopener noreferrer"
              className="flex items-center justify-center gap-2 rounded-2xl border border-border bg-background py-3 text-xs font-extrabold text-foreground shadow-2xs transition-all hover:border-emerald-500/45 hover:bg-emerald-500/5 hover:text-emerald-700 dark:hover:text-emerald-300 active:scale-95"
            >
              <MessageCircle
                strokeWidth={1.75}
                className="h-4 w-4 text-emerald-600 dark:text-emerald-400"
              />
              <span>واتساب الشحنة</span>
            </a>
          </div>

          {/* Expandable Details Toggle */}
          {onShowDetailsToggle && (
            <button
              type="button"
              onClick={onShowDetailsToggle}
              className="flex w-full items-center justify-between rounded-2xl gradient-gold px-5 py-3.5 text-sm font-extrabold text-primary-foreground shadow-soft transition-all hover:opacity-95 active:scale-[0.99]"
            >
              <div className="flex items-center gap-2">
                <Package strokeWidth={1.75} className="h-4 w-4" />
                <span>
                  {showDetailsState ? "إخفاء تفاصيل المنتجات والفاتورة" : "عرض تفاصيل المنتجات والفاتورة"}
                </span>
              </div>
              {showDetailsState ? (
                <ChevronUp strokeWidth={1.75} className="h-4 w-4" />
              ) : (
                <ChevronLeft strokeWidth={1.75} className="h-4 w-4" />
              )}
            </button>
          )}
        </div>
      )}

      {/* Subtle Storefront Signature */}
      <div className="flex select-none items-center justify-center gap-3 py-1 text-[11px] font-bold text-muted-foreground">
        <div className="h-px flex-1 bg-border/80" />
        <ShoppingCart strokeWidth={1.75} className="h-3.5 w-3.5 text-primary" />
        <span>{storeName}</span>
        <div className="h-px flex-1 bg-border/80" />
      </div>
    </div>
  );
}
