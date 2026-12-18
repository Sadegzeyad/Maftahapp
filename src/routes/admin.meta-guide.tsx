import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import {
  AlertCircle,
  ArrowRight,
  CheckCircle2,
  Circle,
  ExternalLink,
  Facebook,
  RefreshCw,
  ShieldCheck,
} from "lucide-react";
import { getMetaCloudStatus } from "@/lib/meta/cloud.functions";

export const Route = createFileRoute("/admin/meta-guide")({
  head: () => ({
    meta: [
      { title: "دليل ربط Meta والإعلانات | لوحة التحكم" },
      {
        name: "description",
        content: "دليل إعداد ربط مفتاح الجمال مع Meta والإعلانات والكتالوج خطوة بخطوة.",
      },
      { property: "og:title", content: "دليل ربط Meta والإعلانات | لوحة التحكم" },
      {
        property: "og:description",
        content: "دليل إعداد ربط مفتاح الجمال مع Meta والإعلانات والكتالوج خطوة بخطوة.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: MetaGuidePage,
});

function MetaGuidePage() {
  const fetchStatus = useServerFn(getMetaCloudStatus);
  const { data, isFetching, isError, refetch } = useQuery({
    queryKey: ["meta-cloud-status"],
    queryFn: () => fetchStatus(),
    staleTime: 60_000,
    retry: false,
  });

  const storeHost =
    typeof window !== "undefined" ? window.location.host : "ehabstore.com";

  const hasAccount = Boolean(data?.connected && data?.account);
  const hasPage = Boolean(data?.active?.pageId);
  const hasPixel = Boolean(data?.pixelVerified && data?.pixelId);
  const hasCampaigns = Boolean(data?.campaignsVerified);

  const steps = [
    {
      title: "جهّز حساب الأعمال",
      body: "افتح حساب Meta Business وتأكد أن صفحة فيسبوك وحساب إنستغرام وحساب الإعلانات مضافة إليه.",
      done: hasAccount,
    },
    {
      title: "أنشئ تطبيق أعمال",
      body: "من منصة مطوري فيسبوك أنشئ تطبيقاً من نوع الأعمال، ثم انسخ معرّف التطبيق إلى صفحة إعدادات Meta في المتجر.",
      done: hasAccount,
    },
    {
      title: "اضبط نطاق المتجر",
      body: `أضف ${storeHost} ضمن النطاقات المسموح بها، وأضف رابط الصفحة الرسمية ضمن روابط تسجيل الدخول المسموحة.`,
      done: hasAccount,
    },
    {
      title: "سجّل الدخول من فيسبوك",
      body: "ارجع إلى إعدادات Meta واضغط «تسجيل الدخول عبر فيسبوك»، ثم وافق على الصفحة وإنستغرام وحساب الإعلانات والكتالوج.",
      done: hasAccount && hasPage,
    },
    {
      title: "اربط البيكسل",
      body: "أنشئ Meta Pixel من مدير الأحداث، ثم ضع معرّفه ورمز Conversions API في الحقول المخصصة واحفظ الإعدادات.",
      done: hasPixel,
    },
    {
      title: "زامن الكتالوج",
      body: "اختر الكتالوج التجاري واضغط مزامنة المنتجات، ثم راجع ظهور الصور والأسعار والفئات وروابط المنتجات.",
      done: false,
    },
    {
      title: "اختبر الاتصال",
      body: "اضغط فحص الاتصال ثم أرسل حدثاً تجريبياً. يجب أن تظهر نتيجة ناجحة قبل تشغيل الحملات.",
      done: hasAccount && hasPixel,
    },
    {
      title: "أنشئ الإعلان",
      body: "انتقل إلى إدارة الإعلانات، اختر المنتج والجمهور والميزانية، واحفظ الحملة كمسودة للمراجعة قبل النشر.",
      done: hasCampaigns && (data?.campaigns.length ?? 0) > 0,
    },
  ];

  const readinessItems = [
    { label: "الحساب الإعلاني", ok: hasAccount, detail: data?.account?.name ?? "غير متصل" },
    { label: "الصفحة النشطة", ok: hasPage, detail: data?.active?.pageId || "غير محددة" },
    {
      label: "بيكسل التتبع",
      ok: hasPixel,
      detail: data?.pixelName || data?.pixelId || "غير متحقق",
    },
    {
      label: "الوصول للحملات",
      ok: hasCampaigns,
      detail: hasCampaigns ? `${data?.campaigns.length ?? 0} حملة` : "غير متحقق",
    },
  ];

  return (
    <div className="mx-auto max-w-4xl space-y-6 pb-12">
      <div className="border-b border-border pb-5">
        <Link
          to="/admin/meta"
          className="inline-flex items-center gap-2 text-xs font-bold text-primary hover:underline"
        >
          <ArrowRight className="h-4 w-4" /> العودة إلى إعدادات Meta
        </Link>
        <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-primary/10 text-primary">
              <Facebook className="h-6 w-6" />
            </span>
            <div>
              <h1 className="text-2xl font-extrabold text-foreground">دليل ربط Meta والإعلانات</h1>
              <p className="mt-1 text-sm text-muted-foreground">
                اتبع الخطوات بالترتيب وتابع حالة الجاهزية الحية للربط والبيكسل والحملات.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => void refetch()}
            disabled={isFetching}
            className="inline-flex items-center gap-2 rounded-xl border border-border bg-card px-3.5 py-2 text-xs font-bold text-foreground hover:bg-secondary disabled:opacity-50"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${isFetching ? "animate-spin" : ""}`} />
            فحص الجاهزية الحية
          </button>
        </div>
      </div>

      {/* Live readiness checklist synced from Meta status */}
      <div className="rounded-2xl border border-border bg-card p-4 shadow-soft">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-extrabold text-foreground">حالة الربط الحالية</h2>
          {isError || data?.error ? (
            <span className="inline-flex items-center gap-1.5 text-xs font-medium text-amber-600">
              <AlertCircle className="h-3.5 w-3.5" />
              تعذر التحقق المباشر من الخادم — أكمل الإعداد من صفحة Meta
            </span>
          ) : (
            <span className="text-xs text-muted-foreground">
              {readinessItems.filter((item) => item.ok).length} من {readinessItems.length} عناصر جاهزة
            </span>
          )}
        </div>
        <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
          {readinessItems.map((item) => (
            <div
              key={item.label}
              className="flex items-start gap-2.5 rounded-xl border border-border/70 bg-background/60 p-3"
            >
              {item.ok ? (
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
              ) : (
                <Circle className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground/50" />
              )}
              <div className="min-w-0">
                <p className="text-xs font-bold text-foreground">{item.label}</p>
                <p className="truncate text-[11px] text-muted-foreground">{item.detail}</p>
              </div>
            </div>
          ))}
        </div>
      </div>

      <ol className="grid gap-4 sm:grid-cols-2">
        {steps.map((step, index) => (
          <li
            key={step.title}
            className="flex gap-3 rounded-2xl border border-border bg-card p-5 shadow-soft"
          >
            <span
              className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-sm font-extrabold ${
                step.done
                  ? "bg-emerald-600 text-white"
                  : "bg-primary text-primary-foreground"
              }`}
            >
              {step.done ? <CheckCircle2 className="h-4 w-4" /> : index + 1}
            </span>
            <div>
              <h2 className="text-sm font-extrabold text-foreground">{step.title}</h2>
              <p className="mt-1 text-xs leading-6 text-muted-foreground">{step.body}</p>
            </div>
          </li>
        ))}
      </ol>

      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-primary/30 bg-primary/5 p-5">
        <div className="flex items-start gap-2">
          <ShieldCheck className="mt-0.5 h-5 w-5 text-primary" />
          <p className="text-xs leading-6 text-muted-foreground">
            <strong className="text-foreground">تنبيه:</strong> لا تشارك رمز الوصول أو رمز CAPI مع
            أي شخص، واحفظه فقط داخل إعدادات المتجر.
          </p>
        </div>
        <a
          href="https://business.facebook.com/"
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-2 rounded-xl border border-border bg-card px-4 py-2 text-xs font-bold text-foreground"
        >
          <ExternalLink className="h-4 w-4" /> فتح Meta Business
        </a>
      </div>

      <div className="flex flex-wrap items-center justify-center gap-3">
        <Link
          to="/admin/meta"
          className="inline-flex items-center gap-2 rounded-2xl gradient-gold px-6 py-3 text-sm font-extrabold text-primary-foreground"
        >
          <CheckCircle2 className="h-4 w-4" /> إعدادات ربط Meta
        </Link>
        <Link
          to="/admin/ads"
          className="inline-flex items-center gap-2 rounded-2xl border border-border bg-card px-6 py-3 text-sm font-extrabold text-foreground hover:bg-secondary"
        >
          إدارة الحملات الإعلانية
        </Link>
      </div>
    </div>
  );
}
