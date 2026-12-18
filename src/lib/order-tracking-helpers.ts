import { getOrderStatusMeta, type UnifiedOrderStatus } from "./order-status";
import { normalizeArabic } from "./search";

export type TrackingStepKey = "received" | "confirmed" | "preparing" | "shipped" | "delivered";

export type TrackingStepState = "done" | "current" | "upcoming" | "cancelled";

export type TrackingStepItem = {
  key: TrackingStepKey;
  label: string;
  shortLabel: string;
  description: string;
  state: TrackingStepState;
};

export type TrackingTimelineState = {
  steps: TrackingStepItem[];
  activeIndex: number;
  progressPct: number;
  routeProgress: number;
  isCancelled: boolean;
  isReturned: boolean;
  isAttentionNeeded: boolean;
  isLiveActive: boolean;
  isDelivered: boolean;
  guidance: string;
};

const BASE_STEPS: readonly Omit<TrackingStepItem, "state">[] = [
  {
    key: "received",
    label: "استلام الطلب",
    shortLabel: "الاستلام",
    description: "تم تسجيل طلبك في النظام بنجاح",
  },
  {
    key: "confirmed",
    label: "تأكيد الطلب",
    shortLabel: "التأكيد",
    description: "تمت مراجعة البيانات وتأكيد الطلب",
  },
  {
    key: "preparing",
    label: "التجهيز والتغليف",
    shortLabel: "التجهيز",
    description: "جاري فحص وتغليف منتجاتك بعناية",
  },
  {
    key: "shipped",
    label: "خرج للتوصيل",
    shortLabel: "في الطريق",
    description: "الشحنة مع المندوب في طريقها إليك",
  },
  {
    key: "delivered",
    label: "تم التسليم",
    shortLabel: "التسليم",
    description: "وصلت شحنتك بنجاح، نتمنى لك تجربة رائعة",
  },
];

const STATUS_TO_STEP_INDEX: Record<UnifiedOrderStatus, number> = {
  new: 0,
  reviewing: 0,
  no_contact: 0,
  on_hold: 1,
  confirmed: 1,
  processing: 2,
  ready: 2,
  shipped: 3,
  delivered: 4,
  completed: 4,
  cancelled: -1,
  returned: -1,
};

/**
 * Maps any unified order status into a clear 5-step customer tracking timeline,
 * route animation ratio, exception flags, and actionable Arabic next-step guidance.
 */
export function getTrackingTimelineState(status?: string | null): TrackingTimelineState {
  const meta = getOrderStatusMeta(status);
  const key = meta.key;
  const isCancelled = key === "cancelled";
  const isReturned = key === "returned";
  const isTerminated = isCancelled || isReturned;
  const isAttentionNeeded = key === "no_contact" || key === "on_hold";
  const isDelivered = key === "delivered" || key === "completed";
  const isLiveActive = !isTerminated && !isDelivered;

  const activeIndex = STATUS_TO_STEP_INDEX[key] ?? 0;

  const steps: TrackingStepItem[] = BASE_STEPS.map((step, index) => {
    if (isTerminated) {
      return {
        ...step,
        state: index === 0 ? "cancelled" : "upcoming",
      };
    }
    if (isDelivered) {
      return { ...step, state: "done" };
    }
    if (index < activeIndex) {
      return { ...step, state: "done" };
    }
    if (index === activeIndex) {
      return { ...step, state: "current" };
    }
    return { ...step, state: "upcoming" };
  });

  const progressPct = isTerminated
    ? 0
    : isDelivered
      ? 100
      : Math.round((activeIndex / (BASE_STEPS.length - 1)) * 100);

  const routeProgress = isTerminated
    ? 0.06
    : isDelivered
      ? 0.95
      : key === "ready"
        ? 0.34
        : key === "shipped"
          ? 0.65
          : 0.08 + activeIndex * 0.14;

  let guidance = meta.statusText;
  if (key === "new" || key === "reviewing") {
    guidance = "فريقنا يراجع طلبك حالياً وسيتم تأكيده خلال وقت قصير.";
  } else if (key === "confirmed") {
    guidance = "تم تأكيد طلبك وجاري تحويله إلى قسم التجهيز والتغليف.";
  } else if (key === "processing") {
    guidance = "يتم حالياً فحص وتغليف منتجاتك بعناية فائقة قبل التسليم للمندوب.";
  } else if (key === "ready") {
    guidance = "شحنتك مغلفة وجاهزة وبانتظار استلامها من مندوب التوصيل.";
  } else if (key === "shipped") {
    guidance = "المندوب في طريقه إليك الآن — يُرجى إبقاء الجوال متاحاً لاستلام الشحنة.";
  } else if (isDelivered) {
    guidance = "تم تسليم شحنتك بنجاح. يمكنك تحميل الفاتورة الرسمية أو تقييم تجربتك في أي وقت.";
  } else if (key === "no_contact") {
    guidance = "حاولنا التواصل معك لتأكيد التوصيل ولم نتمكن من الوصول — راسلنا عبر واتساب لتأكيد الموعد.";
  } else if (key === "on_hold") {
    guidance = "الطلب معلّق مؤقتاً بانتظار تأكيد إضافي منك — تواصل معنا عبر واتساب لاستكمال الشحن فوراً.";
  } else if (isReturned) {
    guidance = "تم تسجيل هذا الطلب كمرتجع. للاستفسار عن الاستبدال أو الرصيد، راسلنا عبر واتساب.";
  } else if (isCancelled) {
    guidance = "تم إلغاء هذا الطلب. يمكنك إعادة الطلب في أي وقت من المتجر أو التواصل معنا للمساعدة.";
  }

  return {
    steps,
    activeIndex,
    progressPct,
    routeProgress,
    isCancelled,
    isReturned,
    isAttentionNeeded,
    isLiveActive,
    isDelivered,
    guidance,
  };
}

export type OrderHistoryTab = "all" | "active" | "delivered" | "cancelled";

export type FilterableOrderLike = {
  order_number: number;
  status: string;
  city?: string | null;
  items: { product_name: string }[];
};

/**
 * Classifies an order into a high-level customer history bucket.
 */
export function getOrderHistoryBucket(status?: string | null): Exclude<OrderHistoryTab, "all"> {
  const meta = getOrderStatusMeta(status);
  if (meta.stage === "delivered") return "delivered";
  if (meta.stage === "cancelled") return "cancelled";
  return "active";
}

/**
 * Filters a customer's order list by status tab and search query (order number, city, or product name).
 */
export function filterCustomerOrders<T extends FilterableOrderLike>(
  orders: readonly T[],
  options: { tab?: OrderHistoryTab; query?: string },
): T[] {
  const tab = options.tab ?? "all";
  const rawQuery = (options.query ?? "").trim();
  const normalizedQuery = normalizeArabic(rawQuery);
  const digitsOnly = rawQuery.replace(/\D/g, "");

  return orders.filter((order) => {
    if (tab !== "all" && getOrderHistoryBucket(order.status) !== tab) {
      return false;
    }
    if (!rawQuery) return true;

    if (digitsOnly && String(order.order_number).includes(digitsOnly)) {
      return true;
    }

    if (normalizedQuery) {
      if (order.city && normalizeArabic(order.city).includes(normalizedQuery)) {
        return true;
      }
      if (order.items.some((item) => normalizeArabic(item.product_name).includes(normalizedQuery))) {
        return true;
      }
    }

    return false;
  });
}

/**
 * Formats an ISO timestamp into a friendly Arabic relative phrase for live order tracking.
 */
export function formatRelativeArabicTime(isoDate?: string | null, nowMs = Date.now()): string {
  if (!isoDate) return "";
  const time = new Date(isoDate).getTime();
  if (!Number.isFinite(time)) return "";

  const diffSec = Math.max(0, Math.floor((nowMs - time) / 1000));
  if (diffSec < 60) return "الآن";

  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) {
    if (diffMin === 1) return "قبل دقيقة";
    if (diffMin === 2) return "قبل دقيقتين";
    return `قبل ${diffMin} دقيقة`;
  }

  const diffHours = Math.floor(diffMin / 60);
  if (diffHours < 24) {
    if (diffHours === 1) return "قبل ساعة";
    if (diffHours === 2) return "قبل ساعتين";
    return `قبل ${diffHours} ساعات`;
  }

  const diffDays = Math.floor(diffHours / 24);
  if (diffDays === 1) return "أمس";
  if (diffDays <= 6) return `قبل ${diffDays} أيام`;

  return new Date(time).toLocaleDateString("ar-EG", {
    year: "numeric",
    month: "short",
    day: "numeric",
  });
}

export type RecentTrackedOrderEntry = {
  order_number: number;
  phone: string;
  token?: string | undefined;
  status: string;
  updated_at: string;
};

/**
 * Prepends or updates a tracked order shortcut in local history, capped to `maxItems`.
 */
export function upsertRecentTrackedOrder(
  list: readonly RecentTrackedOrderEntry[],
  entry: RecentTrackedOrderEntry,
  maxItems = 4,
): RecentTrackedOrderEntry[] {
  const withoutSame = list.filter((item) => item.order_number !== entry.order_number);
  return [entry, ...withoutSame].slice(0, Math.max(1, maxItems));
}

const PRE_SHIPMENT_STATUSES: ReadonlySet<UnifiedOrderStatus> = new Set<UnifiedOrderStatus>([
  "new",
  "reviewing",
  "confirmed",
  "processing",
  "ready",
  "on_hold",
  "no_contact",
]);

/**
 * Delivery notes may only be updated before the shipment leaves with the courier.
 */
export function canEditDeliveryNote(status?: string | null): boolean {
  const meta = getOrderStatusMeta(status);
  return PRE_SHIPMENT_STATUSES.has(meta.key);
}

/**
 * Builds a safe, 1-tap direct tracking URL for WhatsApp/SMS notifications.
 * Rejects non-HTTP(S) origins so untrusted inputs cannot inject javascript: or data: links.
 */
export function buildOrderTrackingUrl(params: {
  origin?: string | null | undefined;
  orderNumber?: number | string | null | undefined;
  phone?: string | null | undefined;
  token?: string | null | undefined;
}): string {
  const rawOrigin = (params.origin ?? "").trim();
  const orderNum = params.orderNumber != null ? String(params.orderNumber).replace(/\D/g, "") : "";
  if (!rawOrigin || !orderNum) return "";

  let parsedOrigin: URL;
  try {
    parsedOrigin = new URL(rawOrigin);
  } catch {
    return "";
  }
  if (parsedOrigin.protocol !== "https:" && parsedOrigin.protocol !== "http:") {
    return "";
  }

  const url = new URL("/orders", parsedOrigin.origin);
  url.searchParams.set("order", orderNum);
  const cleanPhone = (params.phone ?? "").trim();
  if (cleanPhone) url.searchParams.set("phone", cleanPhone);
  const cleanToken = (params.token ?? "").trim();
  if (cleanToken && /^[0-9a-f]{8,64}$/i.test(cleanToken)) {
    url.searchParams.set("t", cleanToken);
  }
  return url.toString();
}

export type OrderActivitySource = "created" | "status_change" | "notification" | "updated";

export type OrderActivityEvent = {
  status: UnifiedOrderStatus;
  label: string;
  timestamp: string;
  source: OrderActivitySource;
};

const WA_TEMPLATE_TO_STATUS: Record<string, UnifiedOrderStatus> = {
  confirm: "confirmed",
  auto_confirm: "confirmed",
  processing: "processing",
  auto_processing: "processing",
  shipped: "shipped",
  auto_shipped: "shipped",
  delivered: "delivered",
  auto_delivered: "delivered",
  no_contact: "no_contact",
};

const STATUS_TO_STEP_KEY: Partial<Record<UnifiedOrderStatus, TrackingStepKey>> = {
  new: "received",
  reviewing: "received",
  confirmed: "confirmed",
  processing: "preparing",
  ready: "preparing",
  shipped: "shipped",
  delivered: "delivered",
  completed: "delivered",
};

/**
 * Merges real order creation, admin audit transitions, and WhatsApp notification logs
 * into a chronological, deduplicated customer-safe activity log.
 */
export function buildOrderActivityLog(input: {
  createdAt?: string | null;
  updatedAt?: string | null;
  currentStatus?: string | null;
  auditEvents?: readonly { status: string; timestamp: string }[];
  waEvents?: readonly { template?: string | null; timestamp: string }[];
}): OrderActivityEvent[] {
  const candidates: OrderActivityEvent[] = [];

  if (input.createdAt && Number.isFinite(new Date(input.createdAt).getTime())) {
    candidates.push({
      status: "new",
      label: "تم استلام الطلب وتسجيله في النظام",
      timestamp: input.createdAt,
      source: "created",
    });
  }

  for (const ev of input.auditEvents ?? []) {
    if (!ev.timestamp || !Number.isFinite(new Date(ev.timestamp).getTime())) continue;
    const meta = getOrderStatusMeta(ev.status);
    candidates.push({
      status: meta.key,
      label: meta.customerLabel,
      timestamp: ev.timestamp,
      source: "status_change",
    });
  }

  for (const wa of input.waEvents ?? []) {
    if (!wa.template || !wa.timestamp || !Number.isFinite(new Date(wa.timestamp).getTime())) continue;
    const mapped = WA_TEMPLATE_TO_STATUS[wa.template];
    if (!mapped) continue;
    const meta = getOrderStatusMeta(mapped);
    candidates.push({
      status: mapped,
      label: meta.customerLabel,
      timestamp: wa.timestamp,
      source: "notification",
    });
  }

  const currentMeta = getOrderStatusMeta(input.currentStatus);
  const hasCurrentStatus = candidates.some((c) => c.status === currentMeta.key);
  if (!hasCurrentStatus && currentMeta.key !== "new") {
    const fallbackTime = input.updatedAt || input.createdAt;
    if (fallbackTime && Number.isFinite(new Date(fallbackTime).getTime())) {
      candidates.push({
        status: currentMeta.key,
        label: currentMeta.customerLabel,
        timestamp: fallbackTime,
        source: "updated",
      });
    }
  }

  // Sort chronologically (oldest first)
  candidates.sort((a, b) => new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime());

  // Deduplicate repeated entries for the same status (preferring explicit status_change > created > notification > updated)
  const priority: Record<OrderActivitySource, number> = {
    created: 4,
    status_change: 3,
    notification: 2,
    updated: 1,
  };
  const deduped: OrderActivityEvent[] = [];
  for (const ev of candidates) {
    const prev = deduped[deduped.length - 1];
    if (prev && prev.status === ev.status) {
      if (priority[ev.source] > priority[prev.source]) {
        deduped[deduped.length - 1] = ev;
      }
      continue;
    }
    const existingIdx = deduped.findIndex((item) => item.status === ev.status);
    if (existingIdx !== -1) {
      const existing = deduped[existingIdx]!;
      if (priority[ev.source] > priority[existing.source]) {
        deduped[existingIdx] = ev;
      }
      continue;
    }
    deduped.push(ev);
  }

  return deduped;
}

/**
 * Maps verified activity events onto the 5 visual timeline steps so each completed
 * or active step can display its exact recorded timestamp.
 */
export function mapEventsToStepTimestamps(
  events: readonly OrderActivityEvent[],
): Partial<Record<TrackingStepKey, string>> {
  const result: Partial<Record<TrackingStepKey, string>> = {};
  for (const ev of events) {
    const stepKey = STATUS_TO_STEP_KEY[ev.status];
    if (!stepKey) continue;
    if (!result[stepKey]) {
      result[stepKey] = ev.timestamp;
    }
  }
  return result;
}

/**
 * Concise Arabic date/time formatting for timeline milestones (e.g. "8 ديسمبر · 09:15 م").
 */
export function formatShortArabicDateTime(isoDate?: string | null): string {
  if (!isoDate) return "";
  const d = new Date(isoDate);
  if (!Number.isFinite(d.getTime())) return "";
  const datePart = d.toLocaleDateString("ar-EG", { month: "short", day: "numeric" });
  const timePart = d.toLocaleTimeString("ar-EG", { hour: "2-digit", minute: "2-digit" });
  return `${datePart} · ${timePart}`;
}

