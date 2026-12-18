export type UnifiedOrderStatus =
  | "new"
  | "reviewing"
  | "confirmed"
  | "processing"
  | "ready"
  | "shipped"
  | "delivered"
  | "completed"
  | "cancelled"
  | "returned"
  | "no_contact"
  | "on_hold";

export type TrackingStage = "preparing" | "transit" | "delivered" | "cancelled";

export type OrderStatusMeta = {
  key: UnifiedOrderStatus;
  label: string;
  customerLabel: string;
  statusText: string;
  eta: string;
  step: number;
  stage: TrackingStage;
  /** Accessible badge classes supporting both light and dark themes. */
  badgeClass: string;
  /** Dot accent color for subtle inline status indicators. */
  dotClass: string;
};

export const ORDER_STATUS_META: Record<UnifiedOrderStatus, OrderStatusMeta> = {
  new: {
    key: "new",
    label: "جديد",
    customerLabel: "قيد المراجعة",
    statusText: "تم استلام طلبك وبانتظار التأكيد",
    eta: "خلال 24 – 48 ساعة",
    step: 0,
    stage: "preparing",
    badgeClass:
      "border border-sky-500/25 bg-sky-500/10 text-sky-700 dark:border-sky-400/30 dark:bg-sky-400/15 dark:text-sky-300",
    dotClass: "bg-sky-500",
  },
  reviewing: {
    key: "reviewing",
    label: "قيد المراجعة",
    customerLabel: "قيد المراجعة",
    statusText: "يتم تدقيق بيانات الطلب والتواصل معك",
    eta: "خلال 24 – 48 ساعة",
    step: 0,
    stage: "preparing",
    badgeClass:
      "border border-amber-500/25 bg-amber-500/10 text-amber-800 dark:border-amber-400/30 dark:bg-amber-400/15 dark:text-amber-300",
    dotClass: "bg-amber-500",
  },
  confirmed: {
    key: "confirmed",
    label: "تم التأكيد",
    customerLabel: "تم التأكيد",
    statusText: "تم تأكيد طلبك وجاري إدراجه للتجهيز",
    eta: "خلال 24 – 48 ساعة",
    step: 1,
    stage: "preparing",
    badgeClass:
      "border border-indigo-500/25 bg-indigo-500/10 text-indigo-700 dark:border-indigo-400/30 dark:bg-indigo-400/15 dark:text-indigo-300",
    dotClass: "bg-indigo-500",
  },
  processing: {
    key: "processing",
    label: "قيد التجهيز",
    customerLabel: "قيد التجهيز",
    statusText: "جاري تغليف وتجهيز منتجاتك الفاخرة بعناية",
    eta: "خلال 24 – 48 ساعة",
    step: 1,
    stage: "preparing",
    badgeClass:
      "border border-violet-500/25 bg-violet-500/10 text-violet-700 dark:border-violet-400/30 dark:bg-violet-400/15 dark:text-violet-300",
    dotClass: "bg-violet-500",
  },
  ready: {
    key: "ready",
    label: "جاهز للشحن",
    customerLabel: "جاهز للتسليم",
    statusText: "الشحنة جاهزة وبانتظار مندوب التوصيل",
    eta: "خلال 24 ساعة",
    step: 1,
    stage: "preparing",
    badgeClass:
      "border border-teal-500/25 bg-teal-500/10 text-teal-700 dark:border-teal-400/30 dark:bg-teal-400/15 dark:text-teal-300",
    dotClass: "bg-teal-500",
  },
  shipped: {
    key: "shipped",
    label: "تم الشحن",
    customerLabel: "خارج للتوصيل",
    statusText: "جاري توصيل طلبك الآن حتى باب منزلك",
    eta: "خلال 30 – 45 دقيقة تقريباً",
    step: 2,
    stage: "transit",
    badgeClass:
      "border border-primary/30 bg-primary/12 text-primary dark:border-primary/40 dark:bg-primary/20 dark:text-primary",
    dotClass: "bg-primary",
  },
  delivered: {
    key: "delivered",
    label: "تم التسليم",
    customerLabel: "تم التسليم",
    statusText: "تم تسليم طلبك بنجاح. شكراً لثقتكم!",
    eta: "تم التوصيل",
    step: 3,
    stage: "delivered",
    badgeClass:
      "border border-emerald-500/25 bg-emerald-500/10 text-emerald-700 dark:border-emerald-400/30 dark:bg-emerald-400/15 dark:text-emerald-300",
    dotClass: "bg-emerald-500",
  },
  completed: {
    key: "completed",
    label: "مكتمل",
    customerLabel: "مكتمل بنجاح",
    statusText: "اكتمل الطلب وسداد قيمته بالكامل",
    eta: "تم التوصيل",
    step: 3,
    stage: "delivered",
    badgeClass:
      "border border-emerald-500/30 bg-emerald-500/15 text-emerald-800 dark:border-emerald-400/35 dark:bg-emerald-400/20 dark:text-emerald-200",
    dotClass: "bg-emerald-600 dark:bg-emerald-400",
  },
  cancelled: {
    key: "cancelled",
    label: "ملغي",
    customerLabel: "تم الإلغاء",
    statusText: "تم إلغاء هذا الطلب",
    eta: "ملغي",
    step: -1,
    stage: "cancelled",
    badgeClass:
      "border border-rose-500/25 bg-rose-500/10 text-rose-700 dark:border-rose-400/30 dark:bg-rose-400/15 dark:text-rose-300",
    dotClass: "bg-rose-500",
  },
  returned: {
    key: "returned",
    label: "مرتجع",
    customerLabel: "مرتجع",
    statusText: "تم تسجيل هذا الطلب كمرتجع",
    eta: "مرتجع",
    step: -1,
    stage: "cancelled",
    badgeClass:
      "border border-orange-500/25 bg-orange-500/10 text-orange-700 dark:border-orange-400/30 dark:bg-orange-400/15 dark:text-orange-300",
    dotClass: "bg-orange-500",
  },
  no_contact: {
    key: "no_contact",
    label: "فشل التواصل",
    customerLabel: "تعذر التواصل",
    statusText: "تعذر الوصول إليك، يرجى مراسلتنا واتساب",
    eta: "بانتظار الرد",
    step: 0,
    stage: "preparing",
    badgeClass:
      "border border-border bg-muted text-muted-foreground",
    dotClass: "bg-muted-foreground",
  },
  on_hold: {
    key: "on_hold",
    label: "معلّق",
    customerLabel: "معلّق مؤقتاً",
    statusText: "الطلب معلق بانتظار تأكيد إضافي",
    eta: "بانتظار التأكيد",
    step: 0,
    stage: "preparing",
    badgeClass:
      "border border-yellow-500/30 bg-yellow-500/10 text-yellow-800 dark:border-yellow-400/30 dark:bg-yellow-400/15 dark:text-yellow-300",
    dotClass: "bg-yellow-500",
  },
};

export const PAYMENT_STATUS_META: Record<
  string,
  { label: string; badgeClass: string }
> = {
  unpaid: {
    label: "غير مدفوع",
    badgeClass: "border border-border bg-secondary/70 text-muted-foreground",
  },
  pending: {
    label: "بانتظار المراجعة",
    badgeClass:
      "border border-amber-500/25 bg-amber-500/10 text-amber-800 dark:border-amber-400/30 dark:bg-amber-400/15 dark:text-amber-300",
  },
  paid: {
    label: "مدفوع",
    badgeClass:
      "border border-emerald-500/25 bg-emerald-500/10 text-emerald-700 dark:border-emerald-400/30 dark:bg-emerald-400/15 dark:text-emerald-300",
  },
  refunded: {
    label: "مسترجع",
    badgeClass:
      "border border-sky-500/25 bg-sky-500/10 text-sky-700 dark:border-sky-400/30 dark:bg-sky-400/15 dark:text-sky-300",
  },
  failed: {
    label: "مرفوض",
    badgeClass:
      "border border-rose-500/25 bg-rose-500/10 text-rose-700 dark:border-rose-400/30 dark:bg-rose-400/15 dark:text-rose-300",
  },
};

export function getOrderStatusMeta(status?: string | null): OrderStatusMeta {
  if (status && status in ORDER_STATUS_META) {
    return ORDER_STATUS_META[status as UnifiedOrderStatus];
  }
  return {
    key: "new",
    label: status || "قيد المراجعة",
    customerLabel: status || "قيد المراجعة",
    statusText: "يتم معالجة الطلب حالياً",
    eta: "خلال 24 – 48 ساعة",
    step: 0,
    stage: "preparing",
    badgeClass: "border border-border bg-secondary text-muted-foreground",
    dotClass: "bg-muted-foreground",
  };
}

export function getPaymentStatusMeta(paymentStatus?: string | null): {
  label: string;
  badgeClass: string;
} {
  const key = paymentStatus || "unpaid";
  return (
    PAYMENT_STATUS_META[key] ?? {
      label: key,
      badgeClass: "border border-border bg-secondary text-muted-foreground",
    }
  );
}
