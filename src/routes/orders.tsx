import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import {
  AlertCircle,
  ArrowRight,
  Clock,
  FileText,
  Loader2,
  MapPin,
  MessageCircle,
  PackageSearch,
  PencilLine,
  RotateCcw,
  Save,
  Search,
  ShoppingBag,
  X,
} from "lucide-react";
import { toast } from "sonner";
import {
  myOrders,
  resolveReorderItems,
  trackOrder,
  updateOrderDeliveryNote,
  type MyOrder,
  type TrackedOrder,
} from "@/lib/account.functions";
import { useCustomerProfile, useSessionUser } from "@/lib/account";
import { useCart } from "@/lib/cart";
import { formatMoney, useSettings } from "@/lib/store";
import { whatsappLink } from "@/lib/whatsapp";
import { toWesternDigits } from "@/lib/yemen";
import { getOrderStatusMeta, getPaymentStatusMeta } from "@/lib/order-status";
import {
  buildOrderTrackingUrl,
  canEditDeliveryNote,
  filterCustomerOrders,
  formatRelativeArabicTime,
  getOrderHistoryBucket,
  getTrackingTimelineState,
  upsertRecentTrackedOrder,
  type OrderHistoryTab,
  type RecentTrackedOrderEntry,
} from "@/lib/order-tracking-helpers";
import { OrderInvoiceModal, type OrderInvoiceData } from "@/components/OrderInvoiceModal";
import OrderTrackingMap from "@/components/OrderTrackingMap";
import { PhoneCountryInput } from "@/components/PhoneCountryInput";

const title = "متابعة الطلبات | مفتاح الجمال";
const description =
  "تابع مسار شحنتك لحظة بلحظة عبر 5 مراحل واضحة: الاستلام، التأكيد، التجهيز، الشحن، والتسليم مع عرض الفاتورة الرسمية.";

const RECENT_TRACKED_KEY = "ehab-recent-tracked-orders-v1";

function loadRecentTracked(): RecentTrackedOrderEntry[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(RECENT_TRACKED_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as RecentTrackedOrderEntry[]).slice(0, 4) : [];
  } catch {
    return [];
  }
}

function saveRecentTracked(list: RecentTrackedOrderEntry[]) {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(RECENT_TRACKED_KEY, JSON.stringify(list));
  } catch {
    /* ignore */
  }
}

type OrderSearchParams = {
  order?: string | undefined;
  phone?: string | undefined;
  t?: string | undefined;
};

export const Route = createFileRoute("/orders")({
  ssr: false,
  validateSearch: (search: Record<string, unknown>): OrderSearchParams => ({
    order: typeof search["order"] === "string" ? search["order"] : undefined,
    phone: typeof search["phone"] === "string" ? search["phone"] : undefined,
    t:
      typeof search["t"] === "string" && /^[0-9a-f]{8,64}$/i.test(search["t"])
        ? search["t"]
        : undefined,
  }),
  head: () => ({
    meta: [
      { title },
      { name: "description", content: description },
      { property: "og:title", content: title },
      { property: "og:image", content: "https://www.ehabstore.com/icon-512.png" },
      { name: "twitter:image", content: "https://www.ehabstore.com/icon-512.png" },
      { property: "og:description", content: description },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
    links: [{ rel: "canonical", href: "https://ehabstore.com/orders" }],
  }),
  component: OrdersPage,
});

function myOrderToTracked(o: MyOrder): TrackedOrder {
  return {
    id: o.id,
    order_number: o.order_number,
    status: o.status,
    payment_status: o.payment_status ?? null,
    customer_name: o.customer_name ?? null,
    total: o.total,
    delivery_fee: o.delivery_fee ?? 0,
    discount: o.discount ?? 0,
    currency_label: o.currency_label,
    created_at: o.created_at,
    updated_at: o.updated_at || o.created_at,
    city: o.city ?? "صنعاء",
    district: o.district ?? null,
    address: o.address ?? null,
    payment_method: o.payment_method ?? null,
    notes: o.notes ?? null,
    public_token: o.public_token ?? null,
    events: o.events ?? [],
    items: o.items,
  };
}

function OrdersPage() {
  const { userId } = useSessionUser();
  const { data: profile } = useCustomerProfile(userId);
  const searchParams = Route.useSearch();
  const navigate = useNavigate();
  const { add: addToCart } = useCart();
  const { data: settings } = useSettings();
  const fetchMine = useServerFn(myOrders);
  const track = useServerFn(trackOrder);
  const saveDeliveryNote = useServerFn(updateOrderDeliveryNote);
  const fetchLiveProducts = useServerFn(resolveReorderItems);

  const [num, setNum] = useState(searchParams.order ? String(searchParams.order) : "");
  const [phone, setPhone] = useState(searchParams.phone ? String(searchParams.phone) : "");
  const [activeToken, setActiveToken] = useState<string | undefined>(searchParams.t);
  const [result, setResult] = useState<TrackedOrder | null | undefined>(undefined);
  const [busy, setBusy] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [reordering, setReordering] = useState(false);
  const [editingNote, setEditingNote] = useState(false);
  const [noteDraft, setNoteDraft] = useState("");
  const [savingNote, setSavingNote] = useState(false);
  const [invoiceModalOrder, setInvoiceModalOrder] = useState<OrderInvoiceData | null>(null);
  const [showDetails, setShowDetails] = useState(true);
  const [historyTab, setHistoryTab] = useState<OrderHistoryTab>("all");
  const [historySearch, setHistorySearch] = useState("");
  const [recentTracked, setRecentTracked] = useState<RecentTrackedOrderEntry[]>([]);
  const userClearedRef = useRef(false);

  const mine = useQuery({
    queryKey: ["my-orders", userId],
    enabled: !!userId,
    queryFn: () => fetchMine(),
  });

  useEffect(() => {
    setRecentTracked(loadRecentTracked());
  }, []);

  useEffect(() => {
    if (!phone && profile?.phone) {
      setPhone(profile.phone);
    }
  }, [profile?.phone, phone]);

  const rememberTracked = useCallback(
    (order: TrackedOrder, usedPhone: string, usedToken?: string) => {
      const next = upsertRecentTrackedOrder(
        loadRecentTracked(),
        {
          order_number: order.order_number,
          phone: usedPhone,
          token: usedToken,
          status: order.status,
          updated_at: order.updated_at || order.created_at,
        },
        4,
      );
      setRecentTracked(next);
      saveRecentTracked(next);
    },
    [],
  );

  // Auto-load when tracking link params are provided in the URL
  useEffect(() => {
    const rawOrder = searchParams.order;
    const queryPhone = searchParams.phone || profile?.phone;

    if (rawOrder && queryPhone) {
      const parsedNum = parseInt(toWesternDigits(rawOrder).replace(/\D/g, ""), 10);
      if (parsedNum > 0) {
        setBusy(true);
        setNum(String(parsedNum));
        setPhone(queryPhone);
        setActiveToken(searchParams.t);
        track({
          data: {
            orderNumber: parsedNum,
            phone: queryPhone,
            ...(searchParams.t ? { token: searchParams.t } : {}),
          },
        })
          .then((res) => {
            setResult(res);
            if (res) {
              setShowDetails(true);
              rememberTracked(res, queryPhone, searchParams.t);
            }
          })
          .catch(() => setResult(null))
          .finally(() => setBusy(false));
      }
    }
  }, [searchParams.order, searchParams.phone, searchParams.t, profile?.phone, track, rememberTracked]);

  // Auto-select logged-in customer's latest active order on initial arrival
  useEffect(() => {
    if (
      !userId ||
      !mine.data ||
      mine.data.length === 0 ||
      result !== undefined ||
      searchParams.order ||
      userClearedRef.current
    ) {
      return;
    }
    const latestActive =
      mine.data.find((o) => getOrderHistoryBucket(o.status) === "active") ?? mine.data[0];
    if (latestActive) {
      setResult(myOrderToTracked(latestActive));
      setNum(String(latestActive.order_number));
      setShowDetails(true);
    }
  }, [userId, mine.data, result, searchParams.order]);

  const executeLookup = useCallback(
    async (
      orderNum: number,
      lookupPhone: string,
      lookupToken?: string,
      silent = false,
    ): Promise<TrackedOrder | null> => {
      if (!silent) {
        setBusy(true);
        setResult(undefined);
      } else {
        setRefreshing(true);
      }

      try {
        const res = await track({
          data: {
            orderNumber: orderNum,
            phone: lookupPhone,
            ...(lookupToken ? { token: lookupToken } : {}),
          },
        });
        if (res) {
          setResult(res);
          setNum(String(res.order_number));
          setPhone(lookupPhone);
          setActiveToken(lookupToken);
          rememberTracked(res, lookupPhone, lookupToken);
          if (!silent) {
            setShowDetails(true);
            toast.success(`تم العثور على الطلب #${res.order_number}`);
          }
        } else if (!silent) {
          setResult(null);
          toast.error(
            "لم نتمكن من عرض الطلب. تأكد من رقم الطلب والجوال أو افتح رابط التتبع المرسل لك.",
          );
        }
        return res;
      } catch {
        if (!silent) {
          setResult(null);
          toast.error("حدث خطأ أثناء البحث عن الطلب.");
        }
        return null;
      } finally {
        if (!silent) setBusy(false);
        setRefreshing(false);
      }
    },
    [rememberTracked, track],
  );

  const handleSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanNum = parseInt(toWesternDigits(num).replace(/\D/g, ""), 10);
    const cleanPh = phone.trim();

    if (!cleanNum || cleanNum <= 0) {
      toast.error("يرجى إدخال رقم الطلب بشكل صحيح");
      return;
    }
    if (!cleanPh) {
      toast.error("يرجى إدخال رقم الجوال المسجل في الطلب");
      return;
    }

    userClearedRef.current = false;
    await executeLookup(cleanNum, cleanPh, activeToken, false);
  };

  // Manual refresh handler for currently viewed order
  const handleRefreshActive = useCallback(async () => {
    if (!result) return;
    setRefreshing(true);
    try {
      if (userId) {
        const refetched = await mine.refetch();
        const updated = refetched.data?.find((o) => o.order_number === result.order_number);
        if (updated) {
          setResult(myOrderToTracked(updated));
          toast.success("تم تحديث حالة الطلب");
          return;
        }
      }
      if (phone.trim()) {
        const fresh = await executeLookup(result.order_number, phone.trim(), activeToken, true);
        if (fresh) {
          toast.success("تم تحديث حالة الطلب");
        }
      }
    } finally {
      setRefreshing(false);
    }
  }, [activeToken, executeLookup, mine, phone, result, userId]);

  // Live 30-second auto-refresh while viewing an active (in-progress) order
  const activeTimeline = useMemo(
    () => (result ? getTrackingTimelineState(result.status) : null),
    [result],
  );

  useEffect(() => {
    if (!result || !activeTimeline?.isLiveActive) return undefined;
    const interval = window.setInterval(() => {
      if (document.visibilityState !== "visible") return;
      if (userId) {
        void mine.refetch().then((res) => {
          const updated = res.data?.find((o) => o.order_number === result.order_number);
          if (updated) setResult(myOrderToTracked(updated));
        });
      } else if (phone.trim()) {
        void executeLookup(result.order_number, phone.trim(), activeToken, true);
      }
    }, 30_000);
    return () => window.clearInterval(interval);
  }, [activeTimeline?.isLiveActive, activeToken, executeLookup, mine, phone, result, userId]);

  const handleCopyTrackingLink = useCallback(() => {
    if (!result || typeof window === "undefined") return;
    const trackingUrl = buildOrderTrackingUrl({
      origin: window.location.origin,
      orderNumber: result.order_number,
      phone: phone.trim() || profile?.phone || "",
      token: activeToken || result.public_token || undefined,
    });
    if (!trackingUrl) return;
    void navigator.clipboard.writeText(trackingUrl);
    toast.success("تم نسخ رابط تتبع الطلب المباشر");
  }, [activeToken, phone, profile?.phone, result]);

  useEffect(() => {
    setEditingNote(false);
    setNoteDraft(result?.notes ?? "");
  }, [result?.order_number, result?.notes]);

  const handleSaveDeliveryNote = async () => {
    if (!result) return;
    setSavingNote(true);
    try {
      const res = await saveDeliveryNote({
        data: {
          orderNumber: result.order_number,
          phone: phone.trim() || profile?.phone || undefined,
          token: activeToken || result.public_token || undefined,
          note: noteDraft,
        },
      });
      setResult((prev) => (prev ? { ...prev, notes: res.notes } : prev));
      setEditingNote(false);
      toast.success(res.notes ? "تم حفظ ملاحظة التوصيل بنجاح" : "تم مسح ملاحظة التوصيل");
      if (userId) void mine.refetch();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "تعذر حفظ ملاحظة التوصيل");
    } finally {
      setSavingNote(false);
    }
  };

  const handleQuickReorder = async () => {
    if (!result || result.items.length === 0) return;
    const productIds = result.items
      .map((i) => i.product_id)
      .filter((id): id is string => Boolean(id));
    if (productIds.length === 0) {
      toast.info("لا تتوفر روابط المنتجات الأصلية لإعادة الطلب السريع");
      return;
    }

    setReordering(true);
    try {
      const liveProducts = await fetchLiveProducts({ data: { productIds } });
      const liveMap = new Map(liveProducts.map((p) => [p.id, p]));
      let addedCount = 0;
      let unavailableCount = 0;

      for (const item of result.items) {
        const live = item.product_id ? liveMap.get(item.product_id) : undefined;
        if (!live) {
          unavailableCount += 1;
          continue;
        }
        const safeQty = Math.min(Math.max(1, item.quantity), live.stock);
        addToCart(
          {
            id: live.id,
            name: live.name,
            slug: live.slug,
            price: live.price,
            image: live.image ?? item.image ?? null,
            color: item.color_name ?? null,
            size: item.size_name ?? null,
          },
          safeQty,
        );
        addedCount += 1;
      }

      if (addedCount === 0) {
        toast.info("المنتجات في هذا الطلب غير متوفرة حالياً في المخزون");
        return;
      }

      if (unavailableCount > 0) {
        toast.success(
          `تمت إضافة ${addedCount} منتج إلى سلتك (${unavailableCount} غير متوفر حالياً)`,
        );
      } else {
        toast.success(`تمت إضافة جميع منتجات الطلب (${addedCount}) إلى سلتك`);
      }
      void navigate({ to: "/cart" });
    } catch {
      toast.error("تعذر إعادة الطلب حالياً، يرجى المحاولة لاحقاً");
    } finally {
      setReordering(false);
    }
  };

  const selectMyOrder = (o: MyOrder) => {
    userClearedRef.current = false;
    setResult(myOrderToTracked(o));
    setNum(String(o.order_number));
    setShowDetails(true);
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const myOrdersList = useMemo(() => mine.data ?? [], [mine.data]);
  const tabCounts = useMemo(() => {
    const counts = { all: myOrdersList.length, active: 0, delivered: 0, cancelled: 0 };
    for (const o of myOrdersList) {
      counts[getOrderHistoryBucket(o.status)] += 1;
    }
    return counts;
  }, [myOrdersList]);

  const filteredMyOrders = useMemo(
    () => filterCustomerOrders(myOrdersList, { tab: historyTab, query: historySearch }),
    [myOrdersList, historyTab, historySearch],
  );

  const historyTabs: { key: OrderHistoryTab; label: string; count: number }[] = [
    { key: "all", label: "الكل", count: tabCounts.all },
    { key: "active", label: "النشطة", count: tabCounts.active },
    { key: "delivered", label: "المكتملة", count: tabCounts.delivered },
    { key: "cancelled", label: "الملغاة", count: tabCounts.cancelled },
  ];

  return (
    <div className="min-h-screen bg-background px-4 py-6 text-foreground md:py-10">
      <div className="mx-auto max-w-2xl space-y-6">
        {/* Page Header */}
        <div className="flex items-center justify-between border-b border-border/80 pb-4">
          <div className="flex items-center gap-3">
            <Link
              to="/products"
              aria-label="العودة إلى المنتجات"
              className="flex h-10 w-10 items-center justify-center rounded-xl border border-border bg-card text-foreground shadow-2xs transition-all hover:border-primary/50 hover:bg-secondary hover:text-primary"
            >
              <ArrowRight strokeWidth={1.75} className="h-5 w-5 rotate-180" />
            </Link>
            <div>
              <h1 className="font-display text-xl font-extrabold text-foreground sm:text-2xl">
                طلباتي وتتبع الشحنة
              </h1>
              <p className="text-xs font-medium text-muted-foreground">
                متابعة مباشرة لمراحل شحنتك مع {settings?.store_name || "مفتاح الجمال"}
              </p>
            </div>
          </div>

          {result ? (
            <button
              type="button"
              onClick={() => {
                userClearedRef.current = true;
                setResult(undefined);
                setNum("");
              }}
              className="rounded-xl border border-border/80 bg-card px-3.5 py-2 text-xs font-bold text-primary shadow-2xs transition-colors hover:border-primary/45 hover:bg-secondary"
            >
              تتبع طلب آخر
            </button>
          ) : (
            <Link
              to="/products"
              className="rounded-xl border border-border/80 bg-card px-3.5 py-2 text-xs font-bold text-primary shadow-2xs transition-colors hover:border-primary/40 hover:bg-secondary"
            >
              المتجر
            </Link>
          )}
        </div>

        {/* Action-First Lookup Form when no order is currently displayed */}
        {!result && (
          <form
            onSubmit={handleSearch}
            className="space-y-4 rounded-3xl border border-border/90 bg-card p-5 shadow-soft sm:p-6"
          >
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border/75 pb-3.5">
              <p className="flex items-center gap-2 font-display text-sm font-bold text-foreground">
                <PackageSearch strokeWidth={1.75} className="h-4.5 w-4.5 text-primary" />
                <span>أدخل بيانات الطلب لتتبع شحنتك</span>
              </p>
              {userId && profile?.phone && (
                <span className="text-[11px] font-bold text-primary">
                  تم ملء جوالك تلقائياً
                </span>
              )}
            </div>

            <div className="grid gap-3.5 sm:grid-cols-2">
              <div>
                <label
                  htmlFor="order-lookup-number"
                  className="mb-1.5 block text-xs font-bold text-foreground"
                >
                  رقم الطلب <span className="text-primary">*</span>
                </label>
                <input
                  id="order-lookup-number"
                  value={num}
                  onChange={(e) => setNum(e.target.value)}
                  inputMode="numeric"
                  required
                  placeholder="مثال: 1042 أو #1042"
                  className="w-full rounded-2xl border border-input bg-background px-4 py-3 text-sm font-bold tabular-nums text-foreground outline-none transition-all placeholder:text-muted-foreground/70 focus:border-primary focus-visible:ring-2 focus-visible:ring-primary/20"
                />
              </div>

              <div>
                <PhoneCountryInput
                  id="order-lookup-phone"
                  label="رقم الجوال المسجل"
                  required
                  value={phone}
                  onChange={(nextVal) => setPhone(nextVal)}
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={busy}
              className="flex w-full items-center justify-center gap-2 rounded-2xl gradient-gold py-3.5 text-xs font-extrabold text-primary-foreground shadow-soft transition-all hover:opacity-95 active:scale-[0.99] disabled:opacity-50"
            >
              {busy ? (
                <>
                  <Loader2 strokeWidth={1.75} className="h-4 w-4 animate-spin" />
                  <span>جاري البحث عن شحنتك…</span>
                </>
              ) : (
                <>
                  <PackageSearch strokeWidth={1.75} className="h-4 w-4" />
                  <span>تتبع الشحنة الآن</span>
                </>
              )}
            </button>

            {/* Quick 1-Tap Recent Tracked Orders (for returning guests) */}
            {recentTracked.length > 0 && (
              <div className="border-t border-border/65 pt-3.5">
                <div className="mb-2 flex items-center gap-1.5 text-[11px] font-bold text-muted-foreground">
                  <Clock strokeWidth={1.75} className="h-3.5 w-3.5 text-primary" />
                  <span>آخر الطلبات التي تتبعتِها</span>
                </div>
                <div className="flex flex-wrap gap-2">
                  {recentTracked.map((entry) => {
                    const meta = getOrderStatusMeta(entry.status);
                    return (
                      <button
                        key={entry.order_number}
                        type="button"
                        onClick={() => {
                          userClearedRef.current = false;
                          void executeLookup(entry.order_number, entry.phone, entry.token, false);
                        }}
                        className="inline-flex items-center gap-2 rounded-xl border border-border/80 bg-secondary/40 px-3 py-1.5 text-xs font-bold text-foreground transition-colors hover:border-primary/45 hover:bg-secondary"
                      >
                        <span className="tabular-nums">#{entry.order_number}</span>
                        <span className={`h-1.5 w-1.5 rounded-full ${meta.dotClass}`} />
                        <span className="text-[11px] font-semibold text-muted-foreground">
                          {meta.customerLabel}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {result === null && (
              <div className="space-y-2 rounded-2xl border border-destructive/25 bg-destructive/100/10 p-4 text-xs text-destructive dark:text-destructive animate-in fade-in-50">
                <div className="flex items-center gap-2 font-extrabold">
                  <AlertCircle strokeWidth={1.75} className="h-4 w-4 shrink-0" />
                  <span>لم يتم العثور على طلب بهذه البيانات</span>
                </div>
                <p className="text-[11px] font-medium leading-relaxed opacity-90">
                  تأكد من كتابة رقم الطلب ورقم الجوال المطابق للطلب، أو افتح رابط التتبع المباشر
                  المرسل لك بعد إتمام الطلب، أو راسلنا عبر واتساب.
                </p>
                {settings?.whatsapp_number && (
                  <a
                    href={whatsappLink(
                      settings.whatsapp_number,
                      `مرحباً ${settings.store_name ?? "مفتاح الجمال"}، أواجه مشكلة في تتبع طلبي رقم #${num}`,
                    )}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 rounded-xl bg-success px-3.5 py-2 text-xs font-extrabold text-primary-foreground shadow-2xs transition-colors hover:bg-success"
                  >
                    <MessageCircle strokeWidth={1.75} className="h-3.5 w-3.5" />
                    <span>مراسلة خدمة العملاء</span>
                  </a>
                )}
              </div>
            )}
          </form>
        )}

        {/* Interactive Tracking Map + 5-Stage Timeline */}
        <OrderTrackingMap
          order={
            result
              ? {
                  id: String(result.order_number),
                  status: result.status,
                  payment_status: result.payment_status,
                  cityName: result.city,
                  district: result.district,
                  total: result.total,
                  currency_label: result.currency_label,
                  order_number: result.order_number,
                  customer_name: result.customer_name,
                  created_at: result.created_at,
                  updated_at: result.updated_at,
                  events: result.events,
                  items: result.items,
                }
              : undefined
          }
          isDemo={!result}
          storePhone={settings?.phone || "+967773828658"}
          storeWhatsApp={settings?.whatsapp_number || "967773828658"}
          storeName={settings?.store_name || "مفتاح الجمال"}
          onShowDetailsToggle={() => setShowDetails((prev) => !prev)}
          showDetailsState={showDetails}
          onRefresh={result ? () => void handleRefreshActive() : undefined}
          isRefreshing={refreshing}
          onCopyTrackingLink={result ? handleCopyTrackingLink : undefined}
        />

        {/* Expanded Order Details & Official PDF Invoice */}
        {result && showDetails && (
          <div className="space-y-4 rounded-3xl border border-border/90 bg-card p-5 shadow-soft sm:p-6 animate-in fade-in-50 duration-200">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border/75 pb-3.5">
              <div className="flex items-start gap-2.5">
                <MapPin strokeWidth={1.75} className="mt-0.5 h-4.5 w-4.5 shrink-0 text-primary" />
                <div className="text-xs font-medium text-muted-foreground">
                  <span className="font-bold text-foreground">وجهة الشحنة: </span>
                  <span>
                    {result.city}
                    {result.district ? ` - ${result.district}` : ""}
                    {result.address ? ` (${result.address})` : ""}
                  </span>
                </div>
              </div>
              <span className="text-[11px] font-medium tabular-nums text-muted-foreground">
                تاريخ الطلب: {new Date(result.created_at).toLocaleDateString("ar-EG")}
              </span>
            </div>

            <div className="space-y-2.5">
              {result.items.map((item, idx) => (
                <div
                  key={idx}
                  className="flex items-center justify-between gap-2 rounded-2xl border border-border/75 bg-muted/35 p-3 text-xs"
                >
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-extrabold text-foreground">{item.product_name}</span>
                    {item.color_name && (
                      <span className="rounded-md border border-primary/20 bg-primary/10 px-2 py-0.5 text-[10px] font-bold text-primary">
                        {item.color_name}
                      </span>
                    )}
                    {item.size_name && (
                      <span className="rounded-md border border-border bg-card px-2 py-0.5 text-[10px] font-bold text-muted-foreground">
                        {item.size_name}
                      </span>
                    )}
                  </div>
                  <div className="flex shrink-0 items-center gap-3">
                    <span className="font-bold tabular-nums text-muted-foreground">
                      ×{item.quantity}
                    </span>
                    {item.price != null && (
                      <span className="font-extrabold tabular-nums text-primary">
                        {formatMoney(Number(item.price) * item.quantity, result.currency_label)}
                      </span>
                    )}
                  </div>
                </div>
              ))}
            </div>

            <div className="space-y-2 border-t border-border/75 pt-3.5 text-xs font-bold text-muted-foreground">
              {result.discount && result.discount > 0 ? (
                <div className="flex justify-between">
                  <span>الخصم:</span>
                  <span className="tabular-nums text-success dark:text-success">
                    -{formatMoney(result.discount, result.currency_label)}
                  </span>
                </div>
              ) : null}
              <div className="flex justify-between">
                <span>رسوم التوصيل:</span>
                <span className="tabular-nums text-foreground">
                  {result.delivery_fee && result.delivery_fee > 0
                    ? formatMoney(result.delivery_fee, result.currency_label)
                    : "مجاناً"}
                </span>
              </div>
              <div className="flex justify-between border-t border-border/60 pt-2.5 text-sm font-extrabold text-foreground">
                <span>المجموع الإجمالي:</span>
                <span className="font-display text-base tabular-nums text-primary">
                  {formatMoney(result.total, result.currency_label)}
                </span>
              </div>
            </div>

            {/* Delivery Note Section (Editable before Shipment) */}
            <div className="rounded-2xl border border-border/80 bg-muted/30 p-3.5 text-xs">
              <div className="flex items-center justify-between gap-2">
                <span className="flex items-center gap-1.5 font-extrabold text-foreground">
                  <PencilLine strokeWidth={1.75} className="h-3.5 w-3.5 text-primary" />
                  <span>ملاحظة التوصيل للمندوب</span>
                </span>
                {canEditDeliveryNote(result.status) && !editingNote && (
                  <button
                    type="button"
                    onClick={() => {
                      setNoteDraft(result.notes ?? "");
                      setEditingNote(true);
                    }}
                    className="rounded-lg border border-border/80 bg-card px-2.5 py-1 text-[11px] font-bold text-primary transition-colors hover:border-primary/45 hover:bg-secondary"
                  >
                    {result.notes ? "تعديل" : "إضافة ملاحظة"}
                  </button>
                )}
              </div>

              {editingNote ? (
                <div className="mt-2.5 space-y-2">
                  <textarea
                    value={noteDraft}
                    onChange={(e) => setNoteDraft(e.target.value.slice(0, 300))}
                    rows={2}
                    maxLength={300}
                    placeholder="مثال: وقت التواجد المفضل، أو علامة مميزة قريبة من المنزل…"
                    className="w-full rounded-xl border border-input bg-background px-3 py-2 text-xs font-medium text-foreground outline-none focus:border-primary"
                  />
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[10px] font-medium tabular-nums text-muted-foreground">
                      {noteDraft.length}/300
                    </span>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => setEditingNote(false)}
                        disabled={savingNote}
                        className="rounded-lg border border-border bg-card px-3 py-1.5 text-[11px] font-bold text-muted-foreground hover:text-foreground"
                      >
                        إلغاء
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleSaveDeliveryNote()}
                        disabled={savingNote}
                        className="inline-flex items-center gap-1 rounded-lg gradient-gold px-3 py-1.5 text-[11px] font-extrabold text-primary-foreground disabled:opacity-50"
                      >
                        {savingNote ? (
                          <Loader2 className="h-3 w-3 animate-spin" />
                        ) : (
                          <Save strokeWidth={1.85} className="h-3 w-3" />
                        )}
                        <span>حفظ</span>
                      </button>
                    </div>
                  </div>
                </div>
              ) : (
                <p className="mt-1.5 font-medium leading-relaxed text-muted-foreground">
                  {result.notes
                    ? result.notes
                    : canEditDeliveryNote(result.status)
                      ? "يمكنك إضافة وقت التواجد أو أي علامة مميزة للعنوان قبل خروج الشحنة للتوصيل."
                      : "لا توجد ملاحظة مسجلة (تُغلق التعديلات تلقائياً بعد خروج الشحنة)."}
                </p>
              )}
            </div>

            <div className="grid grid-cols-1 gap-2.5 pt-1 sm:grid-cols-2">
              <button
                type="button"
                id="trigger-invoice-modal-btn"
                onClick={() =>
                  setInvoiceModalOrder({
                    order_number: result.order_number,
                    created_at: result.created_at,
                    status: result.status,
                    customer_name: result.customer_name ?? null,
                    city: result.city,
                    district: result.district,
                    address: result.address ?? null,
                    payment_method: result.payment_method ?? null,
                    delivery_fee: result.delivery_fee ?? null,
                    discount: result.discount ?? null,
                    total: result.total,
                    currency_label: result.currency_label,
                    items: result.items,
                  })
                }
                className="inline-flex w-full items-center justify-center gap-2 rounded-2xl border border-primary/30 bg-primary/8 py-3 text-xs font-extrabold text-primary transition-colors hover:bg-primary/15"
              >
                <FileText strokeWidth={1.75} className="h-4 w-4" />
                <span>تحميل الفاتورة (PDF)</span>
              </button>

              <button
                type="button"
                onClick={() => void handleQuickReorder()}
                disabled={reordering || !result.items.some((i) => Boolean(i.product_id))}
                className="inline-flex w-full items-center justify-center gap-2 rounded-2xl border border-border bg-background py-3 text-xs font-extrabold text-foreground transition-colors hover:border-primary/45 hover:bg-secondary hover:text-primary disabled:opacity-50"
              >
                {reordering ? (
                  <Loader2 strokeWidth={1.75} className="h-4 w-4 animate-spin text-primary" />
                ) : (
                  <RotateCcw strokeWidth={1.75} className="h-4 w-4 text-primary" />
                )}
                <span>إعادة طلب المنتجات</span>
              </button>
            </div>
          </div>
        )}

        {/* Logged-in Customer Orders History with Filter Tabs & Instant Search */}
        {userId && (
          <section className="space-y-4 border-t border-border/80 pt-6">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="flex items-center gap-2 font-display text-base font-bold text-foreground">
                <ShoppingBag strokeWidth={1.75} className="h-4.5 w-4.5 text-primary" />
                <span>سجل طلباتي</span>
              </h2>
              {myOrdersList.length > 0 && (
                <span className="text-xs font-bold tabular-nums text-muted-foreground">
                  {myOrdersList.length} طلب مسجل
                </span>
              )}
            </div>

            {myOrdersList.length > 0 && (
              <div className="space-y-3">
                {/* Status Filter Tabs */}
                <div className="flex flex-wrap items-center gap-1.5">
                  {historyTabs.map((t) => {
                    const active = historyTab === t.key;
                    return (
                      <button
                        key={t.key}
                        type="button"
                        onClick={() => setHistoryTab(t.key)}
                        className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-bold transition-colors ${
                          active
                            ? "border-primary bg-primary/10 text-primary"
                            : "border-border/80 bg-card text-muted-foreground hover:border-primary/40 hover:text-foreground"
                        }`}
                      >
                        <span>{t.label}</span>
                        <span className="tabular-nums opacity-75">({t.count})</span>
                      </button>
                    );
                  })}
                </div>

                {/* Quick Search inside Customer Orders */}
                {myOrdersList.length >= 3 && (
                  <div className="relative">
                    <Search
                      strokeWidth={1.75}
                      className="pointer-events-none absolute start-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"
                    />
                    <input
                      type="search"
                      value={historySearch}
                      onChange={(e) => setHistorySearch(e.target.value)}
                      placeholder="ابحث برقم الطلب أو اسم منتج…"
                      aria-label="بحث في سجل طلباتي"
                      className="h-10 w-full rounded-xl border border-border/80 bg-card pe-9 ps-10 text-xs font-medium text-foreground outline-none transition-colors placeholder:text-muted-foreground/70 focus:border-primary"
                    />
                    {historySearch && (
                      <button
                        type="button"
                        onClick={() => setHistorySearch("")}
                        aria-label="مسح البحث"
                        className="absolute end-2.5 top-1/2 flex h-6 w-6 -translate-y-1/2 items-center justify-center rounded-lg text-muted-foreground hover:bg-secondary hover:text-foreground"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                )}
              </div>
            )}

            {mine.isLoading && (
              <div className="flex justify-center py-8">
                <Loader2 strokeWidth={1.75} className="h-6 w-6 animate-spin text-primary" />
              </div>
            )}

            {!mine.isLoading && myOrdersList.length === 0 && (
              <div className="space-y-2 rounded-3xl border border-border bg-card p-6 text-center text-xs text-muted-foreground shadow-2xs">
                <ShoppingBag strokeWidth={1.5} className="mx-auto mb-1 h-8 w-8 text-primary/40" />
                <p className="font-extrabold text-foreground">
                  لا توجد طلبات مسجلة في حسابك بعد
                </p>
                <p className="font-medium text-muted-foreground">
                  عند إتمام أي طلب جديد سيظهر هنا تلقائياً لتتبعه بضغطة زر واحدة.
                </p>
              </div>
            )}

            {!mine.isLoading && myOrdersList.length > 0 && filteredMyOrders.length === 0 && (
              <div className="rounded-2xl border border-border/80 bg-card p-6 text-center text-xs text-muted-foreground">
                لا توجد طلبات مطابقة للتصفية الحالية.
              </div>
            )}

            <div className="space-y-3">
              {filteredMyOrders.map((o) => {
                const statusMeta = getOrderStatusMeta(o.status);
                const paymentMeta = o.payment_status ? getPaymentStatusMeta(o.payment_status) : null;
                const isSelected = result?.order_number === o.order_number;

                return (
                  <button
                    key={o.id}
                    type="button"
                    onClick={() => selectMyOrder(o)}
                    className={`w-full rounded-2xl border p-4 text-start transition-all ${
                      isSelected
                        ? "border-primary bg-primary/6 shadow-soft"
                        : "border-border/90 bg-card shadow-2xs hover:border-primary/50 hover:shadow-soft"
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span className="font-display text-base font-extrabold tabular-nums text-foreground">
                          طلب #{o.order_number}
                        </span>
                        <span className="text-[11px] font-medium text-muted-foreground">
                          · {formatRelativeArabicTime(o.updated_at || o.created_at)}
                        </span>
                      </div>

                      <div className="flex items-center gap-1.5">
                        <span
                          className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[11px] font-extrabold ${statusMeta.badgeClass}`}
                        >
                          <span className={`h-1.5 w-1.5 rounded-full ${statusMeta.dotClass}`} />
                          {statusMeta.customerLabel}
                        </span>
                        {paymentMeta && (
                          <span
                            className={`hidden rounded-full px-2 py-0.5 text-[10px] font-bold sm:inline-flex ${paymentMeta.badgeClass}`}
                          >
                            {paymentMeta.label}
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="mt-2.5 flex items-center justify-between text-xs font-bold text-muted-foreground">
                      <span className="line-clamp-1">
                        {o.items.length} منتجات
                        {o.items[0]?.product_name ? ` · ${o.items[0].product_name}` : ""}
                      </span>
                      <span className="shrink-0 font-display text-sm font-extrabold tabular-nums text-primary">
                        {formatMoney(o.total, o.currency_label)}
                      </span>
                    </div>

                    <div className="mt-3 flex items-center justify-between border-t border-border/60 pt-2.5 text-xs">
                      <span className="flex items-center gap-1.5 font-extrabold text-primary">
                        <PackageSearch strokeWidth={1.75} className="h-3.5 w-3.5" />
                        <span>{isSelected ? "معروض الآن في لوحة التتبع" : "عرض مسار الشحنة"}</span>
                      </span>
                      <ArrowRight strokeWidth={1.75} className="h-3.5 w-3.5 rotate-180 text-primary" />
                    </div>
                  </button>
                );
              })}
            </div>
          </section>
        )}

        {invoiceModalOrder && (
          <OrderInvoiceModal order={invoiceModalOrder} onClose={() => setInvoiceModalOrder(null)} />
        )}
      </div>
    </div>
  );
}
