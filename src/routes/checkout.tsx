import { useEffect, useMemo, useRef, useState } from "react";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { z } from "zod";
import { useCart } from "@/lib/cart";
import { useCurrency } from "@/lib/currency";
import { captureMetaAttribution, trackMetaInitiateCheckout, trackMetaPurchase } from "@/lib/meta/pixel";
import { placeOrder } from "@/lib/orders.functions";
import { uploadReceipt } from "@/lib/receipt.functions";
import { compressToDataUrl } from "@/lib/image-compress";
import { usePaymentMethods } from "@/lib/payments";
import { SmartImage } from "@/components/SmartImage";
import { buildWhatsappMessage, whatsappLink } from "@/lib/whatsapp";
import { openSafeExternalUrl } from "@/lib/safe-external";
import { useSettings } from "@/lib/store";
import { YEMEN_GOVERNORATES, deliveryNote, districtsFor } from "@/lib/yemen";
import { feeForCity, useDeliveryZones } from "@/lib/delivery";
import { checkCoupon, type CouponCheck } from "@/lib/coupons.functions";
import { supabase } from "@/integrations/supabase/client";
import {
  defaultAddress,
  useCustomerProfile,
  useSessionUser,
  type SavedAddress,
} from "@/lib/account";
import { LocationPicker } from "@/components/LocationPicker";
import { OrderInvoiceModal, type OrderInvoiceData } from "@/components/OrderInvoiceModal";
import { FreeShippingBar, DEFAULT_FREE_SHIPPING_THRESHOLD } from "@/components/FreeShippingBar";
import { PhoneCountryInput } from "@/components/PhoneCountryInput";
import {
  detectPhoneCountry,
  formatPhoneDisplay,
  validateYemenSaudiPhone,
  type PhoneCountryCode,
} from "@/lib/phone-country";
import {
  ArrowLeft,
  Banknote,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Copy,
  FileText,
  Home,
  Landmark,
  MapPin,
  MessageCircle,
  Pencil,
  ShieldCheck,
  ShoppingBag,
  Tag,
  Truck,
  Upload,
  User,
  Wallet,
} from "lucide-react";

const DRAFT_KEY = "ehab_checkout_draft";
const DEFAULT_CITY = "أمانة العاصمة (صنعاء)";

const title = "إتمام الطلب | مفتاح الجمال";
const description = "أدخل بياناتك لإتمام الطلب وإرساله مباشرة عبر واتساب.";

type CheckoutSearchParams = {
  coupon?: string | undefined;
};

export const Route = createFileRoute("/checkout")({
  ssr: false,
  validateSearch: (search: Record<string, unknown>): CheckoutSearchParams => ({
    coupon: typeof search["coupon"] === "string" ? search["coupon"] : undefined,
  }),
  head: () => ({
    meta: [
      { title },
      { name: "description", content: description },
      { property: "og:title", content: title },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
      { property: "og:description", content: description },
      { property: "og:url", content: "https://ehabstore.com/checkout" },
      { name: "robots", content: "noindex" },
    ],
    links: [{ rel: "canonical", href: "https://ehabstore.com/checkout" }],
  }),
  component: CheckoutPage,
});

function Field({
  icon: Icon,
  children,
  error,
  label,
  required,
}: {
  icon: typeof User;
  children: React.ReactNode;
  error?: string | undefined;
  label: string;
  required?: boolean | undefined;
}) {
  return (
    <div>
      <label className="mb-1.5 block text-xs font-bold text-foreground">
        {label}
        {required && <span className="ms-0.5 text-primary">*</span>}
      </label>
      <div className="relative">
        <Icon className="pointer-events-none absolute start-4 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
        {children}
      </div>
      {error && (
        <p role="alert" className="mt-1.5 text-xs font-bold text-destructive">
          {error}
        </p>
      )}
    </div>
  );
}

const formSchema = z.object({
  name: z.string().trim().min(2, "اكتب اسمك الكامل (حرفين على الأقل)").max(80),
  city: z.string().trim().min(2, "اختر المحافظة").max(60),
  district: z.string().trim().max(60).optional(),
  address: z.string().trim().min(5, "اكتب العنوان بالتفصيل (5 أحرف على الأقل)").max(200),
  notes: z.string().trim().max(400).optional(),
});

function normalizeGovernorate(city?: string | null): string {
  if (!city) return DEFAULT_CITY;
  const trimmed = city.trim();
  if (!trimmed) return DEFAULT_CITY;
  const found = YEMEN_GOVERNORATES.find((g) => g === trimmed || g.startsWith(trimmed));
  return found ?? trimmed;
}

function CheckoutPage() {
  const { userId } = useSessionUser();
  const { data: profile } = useCustomerProfile(userId);
  const { items, clear } = useCart();
  const { code, unitFor, symbol, rate: currencyRate } = useCurrency();
  const fmt = (n: number) =>
    `${Number(n || 0).toLocaleString("ar-EG", { maximumFractionDigits: 2 })} ${symbol}`;

  const totalCount = items.reduce((s, i) => s + i.quantity, 0);
  const subtotal = items.reduce((s, i) => s + unitFor(i.id, i.price) * i.quantity, 0);

  const navigate = useNavigate();
  const submitOrder = useServerFn(placeOrder);
  const sendReceipt = useServerFn(uploadReceipt);
  const [receiptSession] = useState(() => crypto.randomUUID());
  const { data: methods = [] } = usePaymentMethods();

  const [adsConsent, setAdsConsent] = useState(false);
  const [methodId, setMethodId] = useState<string>("");
  const [copiedAccount, setCopiedAccount] = useState(false);
  const [receipt, setReceipt] = useState<{ file: File; preview: string } | null>(null);
  const [mobileSummaryOpen, setMobileSummaryOpen] = useState(false);
  const [phoneCountry, setPhoneCountry] = useState<PhoneCountryCode>("YE");

  const [form, setForm] = useState({
    name: "",
    phone: "",
    city: DEFAULT_CITY,
    district: "",
    address: "",
    notes: "",
  });

  const submitLock = useRef(false);
  const draftLoaded = useRef(false);

  // استرجاع مسودة بيانات العميل المحفوظة على الجهاز
  useEffect(() => {
    try {
      const raw = localStorage.getItem(DRAFT_KEY);
      if (raw) {
        const d = JSON.parse(raw) as Partial<typeof form>;
        const nextPhone = d.phone || "";
        if (nextPhone) setPhoneCountry(detectPhoneCountry(nextPhone, "YE"));
        setForm((f) => ({
          ...f,
          name: f.name || d.name || "",
          phone: f.phone || nextPhone,
          city: normalizeGovernorate(d.city || f.city),
          district: f.district || d.district || "",
          address: f.address || d.address || "",
          notes: f.notes || d.notes || "",
        }));
      }
    } catch {
      /* ignore */
    }
    draftLoaded.current = true;
  }, []);

  useEffect(() => {
    if (!draftLoaded.current) return;
    try {
      localStorage.setItem(DRAFT_KEY, JSON.stringify(form));
    } catch {
      /* ignore */
    }
  }, [form]);

  const [confirmedOrder, setConfirmedOrder] = useState<
    (OrderInvoiceData & { trackingToken?: string | null }) | null
  >(null);
  const [isInvoiceModalOpen, setIsInvoiceModalOpen] = useState(false);
  const [step, setStep] = useState(1);
  const [waOrderLink, setWaOrderLink] = useState<string>("");

  // تسجيل السلة المتروكة تلقائياً بعد توقف العميل عن الكتابة عند توفر الاسم والهاتف والمنتجات
  useEffect(() => {
    if (confirmedOrder || items.length === 0) return;
    const trimmedName = form.name.trim();
    const phoneCheck = validateYemenSaudiPhone(form.phone, phoneCountry);
    if (trimmedName.length < 2 || !phoneCheck.ok) return;

    const timer = window.setTimeout(() => {
      void import("@/lib/abandoned-carts.functions")
        .then(({ captureAbandonedCart }) =>
          captureAbandonedCart({
            data: {
              sessionId: receiptSession,
              customerName: trimmedName,
              phone: phoneCheck.e164,
              city: form.city || null,
              total: subtotal,
              items: items.map((i) => ({
                id: i.id,
                name: i.name,
                price: unitFor(i.id, i.price),
                quantity: i.quantity,
                image: i.image ?? null,
                sku: i.sku ?? null,
              })),
            },
          }),
        )
        .catch(() => {
          /* ignore non-critical abandoned cart capture errors */
        });
    }, 2500);

    return () => window.clearTimeout(timer);
  }, [
    confirmedOrder,
    form.city,
    form.name,
    form.phone,
    items,
    phoneCountry,
    receiptSession,
    subtotal,
    unitFor,
  ]);

  const [coords, setCoords] = useState<{ latitude: number | null; longitude: number | null }>({
    latitude: null,
    longitude: null,
  });

  // تعبئة تلقائية من الملف الشخصي والعنوان الافتراضي
  useEffect(() => {
    if (!profile) return;
    const addr = defaultAddress(profile);
    if (profile.phone) {
      setPhoneCountry((prev) => (form.phone ? prev : detectPhoneCountry(profile.phone, prev)));
    }
    setForm((f) => ({
      ...f,
      name: f.name || profile.full_name || "",
      phone: f.phone || profile.phone || "",
      city: normalizeGovernorate(
        (f.city && f.city !== DEFAULT_CITY ? f.city : "") ||
          addr?.city ||
          profile.governorate ||
          f.city,
      ),
      district: f.district || addr?.district || profile.district || "",
      address: f.address || addr?.address || profile.address || "",
    }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [profile]);

  // تتبع حدث بدء إتمام الطلب في Meta Pixel
  useEffect(() => {
    if (items.length > 0) {
      try {
        void trackMetaInitiateCheckout(
          items.map((i) => ({
            id: i.id,
            name: i.name,
            price: i.price,
            quantity: i.quantity,
            sku: i.sku,
          })),
          subtotal,
          symbol || "SAR",
          { phone: form.phone || undefined },
        );
      } catch {
        /* ignore tracking errors */
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const searchParams = Route.useSearch();
  const [coupon, setCoupon] = useState(searchParams.coupon || "");
  const [couponState, setCouponState] = useState<CouponCheck | null>(null);
  const [couponBusy, setCouponBusy] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  const [payMode, setPayMode] = useState<"cod" | "other">("cod");
  const [payType, setPayType] = useState<"cod" | "bank" | "wallet">("cod");
  const { data: storeSettings } = useSettings();
  const st = storeSettings as unknown as {
    free_shipping_threshold?: number;
    wa_include_location?: boolean;
  } | null;
  const freeThreshold = Number(st?.free_shipping_threshold) || DEFAULT_FREE_SHIPPING_THRESHOLD;
  const includeLocation = st?.wa_include_location !== false;
  const districts = districtsFor(form.city);
  const { data: zones = [] } = useDeliveryZones();
  const rawDeliveryFee = form.city ? feeForCity(zones, form.city) : 0;

  // التحقق التلقائي عند دخول المتجر عبر كود إحالة أو رابط يحمل كود كوبون
  useEffect(() => {
    let codeToUse = searchParams.coupon?.trim().toUpperCase();

    if (!codeToUse && typeof window !== "undefined") {
      const stored = localStorage.getItem("ehab_referred_by");
      if (stored && stored.trim()) {
        codeToUse = stored.trim().toUpperCase();
      }
    }

    if (codeToUse) {
      setCoupon(codeToUse);
      setCouponBusy(true);
      checkCoupon({ data: { code: codeToUse, subtotal: subtotal / (currencyRate || 1) } })
        .then((res) => {
          setCouponState(res);
          if (res.ok) toast.success(res.message);
        })
        .catch(() => setCouponState({ ok: false, message: "تعذّر التحقق من الكود" }))
        .finally(() => setCouponBusy(false));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchParams.coupon]);

  const savedAddresses = useMemo(() => profile?.addresses ?? [], [profile?.addresses]);

  const applyCoupon = async () => {
    if (couponBusy || coupon.trim().length < 2) return;
    setCouponBusy(true);
    try {
      const res = await checkCoupon({
        data: { code: coupon.trim().toUpperCase(), subtotal: subtotal / (currencyRate || 1) },
      });
      setCouponState(res);
      if (res.ok) toast.success(res.message);
    } catch {
      setCouponState({ ok: false, message: "تعذّر التحقق من الكود" });
    } finally {
      setCouponBusy(false);
    }
  };

  const discountAmount =
    couponState?.ok && couponState.discountValue
      ? couponState.discountType === "percent"
        ? Math.round((subtotal * couponState.discountValue) / 100)
        : Math.min(subtotal, Math.round(couponState.discountValue * (currencyRate || 1)))
      : 0;

  // يطابق الخادم: الحد يُحسب على الصافي بعد الخصم وبعملة الطلب
  const freeThresholdLocal = freeThreshold * (currencyRate || 1);
  const isFreeDeliveryQualified = subtotal - discountAmount >= freeThresholdLocal;
  const deliveryFee = isFreeDeliveryQualified ? 0 : rawDeliveryFee;
  const total = Math.max(0, subtotal - discountAmount) + deliveryFee;

  if (confirmedOrder) {
    return (
      <div className="mx-auto max-w-2xl px-4 py-12 text-center md:py-16">
        <div className="rounded-3xl border border-border bg-card p-7 shadow-soft md:p-10">
          <div className="mx-auto mb-4 flex h-16 w-16 items-center justify-center rounded-full bg-emerald-500/12 text-emerald-600 dark:text-emerald-400">
            <CheckCircle2 className="h-9 w-9" />
          </div>
          <h1 className="font-display text-2xl font-black text-foreground md:text-3xl">
            تم إرسال طلبك بنجاح
          </h1>
          <p className="mt-2 text-sm text-muted-foreground">
            رقم الطلب الخاص بك:{" "}
            <span className="font-mono text-base font-extrabold tabular-nums text-primary">
              #{confirmedOrder.order_number}
            </span>
          </p>
          <p className="mt-1.5 text-xs text-muted-foreground">
            سيتم التواصل معك على الرقم{" "}
            <span dir="ltr" className="font-bold tabular-nums text-foreground">
              {formatPhoneDisplay(confirmedOrder.phone)}
            </span>{" "}
            لتأكيد التجهيز والتوصيل.
          </p>

          <div className="mt-6 rounded-2xl border border-border/80 bg-secondary/40 p-4 text-xs">
            <div className="flex items-center justify-between">
              <span className="text-muted-foreground">الوجهة</span>
              <span className="font-bold text-foreground">
                {confirmedOrder.city}
                {confirmedOrder.district ? ` · ${confirmedOrder.district}` : ""}
              </span>
            </div>
            <div className="mt-2 flex items-center justify-between border-t border-border/60 pt-2">
              <span className="font-bold text-foreground">الإجمالي النهائي</span>
              <span className="font-display text-base font-black tabular-nums text-primary">
                {Number(confirmedOrder.total).toLocaleString("ar-EG")}{" "}
                {confirmedOrder.currency_label}
              </span>
            </div>
          </div>

          <div className="mt-7 flex flex-col gap-3 sm:flex-row sm:justify-center">
            <Link
              to="/orders"
              search={{
                order: String(confirmedOrder.order_number),
                phone: confirmedOrder.phone || undefined,
                t: confirmedOrder.trackingToken || undefined,
              }}
              className="inline-flex items-center justify-center gap-2 rounded-2xl gradient-gold px-6 py-3.5 text-sm font-extrabold text-primary-foreground shadow-soft transition-all hover:opacity-95 active:scale-[0.98]"
            >
              <Truck className="h-4 w-4" />
              <span>تتبع الطلب الآن</span>
            </Link>

            <button
              type="button"
              onClick={() => setIsInvoiceModalOpen(true)}
              className="inline-flex items-center justify-center gap-2 rounded-2xl border border-primary/35 bg-secondary/80 px-6 py-3.5 text-sm font-extrabold text-foreground transition-all hover:border-primary hover:bg-secondary active:scale-[0.98]"
            >
              <FileText className="h-4 w-4 text-primary" />
              <span>الفاتورة (PDF)</span>
            </button>

            {waOrderLink && (
              <a
                href={waOrderLink}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center justify-center gap-2 rounded-2xl bg-emerald-600 px-6 py-3.5 text-sm font-extrabold text-white shadow-soft transition-all hover:bg-emerald-700 active:scale-[0.98]"
              >
                <MessageCircle className="h-4 w-4" />
                <span>محادثة واتساب</span>
              </a>
            )}
          </div>

          <div className="mt-7 border-t border-border/70 pt-5">
            <Link
              to="/products"
              className="inline-flex items-center gap-2 text-xs font-bold text-primary hover:underline"
            >
              <span>متابعة التسوق في المتجر</span>
              <ArrowLeft className="h-3.5 w-3.5" />
            </Link>
          </div>
        </div>

        {isInvoiceModalOpen && (
          <OrderInvoiceModal
            order={confirmedOrder}
            onClose={() => setIsInvoiceModalOpen(false)}
          />
        )}
      </div>
    );
  }

  if (items.length === 0) {
    return (
      <div className="mx-auto max-w-lg px-4 py-20 text-center">
        <div className="rounded-3xl border border-border/85 bg-card p-8 shadow-soft">
          <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-2xl bg-secondary text-primary">
            <ShoppingBag className="h-8 w-8" />
          </div>
          <h1 className="mt-5 font-display text-2xl font-extrabold text-foreground">
            لا توجد منتجات في السلة
          </h1>
          <p className="mt-2 text-sm text-muted-foreground">
            أضف منتجاتك المفضلة إلى السلة أولاً للمتابعة إلى صفحة إتمام الطلب.
          </p>
          <Link
            to="/products"
            className="mt-6 inline-flex items-center gap-2 rounded-2xl gradient-gold px-7 py-3 text-sm font-extrabold text-primary-foreground shadow-soft"
          >
            <span>تصفح المنتجات</span>
            <ArrowLeft className="h-4 w-4" />
          </Link>
        </div>
      </div>
    );
  }

  const STEP_FIELDS: Record<number, string[]> = { 1: ["name", "phone"], 2: ["city", "address"] };

  const validateFields = (keys: string[]) => {
    const parsed = formSchema.safeParse(form);
    const map: Record<string, string> = {};
    if (!parsed.success) {
      parsed.error.issues.forEach((issue) => {
        const key = String(issue.path[0]);
        if (keys.includes(key)) map[key] = issue.message;
      });
    }
    if (keys.includes("phone")) {
      const checkedPhone = validateYemenSaudiPhone(form.phone, phoneCountry);
      if (!checkedPhone.ok) {
        map["phone"] = checkedPhone.error;
      }
    }
    setErrors(map);
    return map;
  };

  const nextStep = () => {
    const stepFields = STEP_FIELDS[step];
    if (stepFields) {
      const errs = validateFields(stepFields);
      if (Object.keys(errs).length > 0) return;
    }
    setStep((s) => Math.min(4, s + 1));
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const placeNow = async () => {
    if (submitLock.current) return;
    const allErrors = validateFields(["name", "phone", "city", "address"]);
    if (Object.keys(allErrors).length > 0) {
      if (allErrors["name"] || allErrors["phone"]) setStep(1);
      else setStep(2);
      return;
    }

    const parsed = formSchema.safeParse(form);
    const phoneCheck = validateYemenSaudiPhone(form.phone, phoneCountry);
    if (!parsed.success || !phoneCheck.ok) return;

    const normalizedPhone = phoneCheck.e164;

    submitLock.current = true;
    setErrors({});
    setSaving(true);
    try {
      const method = methods.find((m) => m.id === methodId) ?? null;
      let receiptPath: string | null = null;
      if (receipt && payMode !== "cod") {
        const dataUrl = await compressToDataUrl(receipt.file, { maxSize: 1400, quality: 0.8 });
        const res = await sendReceipt({ data: { dataUrl, sessionToken: receiptSession } });
        receiptPath = res.path;
      }

      const placed = await submitOrder({
        data: {
          name: parsed.data.name,
          phone: normalizedPhone,
          city: parsed.data.city,
          district: parsed.data.district ?? null,
          address: parsed.data.address,
          notes: parsed.data.notes ?? null,
          currency: code,
          paymentMethod: method?.name ?? (payMode === "cod" ? "الدفع عند الاستلام" : null),
          receiptUrl: receiptPath,
          advertisingConsent: adsConsent,
          ...(adsConsent ? { metaAttribution: captureMetaAttribution() } : {}),
          couponCode: coupon.trim() ? coupon.trim().toUpperCase() : null,
          influencerCode:
            couponState?.kind === "influencer"
              ? couponState.code
              : typeof window !== "undefined"
                ? localStorage.getItem("ehab_referred_by")
                : null,
          latitude: coords.latitude,
          longitude: coords.longitude,
          items: items.map((i) => ({
            id: i.id,
            quantity: i.quantity,
            colorValueId: i.colorValueId ?? null,
            sizeValueId: i.sizeValueId ?? null,
          })),
        },
      });

      const orderTrackingUrl = placed.orderNumber
        ? `${window.location.origin}/orders?order=${placed.orderNumber}&phone=${encodeURIComponent(normalizedPhone)}${placed.trackingToken ? `&t=${placed.trackingToken}` : ""}`
        : null;
      const storeCartUrl = `${window.location.origin}/cart`;

      const message = buildWhatsappMessage({
        storeName: placed.storeName,
        orderNumber: placed.orderNumber,
        subtotal: placed.subtotal,
        deliveryFee: placed.deliveryFee,
        discount: placed.discount,
        couponCode: placed.couponCode,
        pointsEarned: placed.pointsEarned,
        deliveryNote: deliveryNote(parsed.data.city),
        paymentMethod: placed.paymentMethod,
        mapUrl:
          includeLocation && coords.latitude != null && coords.longitude != null
            ? `https://maps.google.com/?q=${coords.latitude},${coords.longitude}`
            : null,
        orderUrl: orderTrackingUrl,
        cartUrl: storeCartUrl,
        info: {
          name: parsed.data.name,
          phone: normalizedPhone,
          city: parsed.data.city,
          district: parsed.data.district ?? "",
          address: parsed.data.address,
          notes: [
            parsed.data.notes ?? "",
            placed.paymentMethod ? `طريقة الدفع: ${placed.paymentMethod}` : "",
            receiptPath ? "تم إرفاق صورة الإشعار" : "",
          ]
            .filter(Boolean)
            .join(" — "),
        },
        items: placed.items.map((i, idx) => ({
          key: String(idx),
          id: String(idx),
          slug: "",
          image: null,
          name: i.name,
          price: i.price,
          quantity: i.quantity,
          color: i.color_name,
          size: i.size_name,
        })),
        total: placed.total,
        currencyLabel: placed.currencyLabel,
      });

      // حفظ العنوان الجديد في الملف الشخصي
      if (userId && profile) {
        const list: SavedAddress[] = profile.addresses ?? [];
        const exists = list.some(
          (a) => a.city === parsed.data.city && a.address.trim() === parsed.data.address.trim(),
        );
        if (!exists) {
          const next: SavedAddress[] = [
            ...list,
            {
              id: crypto.randomUUID(),
              label: parsed.data.city,
              city: parsed.data.city,
              district: parsed.data.district ?? "",
              address: parsed.data.address,
              is_default: list.length === 0,
            },
          ];
          await supabase
            .from("profiles")
            .update({
              addresses: next,
              full_name: parsed.data.name,
              phone: normalizedPhone,
            } as never)
            .eq("id", userId);
        }
      }

      // تتبع حدث الشراء في Meta Pixel و Conversions API
      try {
        void trackMetaPurchase({
          id: placed.orderId,
          total: placed.total ?? total,
          currency: symbol || "SAR",
          phone: normalizedPhone,
          items: items.map((i) => ({
            id: i.id,
            name: i.name,
            price: i.price,
            quantity: i.quantity,
            sku: i.sku,
          })),
        });
      } catch {
        /* ignore tracking errors */
      }

      const link = whatsappLink(placed.whatsappNumber, message);
      setWaOrderLink(link);
      openSafeExternalUrl(link);

      const finalCurrency = placed.currencyLabel ?? symbol;
      const orderData: OrderInvoiceData & { trackingToken?: string | null } = {
        order_number: placed.orderNumber ?? 0,
        created_at: new Date().toISOString(),
        customer_name: parsed.data.name,
        phone: normalizedPhone,
        city: parsed.data.city,
        district: parsed.data.district ?? "",
        address: parsed.data.address,
        payment_method: method?.name ?? "الدفع عند الاستلام",
        subtotal: placed.subtotal ?? subtotal,
        delivery_fee: placed.deliveryFee ?? deliveryFee,
        discount: placed.discount ?? 0,
        total: placed.total ?? total,
        currency_label: finalCurrency,
        trackingToken: placed.trackingToken,
        items: placed.items.map((i) => ({
          product_name: i.name,
          quantity: i.quantity,
          price: i.price,
          color_name: i.color_name,
          size_name: i.size_name,
        })),
      };

      clear();
      try {
        localStorage.removeItem(DRAFT_KEY);
      } catch {
        /* ignore */
      }
      setConfirmedOrder(orderData);
      toast.success(
        placed.pointsEarned > 0
          ? `تم تسجيل طلبك وكسبت ${placed.pointsEarned} نقطة ولاء!`
          : "تم تسجيل طلبك بنجاح!",
      );
    } catch (err) {
      console.error(err);
      toast.error(err instanceof Error ? err.message : "تعذّر إرسال الطلب، حاول مرة أخرى");
    } finally {
      setSaving(false);
      submitLock.current = false;
    }
  };

  const inputCls = (bad?: boolean) =>
    `w-full rounded-2xl border bg-background py-3 pe-4 ps-11 text-sm font-medium outline-none transition-colors placeholder:text-muted-foreground/70 focus:border-primary focus-visible:ring-2 focus-visible:ring-primary/20 ${
      bad ? "border-destructive" : "border-border"
    }`;

  const STEPS = ["البيانات", "العنوان", "الدفع", "التأكيد"];

  const PAY = [
    {
      id: "cod" as const,
      icon: Banknote,
      t: "الدفع عند الاستلام",
      d: "ادفع نقداً عند استلام الطلب من المندوب",
    },
    {
      id: "bank" as const,
      icon: Landmark,
      t: "تحويل بنكي",
      d: "التحويل المباشر إلى أحد الحسابات البنكية المعتمدة",
    },
    {
      id: "wallet" as const,
      icon: Wallet,
      t: "محفظة إلكترونية",
      d: "الكريمي، جوالي، ون كاش، أو المحافظ المعتمدة",
    },
  ];

  const selectedMethod = methods.find((m) => m.id === methodId) ?? null;
  const payLabel =
    payType === "cod"
      ? "الدفع عند الاستلام"
      : (selectedMethod?.name ?? (payType === "bank" ? "تحويل بنكي" : "محفظة إلكترونية"));

  const handleCopyAccount = (text: string) => {
    void navigator.clipboard.writeText(text);
    setCopiedAccount(true);
    toast.success("تم نسخ بيانات الحساب");
    window.setTimeout(() => setCopiedAccount(false), 2000);
  };

  const renderOrderSummaryContent = () => (
    <div className="space-y-4">
      <ul className="max-h-60 divide-y divide-border/60 overflow-y-auto pe-1">
        {items.map((item) => (
          <li key={item.key} className="flex items-center gap-3 py-2.5 first:pt-0 last:pb-0">
            <SmartImage
              paths={item.image ? [item.image] : []}
              fallback="/favicon.png"
              alt={item.name}
              wrapperClassName="h-12 w-12 shrink-0 overflow-hidden rounded-xl bg-secondary"
              className="h-12 w-12 object-cover"
            />
            <div className="min-w-0 flex-1">
              <p className="line-clamp-1 text-xs font-bold text-foreground">{item.name}</p>
              <p className="mt-0.5 text-[11px] text-muted-foreground">
                ×{item.quantity}
                {item.color ? ` · ${item.color}` : ""}
                {item.size ? ` · ${item.size}` : ""}
              </p>
            </div>
            <span className="shrink-0 text-xs font-extrabold tabular-nums text-primary">
              {fmt(unitFor(item.id, item.price) * item.quantity)}
            </span>
          </li>
        ))}
      </ul>

      {/* كوبون الخصم متاح في كل الخطوات */}
      <div className="border-t border-border/65 pt-4">
        <label htmlFor="checkout-coupon-input" className="mb-1.5 flex items-center gap-1.5 text-xs font-bold text-foreground">
          <Tag className="h-3.5 w-3.5 text-primary" />
          <span>كود الخصم أو الإحالة (اختياري)</span>
        </label>
        <div className="flex gap-2">
          <input
            id="checkout-coupon-input"
            value={coupon}
            dir="ltr"
            maxLength={24}
            placeholder="أدخل الكود هنا"
            onChange={(e) => {
              setCoupon(e.target.value.toUpperCase());
              setCouponState(null);
            }}
            className="min-w-0 flex-1 rounded-xl border border-border bg-background px-3 py-2 text-xs font-bold uppercase outline-none focus:border-primary"
          />
          <button
            type="button"
            disabled={couponBusy || coupon.trim().length < 2}
            onClick={() => void applyCoupon()}
            className="shrink-0 rounded-xl bg-secondary px-4 text-xs font-extrabold text-primary transition-colors hover:bg-secondary/80 disabled:opacity-50"
          >
            {couponBusy ? "..." : "تطبيق"}
          </button>
        </div>
        {couponState && (
          <p
            className={`mt-1.5 text-[11px] font-bold ${
              couponState.ok ? "text-emerald-600 dark:text-emerald-400" : "text-destructive"
            }`}
          >
            {couponState.message}
          </p>
        )}
      </div>

      {/* تفاصيل الحساب */}
      <div className="space-y-2.5 border-t border-border/65 pt-4 text-xs">
        <div className="flex items-center justify-between text-muted-foreground">
          <span>إجمالي المنتجات ({totalCount})</span>
          <span className="font-bold tabular-nums text-foreground">{fmt(subtotal)}</span>
        </div>
        {discountAmount > 0 && (
          <div className="flex items-center justify-between text-emerald-600 dark:text-emerald-400">
            <span>الخصم ({couponState?.code})</span>
            <span className="font-bold tabular-nums">- {fmt(discountAmount)}</span>
          </div>
        )}
        <div className="flex items-center justify-between text-muted-foreground">
          <span>رسوم التوصيل ({form.city})</span>
          <span className="font-bold tabular-nums text-foreground">
            {isFreeDeliveryQualified ? (
              <span className="text-emerald-600 dark:text-emerald-400">مجاني</span>
            ) : deliveryFee > 0 ? (
              fmt(deliveryFee)
            ) : (
              "حسب المحافظة"
            )}
          </span>
        </div>
        <div className="flex items-center justify-between border-t border-border/75 pt-3">
          <span className="text-sm font-extrabold text-foreground">المجموع النهائي</span>
          <span className="font-display text-lg font-black tabular-nums text-primary">
            {fmt(total)}
          </span>
        </div>
      </div>

      <FreeShippingBar
        currentAmount={Math.max(0, subtotal - discountAmount)}
        threshold={freeThresholdLocal}
      />
    </div>
  );

  return (
    <div className="mx-auto max-w-5xl px-4 py-6 md:py-10">
      {/* شريط ملخص قابل للطي على الجوال فقط */}
      <div className="mb-4 rounded-2xl border border-border bg-card shadow-2xs lg:hidden">
        <button
          type="button"
          onClick={() => setMobileSummaryOpen((o) => !o)}
          className="flex w-full items-center justify-between px-4 py-3 text-xs font-bold"
          aria-expanded={mobileSummaryOpen}
        >
          <span className="flex items-center gap-2 text-foreground">
            <ShoppingBag className="h-4 w-4 text-primary" />
            <span>ملخص الطلب ({totalCount} قطع)</span>
            <ChevronDown
              className={`h-4 w-4 text-muted-foreground transition-transform ${
                mobileSummaryOpen ? "rotate-180" : ""
              }`}
            />
          </span>
          <span className="font-display text-sm font-extrabold tabular-nums text-primary">
            {fmt(total)}
          </span>
        </button>
        {mobileSummaryOpen && (
          <div className="border-t border-border/70 p-4">{renderOrderSummaryContent()}</div>
        )}
      </div>

      {/* الشبكة الرئيسية لسطح المكتب (نموذج الخطوات + ملخص الطلب الثابت) */}
      <div className="grid gap-7 lg:grid-cols-[1fr_360px]">
        {/* العمود الأساسي: خطوات إتمام الطلب */}
        <section className="rounded-3xl border border-border/90 bg-card p-5 shadow-soft sm:p-7">
          <div className="flex items-center justify-between border-b border-border/70 pb-4">
            <div className="flex items-center gap-2.5">
              <button
                type="button"
                aria-label={step === 1 ? "العودة للسلة" : "الخطوة السابقة"}
                onClick={() => (step === 1 ? navigate({ to: "/cart" }) : setStep(step - 1))}
                className="flex h-10 w-10 items-center justify-center rounded-xl border border-border bg-background text-foreground transition-colors hover:border-primary/40 hover:bg-secondary"
              >
                <ChevronRight className="h-5 w-5" />
              </button>
              <div>
                <h1 className="font-display text-lg font-extrabold text-foreground sm:text-xl">
                  إتمام الطلب
                </h1>
                <p className="text-[11px] font-medium text-muted-foreground">
                  الخطوة {step} من {STEPS.length} · {STEPS[step - 1]}
                </p>
              </div>
            </div>

            <Link
              to="/cart"
              className="rounded-xl border border-border/80 bg-background px-3 py-1.5 text-xs font-bold text-muted-foreground transition-colors hover:border-primary/40 hover:text-primary"
            >
              تعديل السلة
            </Link>
          </div>

          {/* شريط التقدم رباعي المراحل */}
          <ol className="relative mt-6 grid grid-cols-4">
            <div className="absolute inset-x-[12.5%] top-4 h-0.5 bg-border" />
            <div
              className="absolute top-4 h-0.5 bg-primary transition-all duration-300"
              style={{ width: `${((step - 1) / 3) * 75}%`, insetInlineStart: "12.5%" }}
            />
            {STEPS.map((label, idx) => {
              const num = idx + 1;
              const isCurrent = step === num;
              const isDone = step > num;
              return (
                <li key={label} className="relative flex flex-col items-center gap-1.5 text-center">
                  <button
                    type="button"
                    disabled={!isDone}
                    onClick={() => isDone && setStep(num)}
                    className={`grid h-8 w-8 place-items-center rounded-full text-xs font-extrabold transition-all ${
                      isCurrent
                        ? "bg-primary text-primary-foreground shadow-soft ring-4 ring-primary/20"
                        : isDone
                          ? "cursor-pointer bg-primary text-primary-foreground"
                          : "border border-border bg-card text-muted-foreground"
                    }`}
                  >
                    {isDone ? <Check className="h-4 w-4" /> : num}
                  </button>
                  <span
                    className={`text-[11px] font-bold leading-tight ${
                      isCurrent ? "text-primary" : isDone ? "text-foreground" : "text-muted-foreground"
                    }`}
                  >
                    {label}
                  </span>
                </li>
              );
            })}
          </ol>

          {/* محتوى الخطوة الحالية */}
          <div key={step} className="mt-7 animate-in fade-in duration-200">
            {step === 1 && (
              <div className="space-y-5">
                <Field icon={User} label="الاسم الكامل" required error={errors["name"]}>
                  <input
                    value={form.name}
                    maxLength={80}
                    autoComplete="name"
                    placeholder="أدخل اسمك الكامل"
                    onChange={(e) => {
                      setForm((f) => ({ ...f, name: e.target.value }));
                      if (errors["name"]) setErrors((prev) => ({ ...prev, name: "" }));
                    }}
                    className={inputCls(!!errors["name"])}
                  />
                </Field>

                <PhoneCountryInput
                  label="رقم الجوال (واتساب)"
                  required
                  value={form.phone}
                  defaultCountry={phoneCountry}
                  error={errors["phone"]}
                  hint={"يدعم أرقام اليمن (\u2066+967\u2069) والسعودية (\u2066+966\u2069) — سنرسل تفاصيل طلبك على هذا الرقم"}
                  onChange={(nextVal, nextCountry) => {
                    setPhoneCountry(nextCountry);
                    setForm((f) => ({ ...f, phone: nextVal }));
                    if (errors["phone"]) setErrors((prev) => ({ ...prev, phone: "" }));
                  }}
                />

                <button
                  type="button"
                  onClick={nextStep}
                  className="mt-2 flex w-full items-center justify-center gap-2 rounded-2xl gradient-gold py-3.5 text-sm font-extrabold text-primary-foreground shadow-soft transition-all hover:opacity-95 active:scale-[0.98]"
                >
                  <span>متابعة إلى العنوان</span>
                  <ArrowLeft className="h-4 w-4" />
                </button>
              </div>
            )}

            {step === 2 && (
              <div className="space-y-4">
                {/* العناوين المحفوظة للعميل المسجّل */}
                {savedAddresses.length > 0 && (
                  <div className="rounded-2xl border border-border/80 bg-secondary/30 p-3.5">
                    <p className="mb-2.5 text-xs font-extrabold text-foreground">
                      اختر من عناوينك المحفوظة
                    </p>
                    <div className="grid gap-2 sm:grid-cols-2">
                      {savedAddresses.map((addr) => {
                        const selected =
                          normalizeGovernorate(addr.city) === form.city &&
                          addr.address.trim() === form.address.trim();
                        return (
                          <button
                            key={addr.id}
                            type="button"
                            onClick={() =>
                              setForm((f) => ({
                                ...f,
                                city: normalizeGovernorate(addr.city),
                                district: addr.district ?? "",
                                address: addr.address ?? "",
                              }))
                            }
                            className={`rounded-xl border p-2.5 text-start transition-colors ${
                              selected
                                ? "border-primary bg-primary/8"
                                : "border-border bg-card hover:border-primary/45"
                            }`}
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-xs font-extrabold text-foreground">
                                {addr.label || addr.city}
                              </span>
                              {addr.is_default && (
                                <span className="text-[10px] font-bold text-primary">افتراضي</span>
                              )}
                            </div>
                            <p className="mt-0.5 line-clamp-1 text-[11px] text-muted-foreground">
                              {addr.city}
                              {addr.district ? ` · ${addr.district}` : ""} · {addr.address}
                            </p>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

                <div className="grid gap-4 sm:grid-cols-2">
                  <Field icon={MapPin} label="المحافظة" required error={errors["city"]}>
                    <select
                      value={normalizeGovernorate(form.city)}
                      onChange={(e) => setForm((f) => ({ ...f, city: e.target.value, district: "" }))}
                      className={`${inputCls(!!errors["city"])} cursor-pointer appearance-none`}
                    >
                      {YEMEN_GOVERNORATES.map((g) => (
                        <option key={g} value={g}>
                          {g}
                        </option>
                      ))}
                    </select>
                  </Field>

                  <Field icon={MapPin} label="المديرية / المنطقة">
                    {districts.length > 0 ? (
                      <select
                        value={form.district}
                        onChange={(e) => setForm((f) => ({ ...f, district: e.target.value }))}
                        className={`${inputCls()} cursor-pointer appearance-none`}
                      >
                        <option value="">اختر المديرية</option>
                        {districts.map((d) => (
                          <option key={d} value={d}>
                            {d}
                          </option>
                        ))}
                      </select>
                    ) : (
                      <input
                        value={form.district}
                        maxLength={60}
                        placeholder="اكتب اسم المديرية أو المنطقة"
                        onChange={(e) => setForm((f) => ({ ...f, district: e.target.value }))}
                        className={inputCls()}
                      />
                    )}
                  </Field>
                </div>

                <Field icon={Home} label="الشارع والحي" required error={errors["address"]}>
                  <input
                    value={form.address}
                    maxLength={200}
                    placeholder="مثال: شارع الستين - حي الزهور - بجوار..."
                    onChange={(e) => {
                      setForm((f) => ({ ...f, address: e.target.value }));
                      if (errors["address"]) setErrors((prev) => ({ ...prev, address: "" }));
                    }}
                    className={inputCls(!!errors["address"])}
                  />
                </Field>

                <Field icon={FileText} label="تفاصيل إضافية للمندوب (اختياري)" error={errors["notes"]}>
                  <input
                    value={form.notes}
                    maxLength={400}
                    placeholder="مثال: عمارة رقم 12 - وقت التواجد المفضل مساءً"
                    onChange={(e) => setForm((f) => ({ ...f, notes: e.target.value }))}
                    className={inputCls(!!errors["notes"])}
                  />
                </Field>

                <div>
                  <p className="mb-1.5 text-xs font-bold text-foreground">
                    تحديد الموقع على الخريطة (اختياري)
                  </p>
                  <LocationPicker
                    latitude={coords.latitude}
                    longitude={coords.longitude}
                    governorate={form.city}
                    onPick={(loc) => {
                      setCoords({ latitude: loc.latitude, longitude: loc.longitude });
                      setForm((f) => ({
                        ...f,
                        district: f.district || loc.district,
                        address: f.address.trim() ? f.address : loc.address,
                      }));
                    }}
                  />
                </div>

                {form.city && (
                  <div className="flex items-start gap-2.5 rounded-2xl bg-secondary/55 p-3.5 text-xs text-muted-foreground">
                    <Truck className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
                    <p>
                      <span className="font-bold text-foreground">معلومة التوصيل: </span>
                      {deliveryNote(form.city)}
                    </p>
                  </div>
                )}

                <label className="flex cursor-pointer items-start gap-2.5 rounded-2xl border border-border/70 bg-background/60 p-3 text-xs text-muted-foreground">
                  <input
                    type="checkbox"
                    checked={adsConsent}
                    onChange={(e) => setAdsConsent(e.target.checked)}
                    className="mt-0.5 accent-primary"
                  />
                  <span>
                    أوافق على استلام العروض وتخصيص تجربة التسوق عبر الإعلانات (اختياري، يمكنك سحب
                    الموافقة في أي وقت).
                  </span>
                </label>

                <button
                  type="button"
                  onClick={nextStep}
                  className="mt-2 flex w-full items-center justify-center gap-2 rounded-2xl gradient-gold py-3.5 text-sm font-extrabold text-primary-foreground shadow-soft transition-all hover:opacity-95 active:scale-[0.98]"
                >
                  <span>متابعة إلى طريقة الدفع</span>
                  <ArrowLeft className="h-4 w-4" />
                </button>
              </div>
            )}

            {step === 3 && (
              <div className="space-y-3.5">
                <h2 className="text-sm font-extrabold text-foreground">اختر طريقة الدفع المناسبة</h2>

                {PAY.map((p) => {
                  const on = payType === p.id;
                  return (
                    <div
                      key={p.id}
                      className={`rounded-2xl border p-4 transition-colors ${
                        on
                          ? "border-primary bg-secondary/45 ring-2 ring-primary/15"
                          : "border-border bg-background hover:border-primary/40"
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => {
                          setPayType(p.id);
                          setPayMode(p.id === "cod" ? "cod" : "other");
                          if (p.id === "cod") {
                            setMethodId("");
                            setReceipt(null);
                          }
                        }}
                        className="flex w-full items-center gap-3 text-start"
                      >
                        <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-secondary text-primary">
                          <p.icon className="h-5 w-5" />
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="block text-sm font-extrabold text-foreground">{p.t}</span>
                          <span className="block text-xs text-muted-foreground">{p.d}</span>
                        </span>
                        <span
                          className={`grid h-5 w-5 shrink-0 place-items-center rounded-full border-2 ${
                            on ? "border-primary" : "border-border"
                          }`}
                        >
                          {on && <span className="h-2.5 w-2.5 rounded-full bg-primary" />}
                        </span>
                      </button>

                      {on && p.id !== "cod" && (
                        <div className="mt-3.5 space-y-3 border-t border-border/70 pt-3.5">
                          {methods.length > 0 && (
                            <div className="flex flex-wrap gap-2">
                              {methods.map((m) => (
                                <button
                                  key={m.id}
                                  type="button"
                                  onClick={() => setMethodId(methodId === m.id ? "" : m.id)}
                                  className={`rounded-xl border px-3.5 py-2 text-xs font-bold transition-colors ${
                                    methodId === m.id
                                      ? "border-primary bg-primary text-primary-foreground"
                                      : "border-border bg-card text-foreground hover:border-primary/50"
                                  }`}
                                >
                                  {m.name ?? "طريقة دفع"}
                                </button>
                              ))}
                            </div>
                          )}

                          {selectedMethod && (
                            <div className="space-y-2 rounded-xl border border-border/80 bg-card p-3.5 text-xs">
                              {selectedMethod.account_details && (
                                <div className="flex items-center justify-between gap-2">
                                  <p dir="auto" className="font-extrabold text-foreground">
                                    {selectedMethod.account_details}
                                  </p>
                                  <button
                                    type="button"
                                    onClick={() =>
                                      handleCopyAccount(selectedMethod.account_details!)
                                    }
                                    className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-border bg-background px-2.5 py-1 text-[11px] font-bold text-primary hover:border-primary"
                                  >
                                    {copiedAccount ? (
                                      <>
                                        <Check className="h-3 w-3" />
                                        تم النسخ
                                      </>
                                    ) : (
                                      <>
                                        <Copy className="h-3 w-3" />
                                        نسخ
                                      </>
                                    )}
                                  </button>
                                </div>
                              )}
                              <p className="text-muted-foreground">
                                {selectedMethod.instructions ??
                                  "حوّلي المبلغ ثم أرفقي صورة الإشعار لتسريع التأكيد."}
                              </p>
                            </div>
                          )}

                          <label className="flex cursor-pointer items-center justify-center gap-2 rounded-xl border border-dashed border-primary/40 bg-card py-3 text-xs font-bold text-primary transition-colors hover:bg-secondary/50">
                            <Upload className="h-4 w-4" />
                            <span>
                              {receipt ? "تغيير صورة الإشعار" : "إرفاق صورة إشعار التحويل (اختياري)"}
                            </span>
                            <input
                              type="file"
                              accept="image/jpeg,image/png,image/webp"
                              className="hidden"
                              onChange={(e) => {
                                const file = e.target.files?.[0];
                                if (!file) return setReceipt(null);
                                if (file.size > 5 * 1024 * 1024)
                                  return void toast.error("حجم الصورة كبير جداً (الحد 5MB)");
                                setReceipt({ file, preview: URL.createObjectURL(file) });
                              }}
                            />
                          </label>

                          {receipt && (
                            <div className="flex items-center gap-3 rounded-xl border border-border/80 bg-card p-2">
                              <img
                                src={receipt.preview}
                                alt="صورة الإشعار"
                                className="h-14 w-14 rounded-lg border border-border object-cover"
                              />
                              <div className="min-w-0 flex-1">
                                <p className="truncate text-xs font-bold text-foreground">
                                  {receipt.file.name}
                                </p>
                                <button
                                  type="button"
                                  onClick={() => setReceipt(null)}
                                  className="mt-1 text-xs font-bold text-destructive hover:underline"
                                >
                                  إزالة الصورة
                                </button>
                              </div>
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}

                <button
                  type="button"
                  onClick={nextStep}
                  className="mt-2 flex w-full items-center justify-center gap-2 rounded-2xl gradient-gold py-3.5 text-sm font-extrabold text-primary-foreground shadow-soft transition-all hover:opacity-95 active:scale-[0.98]"
                >
                  <span>مراجعة وتأكيد الطلب</span>
                  <ArrowLeft className="h-4 w-4" />
                </button>
              </div>
            )}

            {step === 4 && (
              <div className="space-y-4">
                <h2 className="text-sm font-extrabold text-foreground">مراجعة بيانات طلبك</h2>

                <div className="grid gap-3 sm:grid-cols-2">
                  {/* بطاقة بيانات العميل */}
                  <div className="rounded-2xl border border-border/85 bg-background/60 p-4 text-xs">
                    <div className="flex items-center justify-between">
                      <span className="flex items-center gap-1.5 font-extrabold text-foreground">
                        <User className="h-3.5 w-3.5 text-primary" />
                        <span>بيانات التواصل</span>
                      </span>
                      <button
                        type="button"
                        onClick={() => setStep(1)}
                        className="inline-flex items-center gap-1 text-[11px] font-bold text-primary hover:underline"
                      >
                        <Pencil className="h-3 w-3" />
                        تعديل
                      </button>
                    </div>
                    <p className="mt-2 font-bold text-foreground">{form.name}</p>
                    <p dir="ltr" className="mt-0.5 text-end font-semibold tabular-nums text-muted-foreground">
                      {formatPhoneDisplay(form.phone) || form.phone}
                    </p>
                  </div>

                  {/* بطاقة طريقة الدفع */}
                  <div className="rounded-2xl border border-border/85 bg-background/60 p-4 text-xs">
                    <div className="flex items-center justify-between">
                      <span className="flex items-center gap-1.5 font-extrabold text-foreground">
                        <Wallet className="h-3.5 w-3.5 text-primary" />
                        <span>طريقة الدفع</span>
                      </span>
                      <button
                        type="button"
                        onClick={() => setStep(3)}
                        className="inline-flex items-center gap-1 text-[11px] font-bold text-primary hover:underline"
                      >
                        <Pencil className="h-3 w-3" />
                        تعديل
                      </button>
                    </div>
                    <p className="mt-2 font-bold text-foreground">{payLabel}</p>
                    {receipt && (
                      <p className="mt-0.5 text-[11px] font-semibold text-emerald-600 dark:text-emerald-400">
                        تم إرفاق صورة الإشعار
                      </p>
                    )}
                  </div>

                  {/* بطاقة عنوان التوصيل */}
                  <div className="rounded-2xl border border-border/85 bg-background/60 p-4 text-xs sm:col-span-2">
                    <div className="flex items-center justify-between">
                      <span className="flex items-center gap-1.5 font-extrabold text-foreground">
                        <MapPin className="h-3.5 w-3.5 text-primary" />
                        <span>عنوان التوصيل</span>
                      </span>
                      <button
                        type="button"
                        onClick={() => setStep(2)}
                        className="inline-flex items-center gap-1 text-[11px] font-bold text-primary hover:underline"
                      >
                        <Pencil className="h-3 w-3" />
                        تعديل
                      </button>
                    </div>
                    <p className="mt-2 leading-relaxed text-muted-foreground">
                      <strong className="font-bold text-foreground">{form.city}</strong>
                      {form.district ? ` · ${form.district}` : ""} · {form.address}
                      {form.notes ? ` (${form.notes})` : ""}
                    </p>
                  </div>
                </div>

                {/* ملخص مضغوط للموبايل في الخطوة الأخيرة */}
                <div className="rounded-2xl border border-border/80 bg-secondary/40 p-4 lg:hidden">
                  {renderOrderSummaryContent()}
                </div>

                <div className="flex flex-col gap-2.5 pt-2 sm:flex-row">
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => void placeNow()}
                    className="flex flex-1 items-center justify-center gap-2 rounded-2xl gradient-gold py-4 text-sm font-extrabold text-primary-foreground shadow-soft transition-all hover:opacity-95 active:scale-[0.98] disabled:opacity-60"
                  >
                    <Check className="h-4.5 w-4.5" />
                    <span>{saving ? "جارٍ تأكيد الطلب..." : `تأكيد الطلب (${fmt(total)})`}</span>
                  </button>
                </div>

                <p className="flex items-center justify-center gap-1.5 text-center text-[11px] text-muted-foreground">
                  <ShieldCheck className="h-3.5 w-3.5 text-primary" />
                  <span>يتم التحقق النهائي من الأسعار والمخزون بأمان قبل اعتماد الطلب</span>
                </p>
              </div>
            )}
          </div>
        </section>

        {/* العمود الجانبي لسطح المكتب: ملخص الطلب الدائم */}
        <aside className="hidden h-fit rounded-3xl border border-border/90 bg-card p-6 shadow-soft lg:sticky lg:top-24 lg:block">
          <div className="mb-4 flex items-center justify-between border-b border-border/65 pb-3.5">
            <h2 className="font-display text-base font-extrabold text-foreground">ملخص الطلب</h2>
            <span className="text-xs font-bold tabular-nums text-muted-foreground">
              {totalCount} {totalCount === 1 ? "قطعة" : "قطع"}
            </span>
          </div>
          {renderOrderSummaryContent()}
        </aside>
      </div>
    </div>
  );
}
