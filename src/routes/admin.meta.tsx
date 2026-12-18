import { useState, useEffect, useMemo } from "react";
import { MetaCloudPanel } from "@/components/admin/MetaCloudPanel";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { showConfirm } from "@/components/admin/ConfirmModal";
import {
  Activity,
  AlertTriangle,
  ArrowUpRight,
  Check,
  CheckCircle2,
  Copy,
  ExternalLink,
  Eye,
  EyeOff,
  Facebook,
  HelpCircle,
  Instagram,
  Key,
  Layers,
  Lock,
  Megaphone,
  Package,
  RefreshCw,
  Rss,
  Search,
  Send,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Trash2,
  Zap,
} from "lucide-react";
import { getMetaConfig, saveMetaConfig, DEFAULT_META_CONFIG } from "@/lib/meta/storage";
import {
  getMetaAuthUrl,
  syncMetaAssetsNow,
  selectMetaPageAction,
  selectMetaAdAccountAction,
  selectMetaCatalogAction,
  disconnectMetaAction,
  saveMetaAppKeys,
  runMetaDiagnostics,
  sendMetaAdminTestEvent,
  syncMetaPageProfile,
} from "@/lib/meta/meta.functions";
import {
  getRecentMetaEvents,
  clearRecentMetaEvents,
  generateEventId,
  recordMetaEvent,
  type MetaLoggedEvent,
} from "@/lib/meta/pixel";
import { evaluateCapiMatchReadiness } from "@/lib/meta/helpers";
import type { MetaConfig, MetaPermissionItem } from "@/lib/meta/types";

export const Route = createFileRoute("/admin/meta")({
  head: () => ({
    meta: [
      { title: "مركز تكامل وإدارة Meta | لوحة التحكم" },
      { name: "description", content: "إعداد ربط مفتاح الجمال بصفحات ميتا والكتالوج والإعلانات والتتبع." },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: MetaIntegrationCenterPage,
});

type ActiveTab =
  | "overview"
  | "pages"
  | "ads"
  | "business"
  | "permissions"
  | "tracking"
  | "app_settings";

type TestEventType = "Purchase" | "AddToCart" | "ViewContent" | "InitiateCheckout";

const inputClass =
  "w-full rounded-xl border border-input bg-background px-3.5 py-2.5 text-sm text-foreground placeholder:text-muted-foreground outline-none transition focus:border-primary";

function readCookieValue(name: string): string | undefined {
  if (typeof document === "undefined") return undefined;
  const match = document.cookie.match(new RegExp(`(?:^|; )${name}=([^;]*)`));
  return match?.[1] ? decodeURIComponent(match[1]) : undefined;
}

function MetaIntegrationCenterPage() {
  const qc = useQueryClient();

  const [activeTab, setActiveTab] = useState<ActiveTab>("overview");
  const [pageSearch, setPageSearch] = useState("");
  const [adAccountSearch, setAdAccountSearch] = useState("");
  const [connectingOAuth, setConnectingOAuth] = useState(false);
  const [syncingAssets, setSyncingAssets] = useState(false);
  const [disconnecting, setDisconnecting] = useState(false);
  const [showSecret, setShowSecret] = useState(false);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  // App credentials form
  const [appIdInput, setAppIdInput] = useState("");
  const [appSecretInput, setAppSecretInput] = useState("");
  const [savingKeys, setSavingKeys] = useState(false);

  // Manual Catalog ID bind
  const [manualCatalogId, setManualCatalogId] = useState("");
  const [savingCatalog, setSavingCatalog] = useState(false);

  // Pixel & CAPI test state
  const [testingCapi, setTestingCapi] = useState(false);
  const [testEventType, setTestEventType] = useState<TestEventType>("Purchase");
  const [testAmount, setTestAmount] = useState<number>(150);
  const [testCurrency, setTestCurrency] = useState<string>("SAR");
  const [recentEvents, setRecentEvents] = useState<MetaLoggedEvent[]>([]);
  const [selectedEventPayload, setSelectedEventPayload] = useState<MetaLoggedEvent | null>(null);

  // Diagnostics state
  const [runningDiag, setRunningDiag] = useState(false);
  const [diagResult, setDiagResult] = useState<Awaited<ReturnType<typeof runMetaDiagnostics>> | null>(
    null,
  );
  const [syncingPageProfile, setSyncingPageProfile] = useState(false);

  const { data: config = DEFAULT_META_CONFIG } = useQuery({
    queryKey: ["meta-settings"],
    queryFn: getMetaConfig,
  });

  const [form, setForm] = useState<MetaConfig>(DEFAULT_META_CONFIG);

  useEffect(() => {
    if (config) {
      setForm(config);
      if (config.app_id) setAppIdInput(config.app_id);
      if (config.catalog_id) setManualCatalogId(config.catalog_id);
    }
  }, [config]);

  useEffect(() => {
    setRecentEvents(getRecentMetaEvents());
    const onEventLogged = () => setRecentEvents(getRecentMetaEvents());
    window.addEventListener("meta-event-logged", onEventLogged);
    return () => window.removeEventListener("meta-event-logged", onEventLogged);
  }, []);

  useEffect(() => {
    const handleAuthMessage = (event: MessageEvent) => {
      if (event.origin !== window.location.origin) return;
      if (!event.data || typeof event.data !== "object") return;
      if (event.data.type === "META_AUTH_SUCCESS") {
        setConnectingOAuth(false);
        toast.success(event.data.message || "تم الاتصال بحساب Meta بنجاح");
        void qc.invalidateQueries({ queryKey: ["meta-settings"] });
        void qc.invalidateQueries({ queryKey: ["meta-cloud-status"] });
      } else if (event.data.type === "META_AUTH_ERROR") {
        setConnectingOAuth(false);
        toast.error(`خطأ أثناء الاتصال: ${event.data.message || "يرجى التحقق من الصلاحيات"}`);
      }
    };
    window.addEventListener("message", handleAuthMessage);
    return () => window.removeEventListener("message", handleAuthMessage);
  }, [qc]);

  const saveMutation = useMutation({
    mutationFn: async (updated: MetaConfig) => {
      await saveMetaConfig(updated);
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["meta-settings"] });
      void qc.invalidateQueries({ queryKey: ["meta-cloud-status"] });
      toast.success("تم حفظ إعدادات التتبع بنجاح");
    },
    onError: (err: Error) => {
      toast.error(`حدث خطأ أثناء الحفظ: ${err?.message || "يرجى المحاولة مجدداً"}`);
    },
  });

  const handleStartOAuth = async () => {
    setConnectingOAuth(true);
    try {
      const res = await getMetaAuthUrl({ data: { origin: window.location.origin } });
      if (!res?.url) throw new Error("تعذر إنشاء رابط التفويض من الخادم");
      window.location.href = res.url;
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "فشل بدء جلسة تسجيل الدخول مع Meta");
      setConnectingOAuth(false);
    }
  };

  const handleSyncAssets = async () => {
    setSyncingAssets(true);
    try {
      const res = await syncMetaAssetsNow();
      if (res.ok) toast.success(res.message || "تمت مزامنة الأصول بنجاح");
      else toast.warning(res.message || "اكتملت المزامنة مع بعض الملاحظات");
      void qc.invalidateQueries({ queryKey: ["meta-settings"] });
      void qc.invalidateQueries({ queryKey: ["meta-cloud-status"] });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "فشلت المزامنة مع Meta");
    } finally {
      setSyncingAssets(false);
    }
  };

  const handleDisconnect = async () => {
    const ok = await showConfirm({
      title: "فصل حساب Meta",
      message: "هل أنت متأكد من فصل حساب Meta؟ سيتم إزالة رمز الوصول وفصل المزامنة.",
      confirmText: "فصل الحساب",
      isDanger: true,
    });
    if (!ok) return;
    setDisconnecting(true);
    try {
      await disconnectMetaAction();
      toast.success("تم فصل حساب Meta بنجاح");
      void qc.invalidateQueries({ queryKey: ["meta-settings"] });
      void qc.invalidateQueries({ queryKey: ["meta-cloud-status"] });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "تعذر فصل الحساب");
    } finally {
      setDisconnecting(false);
    }
  };

  const handleSelectPage = async (pageId: string) => {
    try {
      await selectMetaPageAction({ data: { pageId } });
      toast.success("تم اعتماد الصفحة كصفحة رئيسية للمتجر");
      void qc.invalidateQueries({ queryKey: ["meta-settings"] });
      void qc.invalidateQueries({ queryKey: ["meta-cloud-status"] });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "تعذر اختيار الصفحة");
    }
  };

  const handleSelectAdAccount = async (adAccountId: string) => {
    try {
      await selectMetaAdAccountAction({ data: { adAccountId } });
      toast.success("تم اعتماد الحساب الإعلاني للمتجر");
      void qc.invalidateQueries({ queryKey: ["meta-settings"] });
      void qc.invalidateQueries({ queryKey: ["meta-cloud-status"] });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "تعذر اختيار الحساب الإعلاني");
    }
  };

  const handleSelectCatalog = async (catalogId: string, catalogName?: string | null) => {
    const clean = catalogId.replace(/\D/g, "");
    if (clean.length < 5) {
      toast.error("أدخل معرّف كتالوج رقمي صالح (5 إلى 25 رقماً)");
      return;
    }
    setSavingCatalog(true);
    try {
      await selectMetaCatalogAction({ data: { catalogId: clean, catalogName: catalogName ?? null } });
      toast.success("تم ربط كتالوج المنتجات بنجاح");
      void qc.invalidateQueries({ queryKey: ["meta-settings"] });
      void qc.invalidateQueries({ queryKey: ["meta-cloud-status"] });
      void qc.invalidateQueries({ queryKey: ["meta-catalog-sync-state"] });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "تعذر حفظ الكتالوج");
    } finally {
      setSavingCatalog(false);
    }
  };

  const handleSaveAppKeys = async () => {
    if (!appIdInput.trim()) {
      toast.error("يرجى إدخال معرّف تطبيق Meta (App ID)");
      return;
    }
    setSavingKeys(true);
    try {
      await saveMetaAppKeys({
        data: { appId: appIdInput.trim(), appSecret: appSecretInput.trim() || null },
      });
      toast.success("تم حفظ بيانات تطبيق Meta على الخادم");
      setAppSecretInput("");
      void qc.invalidateQueries({ queryKey: ["meta-settings"] });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "تعذر حفظ بيانات التطبيق");
    } finally {
      setSavingKeys(false);
    }
  };

  const handleRunDiagnostics = async () => {
    setRunningDiag(true);
    try {
      const res = await runMetaDiagnostics();
      setDiagResult(res);
      if (res.issues.length === 0) toast.success("كافة إعدادات وتكامل Meta سليمة وجاهزة");
      else toast.warning(`تم رصد ${res.issues.length} ملاحظات تحتاج إلى مراجعة`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "فشل تشغيل الفحص التشخيصي");
    } finally {
      setRunningDiag(false);
    }
  };

  const handleSendTestEvent = async () => {
    setTestingCapi(true);
    const eventId = generateEventId();
    try {
      const fbp = readCookieValue("_fbp");
      const fbc = readCookieValue("_fbc");
      const res = await sendMetaAdminTestEvent({
        data: {
          event_name: testEventType,
          event_id: eventId,
          amount: Number(testAmount) || 0,
          currency: testCurrency,
          test_event_code: form.test_event_code || null,
          event_source_url: window.location.href,
          user_agent: navigator.userAgent,
          ...(fbp ? { fbp } : {}),
          ...(fbc ? { fbc } : {}),
        },
      });
      recordMetaEvent({
        id: crypto.randomUUID(),
        eventName: testEventType,
        eventId,
        timestamp: new Date().toISOString(),
        source: "test",
        status: res.ok ? "success" : "failed",
        value: Number(testAmount) || 0,
        currency: testCurrency,
        responseMessage: res.message,
        params: { via: res.via, fbtraceId: res.fbtraceId, eventsReceived: res.eventsReceived },
      });
      if (res.ok) {
        toast.success(res.message);
        void qc.invalidateQueries({ queryKey: ["meta-settings"] });
      } else {
        toast.error(res.message);
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "تعذر إرسال الحدث التجريبي");
    } finally {
      setTestingCapi(false);
    }
  };

  const handleSyncPageProfile = async () => {
    setSyncingPageProfile(true);
    try {
      const res = await syncMetaPageProfile({ data: { origin: window.location.origin } });
      if (res.ok) {
        toast.success(res.message);
        void qc.invalidateQueries({ queryKey: ["meta-settings"] });
      } else {
        toast.error(res.message);
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "فشل تحديث الصفحة");
    } finally {
      setSyncingPageProfile(false);
    }
  };

  const copyToClipboard = (text: string, key: string) => {
    navigator.clipboard.writeText(text);
    setCopiedKey(key);
    toast.success("تم النسخ إلى الحافظة");
    setTimeout(() => setCopiedKey(null), 2000);
  };

  const filteredPages = useMemo(() => {
    const list = form.discovered_pages || [];
    if (!pageSearch.trim()) return list;
    const q = pageSearch.toLowerCase();
    return list.filter(
      (p) =>
        p.name.toLowerCase().includes(q) ||
        p.id.includes(q) ||
        (p.category && p.category.toLowerCase().includes(q)),
    );
  }, [form.discovered_pages, pageSearch]);

  const filteredAdAccounts = useMemo(() => {
    const list = form.discovered_ad_accounts || [];
    if (!adAccountSearch.trim()) return list;
    const q = adAccountSearch.toLowerCase();
    return list.filter(
      (a) =>
        a.name.toLowerCase().includes(q) ||
        a.id.toLowerCase().includes(q) ||
        a.account_id.includes(q),
    );
  }, [form.discovered_ad_accounts, adAccountSearch]);

  const origin =
    typeof window !== "undefined" ? window.location.origin : "https://ehabstore.com";
  const callbackUrl = `${origin}/api/auth/meta/callback`;
  const xmlFeedUrl = `${origin}/api/public/meta-feed.xml`;

  const selectedPage = (form.discovered_pages || []).find((p) => p.id === form.page_id);
  const selectedAdAccount = (form.discovered_ad_accounts || []).find(
    (a) => a.id === form.ad_account_id,
  );
  const capiReadiness = useMemo(
    () =>
      evaluateCapiMatchReadiness({
        hasPhone: true,
        hasEmail: true,
        hasName: true,
        hasCity: true,
        hasExternalId: true,
        hasFbp: Boolean(readCookieValue("_fbp")),
        hasFbc: Boolean(readCookieValue("_fbc")),
        hasClientIp: true,
        hasUserAgent: true,
      }),
    [],
  );

  return (
    <div dir="rtl" className="mx-auto max-w-7xl space-y-6 pb-16">
      {/* Unified Cloud Status & Quick Asset Switcher */}
      <MetaCloudPanel />

      {/* Header Card */}
      <div className="flex flex-col gap-4 rounded-2xl border border-border bg-card p-6 shadow-sm lg:flex-row lg:items-center lg:justify-between">
        <div className="flex items-center gap-4">
          <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
            <Facebook className="h-6 w-6" />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2.5">
              <h1 className="text-xl font-bold text-foreground">مركز تكامل وإدارة Meta</h1>
              {form.connected && form.status === "connected" && (
                <span className="inline-flex items-center gap-1 rounded-md bg-emerald-500/10 px-2.5 py-0.5 text-xs font-semibold text-emerald-700 dark:text-emerald-400">
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  OAuth متصل
                </span>
              )}
              {form.connected && form.status === "insufficient_permissions" && (
                <span className="inline-flex items-center gap-1 rounded-md bg-amber-500/10 px-2.5 py-0.5 text-xs font-semibold text-amber-700 dark:text-amber-400">
                  <AlertTriangle className="h-3.5 w-3.5" />
                  صلاحيات ناقصة
                </span>
              )}
              {form.connected && form.status === "needs_reauth" && (
                <span className="inline-flex items-center gap-1 rounded-md bg-destructive/10 px-2.5 py-0.5 text-xs font-semibold text-destructive">
                  <ShieldAlert className="h-3.5 w-3.5" />
                  يحتاج إعادة تفويض
                </span>
              )}
              {!form.connected && (
                <span className="rounded-md bg-muted px-2.5 py-0.5 text-xs font-semibold text-muted-foreground">
                  OAuth غير متصل
                </span>
              )}
            </div>
            <p className="mt-1 text-xs text-muted-foreground">
              إدارة الربط الرسمي عبر Graph API v22.0: الصفحات، إنستغرام، الحسابات الإعلانية، الكتالوج، وخلاصة XML، وتتبع Pixel & CAPI.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Link
            to="/admin/meta-guide"
            className="inline-flex items-center gap-1.5 rounded-xl border border-border bg-background px-3.5 py-2 text-xs font-semibold text-foreground transition hover:bg-muted"
          >
            <HelpCircle className="h-3.5 w-3.5 text-primary" />
            دليل الربط
          </Link>

          <Link
            to="/admin/ads"
            className="inline-flex items-center gap-1.5 rounded-xl border border-border bg-background px-3.5 py-2 text-xs font-semibold text-foreground transition hover:bg-muted"
          >
            <Megaphone className="h-3.5 w-3.5 text-primary" />
            مدير الحملات
          </Link>

          {form.connected ? (
            <>
              <button
                type="button"
                onClick={handleSyncAssets}
                disabled={syncingAssets}
                className="inline-flex items-center gap-1.5 rounded-xl border border-border bg-background px-3.5 py-2 text-xs font-semibold text-foreground transition hover:bg-muted disabled:opacity-50"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${syncingAssets ? "animate-spin" : ""}`} />
                {syncingAssets ? "جاري المزامنة…" : "مزامنة الأصول"}
              </button>
              <button
                type="button"
                onClick={handleStartOAuth}
                disabled={connectingOAuth}
                className="inline-flex items-center gap-1.5 rounded-xl border border-primary/30 bg-primary/10 px-3.5 py-2 text-xs font-semibold text-primary transition hover:bg-primary/20 disabled:opacity-50"
              >
                <Key className="h-3.5 w-3.5" />
                إعادة التفويض
              </button>
              <button
                type="button"
                onClick={handleDisconnect}
                disabled={disconnecting}
                className="inline-flex items-center gap-1.5 rounded-xl border border-destructive/30 bg-destructive/10 px-3.5 py-2 text-xs font-semibold text-destructive transition hover:bg-destructive/20 disabled:opacity-50"
              >
                <Trash2 className="h-3.5 w-3.5" />
                فصل
              </button>
            </>
          ) : (
            <button
              type="button"
              onClick={handleStartOAuth}
              disabled={connectingOAuth}
              className="inline-flex items-center gap-2 rounded-xl bg-primary px-4 py-2 text-xs font-semibold text-primary-foreground shadow-sm transition hover:opacity-90 disabled:opacity-50"
            >
              <Facebook className="h-4 w-4" />
              {connectingOAuth ? "جارٍ التوجيه إلى Meta…" : "تسجيل الدخول عبر Meta"}
            </button>
          )}
        </div>
      </div>

      {/* Navigation Tabs */}
      <div className="flex gap-1.5 overflow-x-auto rounded-2xl border border-border bg-muted/40 p-1.5">
        {[
          { id: "overview", label: "نظرة عامة", icon: Activity },
          { id: "pages", label: `الصفحات (${form.discovered_pages?.length || 0})`, icon: Facebook },
          {
            id: "ads",
            label: `الحسابات الإعلانية (${form.discovered_ad_accounts?.length || 0})`,
            icon: Megaphone,
          },
          {
            id: "business",
            label: `الأعمال والكتالوج (${form.discovered_catalogs?.length || 0})`,
            icon: Package,
          },
          {
            id: "permissions",
            label: `الصلاحيات (${form.permissions?.length || 0})`,
            icon: ShieldCheck,
          },
          { id: "tracking", label: "Pixel & CAPI", icon: Zap },
          { id: "app_settings", label: "إعدادات التطبيق", icon: Key },
        ].map((tab) => {
          const Icon = tab.icon;
          const isActive = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id as ActiveTab)}
              className={`flex items-center gap-2 whitespace-nowrap rounded-xl px-3.5 py-2 text-xs font-semibold transition ${
                isActive
                  ? "bg-card text-foreground shadow-sm"
                  : "text-muted-foreground hover:text-foreground"
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
              {tab.label}
            </button>
          );
        })}
      </div>

      {/* ===================== TAB 1: OVERVIEW ===================== */}
      {activeTab === "overview" && (
        <div className="space-y-5">
          {form.connected && form.user ? (
            <div className="flex flex-col justify-between gap-4 rounded-2xl border border-border bg-card p-6 shadow-sm md:flex-row md:items-center">
              <div className="flex items-center gap-4">
                {form.user.picture_url ? (
                  <img
                    src={form.user.picture_url}
                    alt={form.user.name}
                    className="h-14 w-14 rounded-xl border border-border object-cover"
                  />
                ) : (
                  <div className="flex h-14 w-14 items-center justify-center rounded-xl bg-primary/10 text-lg font-bold text-primary">
                    {form.user.name.slice(0, 2)}
                  </div>
                )}
                <div className="space-y-1">
                  <div className="flex items-center gap-2">
                    <h2 className="text-base font-bold text-foreground">{form.user.name}</h2>
                    <span className="rounded-md bg-emerald-500/10 px-2 py-0.5 text-[11px] font-semibold text-emerald-700 dark:text-emerald-400">
                      حساب موثق
                    </span>
                  </div>
                  <p className="text-xs text-muted-foreground tabular-nums">
                    المعرّف: {form.user.id}
                    {form.user.email ? ` · ${form.user.email}` : ""}
                    {form.last_sync_at
                      ? ` · آخر مزامنة: ${new Date(form.last_sync_at).toLocaleString("ar-SA")}`
                      : ""}
                  </p>
                </div>
              </div>
            </div>
          ) : (
            <div className="rounded-2xl border border-border bg-card p-8 text-center shadow-sm space-y-4">
              <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-primary/10 text-primary">
                <Facebook className="h-7 w-7" />
              </div>
              <div className="mx-auto max-w-xl space-y-1.5">
                <h2 className="text-xl font-bold text-foreground">ربط حساب Meta / Facebook بالمتجر</h2>
                <p className="text-xs leading-relaxed text-muted-foreground">
                  سجّل الدخول بحسابك عبر OAuth 2.0 الرسمي لاكتشاف الصفحات وحسابات إنستغرام والكتالوجات والحسابات الإعلانية تلقائياً دون تخزين كلمات مرور.
                </p>
              </div>
              <button
                type="button"
                onClick={handleStartOAuth}
                disabled={connectingOAuth}
                className="inline-flex items-center gap-2 rounded-xl bg-primary px-6 py-2.5 text-sm font-semibold text-primary-foreground shadow-sm transition hover:opacity-90 disabled:opacity-50"
              >
                <Facebook className="h-4 w-4" />
                {connectingOAuth ? "جارٍ التوجيه إلى Meta…" : "تسجيل الدخول باستخدام Facebook / Meta"}
              </button>
            </div>
          )}

          {/* Summary Grid */}
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-4">
            <div className="space-y-3 rounded-2xl border border-border bg-card p-5 shadow-sm">
              <div className="flex items-center justify-between text-xs font-semibold text-muted-foreground">
                <span>الصفحة الرئيسية</span>
                <Facebook className="h-4 w-4 text-primary" />
              </div>
              <p className="truncate text-sm font-bold text-foreground">
                {selectedPage?.name || form.page_name || "لم يتم اختيار صفحة"}
              </p>
              <button
                type="button"
                onClick={() => setActiveTab("pages")}
                className="inline-flex items-center gap-1 text-xs font-semibold text-primary hover:underline"
              >
                إدارة الصفحات <ArrowUpRight className="h-3.5 w-3.5" />
              </button>
            </div>

            <div className="space-y-3 rounded-2xl border border-border bg-card p-5 shadow-sm">
              <div className="flex items-center justify-between text-xs font-semibold text-muted-foreground">
                <span>الحساب الإعلاني</span>
                <Megaphone className="h-4 w-4 text-primary" />
              </div>
              <p className="truncate text-sm font-bold text-foreground">
                {selectedAdAccount?.name || form.ad_account_name || "غير محدد"}
              </p>
              <button
                type="button"
                onClick={() => setActiveTab("ads")}
                className="inline-flex items-center gap-1 text-xs font-semibold text-primary hover:underline"
              >
                إدارة الحسابات <ArrowUpRight className="h-3.5 w-3.5" />
              </button>
            </div>

            <div className="space-y-3 rounded-2xl border border-border bg-card p-5 shadow-sm">
              <div className="flex items-center justify-between text-xs font-semibold text-muted-foreground">
                <span>الكتالوج وخلاصة XML</span>
                <Package className="h-4 w-4 text-primary" />
              </div>
              <p className="truncate text-sm font-bold text-foreground">
                {form.catalog_name || (form.catalog_id ? `كتالوج #${form.catalog_id}` : "خلاصة XML جاهزة")}
              </p>
              <button
                type="button"
                onClick={() => setActiveTab("business")}
                className="inline-flex items-center gap-1 text-xs font-semibold text-primary hover:underline"
              >
                إدارة الكتالوج <ArrowUpRight className="h-3.5 w-3.5" />
              </button>
            </div>

            <div className="space-y-3 rounded-2xl border border-border bg-card p-5 shadow-sm">
              <div className="flex items-center justify-between text-xs font-semibold text-muted-foreground">
                <span>Pixel & CAPI</span>
                <Zap className="h-4 w-4 text-emerald-600" />
              </div>
              <div className="space-y-0.5">
                <p className="truncate font-mono text-sm font-bold text-foreground">
                  {form.pixel_id || "البيكسل غير مضبوط"}
                </p>
                <p className="text-[11px] text-muted-foreground">
                  CAPI:{" "}
                  <span
                    className={
                      form.has_capi_token
                        ? "font-semibold text-emerald-600 dark:text-emerald-400"
                        : ""
                    }
                  >
                    {form.has_capi_token ? "توكن دائم محفوظ" : "يعتمد على OAuth / السحابة"}
                  </span>
                </p>
              </div>
              <button
                type="button"
                onClick={() => setActiveTab("tracking")}
                className="inline-flex items-center gap-1 text-xs font-semibold text-primary hover:underline"
              >
                التتبع والاختبار <ArrowUpRight className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>

          {/* Diagnostics Card */}
          <div className="rounded-2xl border border-border bg-card p-5 shadow-sm space-y-4">
            <div className="flex flex-col justify-between gap-4 md:flex-row md:items-center">
              <div className="flex items-center gap-3">
                <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-primary/10 text-primary">
                  <Activity className="h-5 w-5" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-foreground">الفحص التشخيصي الشامل لتكامل Meta</h3>
                  <p className="text-xs text-muted-foreground">
                    فحص بيانات التطبيق، مصدر المفاتيح (بيئة/قاعدة بيانات)، صلاحية التوكن، البيكسل، والكتالوج.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={handleRunDiagnostics}
                disabled={runningDiag}
                className="inline-flex items-center gap-2 rounded-xl border border-border bg-background px-4 py-2 text-xs font-semibold text-foreground transition hover:bg-muted disabled:opacity-50"
              >
                <Activity className={`h-4 w-4 ${runningDiag ? "animate-spin" : ""}`} />
                {runningDiag ? "جارٍ الفحص…" : "تشغيل الفحص الآن"}
              </button>
            </div>

            {diagResult && (
              <div className="space-y-4 border-t border-border pt-4">
                <div className="grid grid-cols-2 gap-3 md:grid-cols-4 text-xs">
                  <div className="rounded-xl border border-border bg-muted/30 p-3">
                    <p className="text-muted-foreground">App ID / Secret</p>
                    <p className="mt-1 font-bold text-foreground">
                      {diagResult.hasAppId && diagResult.hasSecret
                        ? `مضبوط (${diagResult.credentialSource === "env" ? "متغيرات البيئة" : "قاعدة البيانات"})`
                        : "غير مكتمل"}
                    </p>
                  </div>
                  <div className="rounded-xl border border-border bg-muted/30 p-3">
                    <p className="text-muted-foreground">الموصّل السحابي</p>
                    <p className="mt-1 font-bold text-foreground">
                      {diagResult.cloudGatewayConnected ? "مفعّل ✓" : "غير مفعّل"}
                    </p>
                  </div>
                  <div className="rounded-xl border border-border bg-muted/30 p-3">
                    <p className="text-muted-foreground">Pixel & CAPI</p>
                    <p className="mt-1 font-bold text-foreground">
                      {diagResult.pixelConfigured ? "البكسل مضبوط" : "البكسل مفقود"} ·{" "}
                      {diagResult.capiConfigured ? "CAPI جاهز" : "CAPI غير جاهز"}
                    </p>
                  </div>
                  <div className="rounded-xl border border-border bg-muted/30 p-3">
                    <p className="text-muted-foreground">الكتالوج</p>
                    <p className="mt-1 font-bold text-foreground">
                      {diagResult.catalogConfigured
                        ? `مرتبط (${diagResult.catalogsCount} مكتشف)`
                        : "غير محدد بعد"}
                    </p>
                  </div>
                </div>

                {diagResult.issues.length > 0 && (
                  <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-3.5 text-xs space-y-1.5">
                    <p className="font-bold text-amber-800 dark:text-amber-300">الملاحظات المكتشفة:</p>
                    <ul className="list-inside list-disc space-y-1 text-foreground">
                      {diagResult.issues.map((issue, idx) => (
                        <li key={idx}>{issue}</li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      )}

      {/* ===================== TAB 2: PAGES & INSTAGRAM ===================== */}
      {activeTab === "pages" && (
        <div className="space-y-5">
          <div className="flex flex-col justify-between gap-3 md:flex-row md:items-center">
            <div>
              <h2 className="text-base font-bold text-foreground">صفحات Facebook وInstagram المكتشفة</h2>
              <p className="text-xs text-muted-foreground">
                اختر الصفحة الرئيسية للمتجر لتحديث بياناتها تلقائياً وربط حساب إنستغرام المرتبط بها.
              </p>
            </div>
            <div className="flex items-center gap-2">
              <div className="relative w-60">
                <Search className="absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                <input
                  type="text"
                  value={pageSearch}
                  onChange={(e) => setPageSearch(e.target.value)}
                  placeholder="بحث في الصفحات…"
                  className="w-full rounded-xl border border-input bg-background py-2 pl-3 pr-9 text-xs outline-none focus:border-primary"
                />
              </div>
              <button
                type="button"
                onClick={handleSyncAssets}
                disabled={syncingAssets}
                className="inline-flex items-center gap-1.5 rounded-xl border border-border bg-card px-3 py-2 text-xs font-semibold hover:bg-muted disabled:opacity-50"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${syncingAssets ? "animate-spin" : ""}`} />
                تحديث
              </button>
            </div>
          </div>

          {filteredPages.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-border bg-card p-10 text-center text-xs text-muted-foreground">
              لم يتم العثور على صفحات. سجّل الدخول عبر Meta أو اضغط «مزامنة الأصول».
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
              {filteredPages.map((page) => {
                const isSelected = form.page_id === page.id;
                const ig = page.instagram_account;
                return (
                  <div
                    key={page.id}
                    className={`space-y-4 rounded-2xl border p-5 shadow-sm transition ${
                      isSelected ? "border-primary bg-card" : "border-border bg-card"
                    }`}
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex items-center gap-3">
                        {page.picture_url ? (
                          <img
                            src={page.picture_url}
                            alt={page.name}
                            className="h-12 w-12 rounded-xl border border-border object-cover"
                          />
                        ) : (
                          <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-primary/10 font-bold text-primary">
                            {page.name.slice(0, 1)}
                          </div>
                        )}
                        <div>
                          <div className="flex flex-wrap items-center gap-2">
                            <h3 className="text-sm font-bold text-foreground">{page.name}</h3>
                            {isSelected && (
                              <span className="rounded-md bg-primary/10 px-2 py-0.5 text-[11px] font-semibold text-primary">
                                الرئيسية
                              </span>
                            )}
                          </div>
                          <p className="mt-0.5 text-xs text-muted-foreground tabular-nums">
                            {page.id}
                            {page.category ? ` · ${page.category}` : ""}
                            {page.followers_count != null
                              ? ` · ${page.followers_count.toLocaleString()} متابع`
                              : ""}
                          </p>
                        </div>
                      </div>

                      {!isSelected ? (
                        <button
                          type="button"
                          onClick={() => handleSelectPage(page.id)}
                          className="rounded-xl border border-border bg-background px-3 py-1.5 text-xs font-semibold hover:bg-primary hover:text-primary-foreground transition"
                        >
                          اعتماد
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={handleSyncPageProfile}
                          disabled={syncingPageProfile}
                          className="inline-flex items-center gap-1 rounded-xl border border-primary/30 bg-primary/10 px-3 py-1.5 text-xs font-semibold text-primary hover:bg-primary/20 disabled:opacity-50"
                        >
                          <Sparkles className="h-3.5 w-3.5" />
                          {syncingPageProfile ? "جاري التحديث…" : "تحديث بيانات المتجر"}
                        </button>
                      )}
                    </div>

                    {ig ? (
                      <div className="flex items-center gap-3 rounded-xl border border-border bg-muted/30 p-3">
                        <Instagram className="h-4 w-4 text-pink-600 shrink-0" />
                        <div className="text-xs">
                          <p className="font-bold text-foreground" dir="ltr">
                            @{ig.username}
                          </p>
                          <p className="text-muted-foreground tabular-nums">
                            Instagram للأعمال · {ig.id}
                            {ig.followers_count != null
                              ? ` · ${ig.followers_count.toLocaleString()} متابع`
                              : ""}
                          </p>
                        </div>
                      </div>
                    ) : (
                      <p className="text-xs text-muted-foreground">
                        لا يوجد حساب إنستغرام احترافي مرتبط بهذه الصفحة.
                      </p>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* ===================== TAB 3: AD ACCOUNTS ===================== */}
      {activeTab === "ads" && (
        <div className="space-y-5">
          <div className="flex flex-col justify-between gap-3 md:flex-row md:items-center">
            <div>
              <h2 className="text-base font-bold text-foreground">الحسابات الإعلانية المكتشفة</h2>
              <p className="text-xs text-muted-foreground">
                اختر الحساب الإعلاني المعتمد لتقارير الإنفاق ونشر الحملات.
              </p>
            </div>
            <div className="relative w-64">
              <Search className="absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <input
                type="text"
                value={adAccountSearch}
                onChange={(e) => setAdAccountSearch(e.target.value)}
                placeholder="بحث في الحسابات الإعلانية…"
                className="w-full rounded-xl border border-input bg-background py-2 pl-3 pr-9 text-xs outline-none focus:border-primary"
              />
            </div>
          </div>

          {filteredAdAccounts.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-border bg-card p-10 text-center text-xs text-muted-foreground">
              لم يتم اكتشاف حسابات إعلانية بعد.
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
              {filteredAdAccounts.map((account) => {
                const isSelected = form.ad_account_id === account.id;
                return (
                  <div
                    key={account.id}
                    className={`space-y-4 rounded-2xl border bg-card p-5 shadow-sm ${
                      isSelected ? "border-primary" : "border-border"
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <h3 className="text-sm font-bold text-foreground">{account.name}</h3>
                        <p className="mt-0.5 font-mono text-xs text-muted-foreground tabular-nums">
                          {account.id} · {account.currency}
                        </p>
                      </div>
                      <span
                        className={`rounded-md px-2 py-0.5 text-[11px] font-semibold ${
                          account.account_status === 1
                            ? "bg-emerald-500/10 text-emerald-700 dark:text-emerald-400"
                            : "bg-amber-500/10 text-amber-700 dark:text-amber-400"
                        }`}
                      >
                        {account.account_status_label || "نشط"}
                      </span>
                    </div>

                    {account.amount_spent && (
                      <p className="text-xs text-muted-foreground tabular-nums">
                        إجمالي الإنفاق:{" "}
                        <strong className="text-foreground">
                          {Number(account.amount_spent).toLocaleString()} {account.currency}
                        </strong>
                      </p>
                    )}

                    <div className="flex items-center gap-2 border-t border-border pt-3">
                      {!isSelected ? (
                        <button
                          type="button"
                          onClick={() => handleSelectAdAccount(account.id)}
                          className="flex-1 rounded-xl border border-border bg-background py-2 text-xs font-semibold hover:bg-primary hover:text-primary-foreground transition"
                        >
                          اعتماد للمتجر
                        </button>
                      ) : (
                        <Link
                          to="/admin/ads"
                          className="flex-1 rounded-xl bg-primary py-2 text-center text-xs font-semibold text-primary-foreground transition hover:opacity-90"
                        >
                          إدارة الحملات
                        </Link>
                      )}
                      <a
                        href={`https://adsmanager.facebook.com/adsmanager/manage/campaigns?act=${account.account_id}`}
                        target="_blank"
                        rel="noreferrer"
                        className="rounded-xl border border-border p-2 text-muted-foreground hover:text-foreground"
                        title="فتح في Meta Ads Manager"
                      >
                        <ExternalLink className="h-4 w-4" />
                      </a>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* ===================== TAB 4: BUSINESS PORTFOLIOS, CATALOGS & XML FEED ===================== */}
      {activeTab === "business" && (
        <div className="space-y-6">
          {/* Automated XML Feed Card */}
          <div className="rounded-2xl border border-border bg-card p-6 shadow-sm space-y-4">
            <div className="flex items-start gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
                <Rss className="h-5 w-5" />
              </div>
              <div>
                <h2 className="text-base font-bold text-foreground">
                  رابط خلاصة الكتالوج التلقائية المجدولة (Scheduled RSS / XML Feed)
                </h2>
                <p className="mt-0.5 text-xs text-muted-foreground">
                  انسخ هذا الرابط وأضفه في <b>Meta Commerce Manager &gt; Data Sources &gt; Scheduled Feed</b> ليبقى الكتالوج محدثاً تلقائياً كل ساعة بالأسعار والمخزون ومعرّفات <code>retailer_id</code> المطابقة للبكسل.
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border bg-muted/30 p-3 font-mono text-xs">
              <span className="truncate text-foreground" dir="ltr">
                {xmlFeedUrl}
              </span>
              <div className="flex items-center gap-2 font-sans">
                <button
                  type="button"
                  onClick={() => copyToClipboard(xmlFeedUrl, "xml-feed")}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-background px-3 py-1.5 text-xs font-semibold hover:bg-muted"
                >
                  {copiedKey === "xml-feed" ? (
                    <Check className="h-3.5 w-3.5 text-emerald-600" />
                  ) : (
                    <Copy className="h-3.5 w-3.5" />
                  )}
                  نسخ الرابط
                </button>
                <a
                  href={xmlFeedUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 rounded-lg border border-border bg-background px-3 py-1.5 text-xs font-semibold text-primary hover:bg-muted"
                >
                  معاينة XML
                  <ExternalLink className="h-3.5 w-3.5" />
                </a>
              </div>
            </div>
          </div>

          {/* Catalog Selector Card */}
          <div className="rounded-2xl border border-border bg-card p-6 shadow-sm space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-base font-bold text-foreground">كتالوج منتجات Meta (Catalog ID)</h2>
                <p className="text-xs text-muted-foreground">
                  الكتالوج المعتمد للمزامنة الفورية عبر API من صفحة «منتجات الإعلانات».
                </p>
              </div>
              {form.catalog_id && (
                <span className="rounded-md bg-emerald-500/10 px-2.5 py-1 font-mono text-xs font-semibold text-emerald-700 dark:text-emerald-400">
                  النشط: {form.catalog_name || form.catalog_id} (#{form.catalog_id})
                </span>
              )}
            </div>

            {(form.discovered_catalogs || []).length > 0 && (
              <div className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-3">
                {(form.discovered_catalogs || []).map((cat) => {
                  const isSelected = form.catalog_id === cat.id;
                  return (
                    <div
                      key={cat.id}
                      className={`flex items-center justify-between gap-3 rounded-xl border p-3.5 ${
                        isSelected ? "border-primary bg-primary/5" : "border-border bg-muted/20"
                      }`}
                    >
                      <div className="min-w-0">
                        <p className="truncate text-xs font-bold text-foreground">{cat.name}</p>
                        <p className="font-mono text-[11px] text-muted-foreground">
                          {cat.id}
                          {cat.product_count != null ? ` · ${cat.product_count} منتج` : ""}
                        </p>
                      </div>
                      <button
                        type="button"
                        disabled={isSelected || savingCatalog}
                        onClick={() => handleSelectCatalog(cat.id, cat.name)}
                        className="shrink-0 rounded-lg border border-border bg-background px-3 py-1.5 text-xs font-semibold hover:bg-primary hover:text-primary-foreground disabled:opacity-50"
                      >
                        {isSelected ? "معتمد" : "اعتماد"}
                      </button>
                    </div>
                  );
                })}
              </div>
            )}

            <div className="flex flex-wrap items-end gap-2 border-t border-border pt-4">
              <div className="flex-1 min-w-[220px] space-y-1">
                <label className="text-xs font-semibold text-foreground">
                  ربط معرّف كتالوج يدوياً (من Commerce Manager)
                </label>
                <input
                  type="text"
                  dir="ltr"
                  value={manualCatalogId}
                  onChange={(e) => setManualCatalogId(e.target.value.replace(/\D/g, ""))}
                  placeholder="مثال: 123456789012345"
                  className={`${inputClass} font-mono`}
                />
              </div>
              <button
                type="button"
                disabled={savingCatalog || manualCatalogId.length < 5}
                onClick={() => handleSelectCatalog(manualCatalogId)}
                className="rounded-xl bg-primary px-4 py-2.5 text-xs font-semibold text-primary-foreground transition hover:opacity-90 disabled:opacity-50"
              >
                {savingCatalog ? "جارٍ الربط…" : "حفظ معرّف الكتالوج"}
              </button>
            </div>
          </div>

          {/* Business Portfolios */}
          <div className="space-y-3">
            <h3 className="text-sm font-bold text-foreground">
              محافظ الأعمال المكتشفة ({form.discovered_businesses?.length || 0})
            </h3>
            {(form.discovered_businesses || []).length === 0 ? (
              <div className="rounded-2xl border border-dashed border-border bg-card p-8 text-center text-xs text-muted-foreground">
                لم يتم اكتشاف محافظ أعمال. يمكنك الاستمرار باستخدام الحساب الإعلاني والكتالوج المباشر.
              </div>
            ) : (
              <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
                {(form.discovered_businesses || []).map((biz) => (
                  <div
                    key={biz.id}
                    className="space-y-3 rounded-2xl border border-border bg-card p-5 shadow-sm"
                  >
                    <div className="flex items-center justify-between">
                      <Layers className="h-4 w-4 text-primary" />
                      <span className="rounded-md bg-muted px-2 py-0.5 text-[11px] font-semibold text-muted-foreground">
                        {biz.verification_status === "verified" ? "موثق ✓" : "غير موثق"}
                      </span>
                    </div>
                    <div>
                      <h4 className="text-sm font-bold text-foreground">{biz.name}</h4>
                      <p className="mt-0.5 font-mono text-xs text-muted-foreground">{biz.id}</p>
                    </div>
                    <a
                      href={`https://business.facebook.com/settings?business_id=${biz.id}`}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 text-xs font-semibold text-primary hover:underline"
                    >
                      فتح في Business Suite <ExternalLink className="h-3 w-3" />
                    </a>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* ===================== TAB 5: PERMISSIONS ===================== */}
      {activeTab === "permissions" && (
        <div className="space-y-5">
          <div>
            <h2 className="text-base font-bold text-foreground">صلاحيات الوصول الممنوحة (OAuth Scopes)</h2>
            <p className="text-xs text-muted-foreground">
              التحقق من الصلاحيات اللازمة لإدارة الصفحات والحسابات الإعلانية والكتالوج.
            </p>
          </div>

          {(form.permissions || []).length === 0 ? (
            <div className="rounded-2xl border border-dashed border-border bg-card p-10 text-center text-xs text-muted-foreground">
              لا توجد صلاحيات OAuth مسجلة بعد.
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
              {(form.permissions || []).map((perm: MetaPermissionItem) => {
                const isGranted = perm.status === "granted";
                return (
                  <div
                    key={perm.permission}
                    className={`space-y-2 rounded-2xl border p-4 shadow-sm ${
                      isGranted ? "border-border bg-card" : "border-destructive/30 bg-destructive/5"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-xs font-bold text-foreground" dir="ltr">
                        {perm.permission}
                      </span>
                      <span
                        className={`rounded-md px-2 py-0.5 text-[11px] font-semibold ${
                          isGranted
                            ? "bg-emerald-500/10 text-emerald-700 dark:text-emerald-400"
                            : "bg-destructive/10 text-destructive"
                        }`}
                      >
                        {isGranted ? "ممنوحة ✓" : "مرفوضة ✕"}
                      </span>
                    </div>
                    <p className="text-xs text-muted-foreground">
                      {perm.description || "صلاحية للوصول لبيانات Meta"}
                    </p>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* ===================== TAB 6: TRACKING (PIXEL & CAPI) ===================== */}
      {activeTab === "tracking" && (
        <div className="space-y-6">
          {/* Configuration Form */}
          <div className="rounded-2xl border border-border bg-card p-6 shadow-sm space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-base font-bold text-foreground">
                  إعدادات Meta Pixel وConversions API (CAPI)
                </h2>
                <p className="text-xs text-muted-foreground">
                  توحيد معرّفات المنتجات وإزالة التكرار التلقائي بين المتصفح والخادم (Deduplication).
                </p>
              </div>
              <span className="rounded-md bg-emerald-500/10 px-2.5 py-1 text-xs font-semibold text-emerald-700 dark:text-emerald-400 tabular-nums">
                جاهزية EMQ للطلبات المدفوعة: {capiReadiness.covered}/{capiReadiness.total} (
                {capiReadiness.level === "high"
                  ? "عالية"
                  : capiReadiness.level === "medium"
                    ? "متوسطة"
                    : "منخفضة"}
                )
              </span>
            </div>

            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-foreground">
                  معرّف Meta Pixel / Dataset ID
                </label>
                <input
                  type="text"
                  dir="ltr"
                  value={form.pixel_id || ""}
                  onChange={(e) => setForm({ ...form, pixel_id: e.target.value })}
                  placeholder="2238981283326658"
                  className={`${inputClass} font-mono`}
                />
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-foreground">
                  رمز اختبار الأحداث (Test Event Code)
                </label>
                <input
                  type="text"
                  dir="ltr"
                  value={form.test_event_code || ""}
                  onChange={(e) => setForm({ ...form, test_event_code: e.target.value })}
                  placeholder="TEST36973"
                  className={`${inputClass} font-mono`}
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <label className="text-xs font-semibold text-foreground">
                  رمز وصول Conversions API الدائم (System User Token)
                </label>
                {form.has_capi_token && (
                  <span className="text-[11px] font-semibold text-emerald-600 dark:text-emerald-400">
                    محفوظ بأمان على الخادم ✓
                  </span>
                )}
              </div>
              <div className="relative">
                <input
                  type={showSecret ? "text" : "password"}
                  dir="ltr"
                  value={form.capi_token || ""}
                  onChange={(e) => setForm({ ...form, capi_token: e.target.value })}
                  placeholder={
                    form.has_capi_token
                      ? "•••••••••••• (اتركه فارغاً للإبقاء على التوكن المحفوظ)"
                      : "EAA..."
                  }
                  className={`${inputClass} pl-10 font-mono`}
                />
                <button
                  type="button"
                  onClick={() => setShowSecret((s) => !s)}
                  className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                >
                  {showSecret ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3 border-t border-border pt-4 md:grid-cols-3">
              <label className="flex cursor-pointer items-center gap-2.5 rounded-xl border border-border bg-muted/20 p-3 text-xs font-semibold">
                <input
                  type="checkbox"
                  checked={form.track_purchases}
                  onChange={(e) => setForm({ ...form, track_purchases: e.target.checked })}
                  className="h-4 w-4 rounded accent-primary"
                />
                تتبع عمليات الشراء (Purchase)
              </label>
              <label className="flex cursor-pointer items-center gap-2.5 rounded-xl border border-border bg-muted/20 p-3 text-xs font-semibold">
                <input
                  type="checkbox"
                  checked={form.track_add_to_cart}
                  onChange={(e) => setForm({ ...form, track_add_to_cart: e.target.checked })}
                  className="h-4 w-4 rounded accent-primary"
                />
                تتبع الإضافة للسلة (AddToCart)
              </label>
              <label className="flex cursor-pointer items-center gap-2.5 rounded-xl border border-border bg-muted/20 p-3 text-xs font-semibold">
                <input
                  type="checkbox"
                  checked={form.track_view_content}
                  onChange={(e) => setForm({ ...form, track_view_content: e.target.checked })}
                  className="h-4 w-4 rounded accent-primary"
                />
                تتبع مشاهدة المنتجات (ViewContent)
              </label>
            </div>

            <div className="flex justify-end">
              <button
                type="button"
                onClick={() => saveMutation.mutate(form)}
                disabled={saveMutation.isPending}
                className="inline-flex items-center gap-1.5 rounded-xl bg-primary px-5 py-2.5 text-xs font-semibold text-primary-foreground transition hover:opacity-90 disabled:opacity-50"
              >
                <Check className="h-4 w-4" />
                {saveMutation.isPending ? "جاري الحفظ…" : "حفظ إعدادات التتبع"}
              </button>
            </div>
          </div>

          {/* Real Admin CAPI Test Event Sender */}
          <div className="rounded-2xl border border-border bg-card p-6 shadow-sm space-y-4">
            <div>
              <h3 className="flex items-center gap-2 text-sm font-bold text-foreground">
                <Send className="h-4 w-4 text-primary" />
                اختبار إرسال حدث حقيقي إلى Meta Conversions API
              </h3>
              <p className="mt-0.5 text-xs text-muted-foreground">
                يرسل حدثاً فعلياً من الخادم إلى Events Manager (Test Events) باستخدام رمز الاختبار ويعيد تأكيد Meta.
                {form.last_capi_status ? ` · آخر نتيجة: ${form.last_capi_status}` : ""}
              </p>
            </div>

            <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
              <div className="space-y-1">
                <label className="text-xs font-semibold text-foreground">نوع الحدث</label>
                <select
                  value={testEventType}
                  onChange={(e) => setTestEventType(e.target.value as TestEventType)}
                  className={inputClass}
                >
                  <option value="Purchase">شراء (Purchase)</option>
                  <option value="AddToCart">إضافة للسلة (AddToCart)</option>
                  <option value="ViewContent">مشاهدة منتج (ViewContent)</option>
                  <option value="InitiateCheckout">بدء الدفع (InitiateCheckout)</option>
                </select>
              </div>
              <div className="space-y-1">
                <label className="text-xs font-semibold text-foreground">القيمة التجريبية</label>
                <input
                  type="number"
                  value={testAmount}
                  onChange={(e) => setTestAmount(Number(e.target.value))}
                  className={`${inputClass} tabular-nums`}
                />
              </div>
              <div className="space-y-1">
                <label className="text-xs font-semibold text-foreground">العملة</label>
                <select
                  value={testCurrency}
                  onChange={(e) => setTestCurrency(e.target.value)}
                  className={inputClass}
                >
                  <option value="SAR">ريال سعودي (SAR)</option>
                  <option value="USD">دولار أمريكي (USD)</option>
                  <option value="AED">درهم إماراتي (AED)</option>
                  <option value="YER">ريال يمني (YER)</option>
                </select>
              </div>
            </div>

            <div className="flex justify-end">
              <button
                type="button"
                onClick={handleSendTestEvent}
                disabled={testingCapi}
                className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-5 py-2.5 text-xs font-semibold text-white transition hover:bg-emerald-700 disabled:opacity-50"
              >
                <Send className={`h-3.5 w-3.5 ${testingCapi ? "animate-spin" : ""}`} />
                {testingCapi ? "جاري الإرسال إلى Meta…" : "إرسال الحدث التجريبي الآن"}
              </button>
            </div>
          </div>

          {/* Recent Events Log */}
          <div className="rounded-2xl border border-border bg-card p-6 shadow-sm space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-sm font-bold text-foreground">سجل الأحداث الأخيرة (Event Stream)</h3>
                <p className="text-xs text-muted-foreground">
                  الأحداث المسجلة مع Event ID للمطابقة ومنع التكرار.
                </p>
              </div>
              {recentEvents.length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    clearRecentMetaEvents();
                    setRecentEvents([]);
                    toast.success("تم مسح السجل");
                  }}
                  className="text-xs font-semibold text-destructive hover:underline"
                >
                  مسح السجل
                </button>
              )}
            </div>

            {recentEvents.length === 0 ? (
              <p className="rounded-xl border border-dashed border-border py-8 text-center text-xs text-muted-foreground">
                لم تُسجل أحداث بعد. أرسل حدثاً تجريبياً أعلاه لمشاهدته فوراً.
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-right text-xs">
                  <thead className="border-b border-border text-muted-foreground">
                    <tr>
                      <th className="pb-2.5 font-semibold">الحدث</th>
                      <th className="pb-2.5 font-semibold">Event ID</th>
                      <th className="pb-2.5 font-semibold">الحالة</th>
                      <th className="pb-2.5 font-semibold">الوقت</th>
                      <th className="pb-2.5 font-semibold">القيمة</th>
                      <th className="pb-2.5 font-semibold">الحمولة</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border tabular-nums">
                    {recentEvents.map((evt, idx) => (
                      <tr key={idx} className="hover:bg-muted/20">
                        <td className="py-2.5 font-bold text-foreground">{evt.eventName}</td>
                        <td className="py-2.5 font-mono text-muted-foreground">{evt.eventId}</td>
                        <td className="py-2.5">
                          <span
                            className={`rounded-md px-2 py-0.5 text-[11px] font-semibold ${
                              evt.status === "success"
                                ? "bg-emerald-500/10 text-emerald-700 dark:text-emerald-400"
                                : "bg-destructive/10 text-destructive"
                            }`}
                          >
                            {evt.status === "success" ? "نجح" : "فشل"}
                          </span>
                        </td>
                        <td className="py-2.5 text-muted-foreground">
                          {new Date(evt.timestamp).toLocaleTimeString("ar-SA")}
                        </td>
                        <td className="py-2.5 font-semibold">
                          {evt.value ? `${evt.value} ${evt.currency || ""}` : "—"}
                        </td>
                        <td className="py-2.5">
                          <button
                            type="button"
                            onClick={() => setSelectedEventPayload(evt)}
                            className="font-semibold text-primary hover:underline"
                          >
                            عرض
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {selectedEventPayload && (
            <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm">
              <div className="w-full max-w-lg space-y-4 rounded-2xl border border-border bg-card p-6 shadow-xl">
                <div className="flex items-center justify-between">
                  <h4 className="text-sm font-bold text-foreground">
                    تفاصيل حدث: {selectedEventPayload.eventName}
                  </h4>
                  <button
                    type="button"
                    onClick={() => setSelectedEventPayload(null)}
                    className="text-muted-foreground hover:text-foreground"
                  >
                    ✕
                  </button>
                </div>
                <pre
                  className="max-h-80 overflow-x-auto rounded-xl border border-border bg-muted/40 p-4 font-mono text-xs text-foreground"
                  dir="ltr"
                >
                  {JSON.stringify(selectedEventPayload, null, 2)}
                </pre>
                <div className="flex justify-end">
                  <button
                    type="button"
                    onClick={() => setSelectedEventPayload(null)}
                    className="rounded-xl border border-border bg-background px-4 py-2 text-xs font-semibold hover:bg-muted"
                  >
                    إغلاق
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* ===================== TAB 7: APP SETTINGS ===================== */}
      {activeTab === "app_settings" && (
        <div className="space-y-6">
          {form.env_override_active && (
            <div className="flex items-start gap-2.5 rounded-2xl border border-amber-500/30 bg-amber-500/10 p-4 text-xs text-amber-900 dark:text-amber-300">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
              <div>
                <p className="font-bold">متغيرات بيئة الخادم (ENV) مفعّلة حالياً</p>
                <p className="mt-0.5 opacity-90">
                  تأخذ المتغيرات البيئية <code>META_APP_ID</code> و<code>META_APP_SECRET</code> أولوية على القيم المحفوظة في قاعدة البيانات. لتعديلها من هنا، أزلها من متغيرات البيئة أولاً.
                </p>
              </div>
            </div>
          )}

          {/* App Credentials */}
          <div className="rounded-2xl border border-border bg-card p-6 shadow-sm space-y-5">
            <div className="flex items-center gap-2">
              <Lock className="h-4 w-4 text-primary" />
              <h2 className="text-base font-bold text-foreground">بيانات اعتماد تطبيق Meta (App Credentials)</h2>
            </div>

            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-foreground">
                  معرّف التطبيق (Meta App ID)
                </label>
                <input
                  type="text"
                  dir="ltr"
                  value={appIdInput}
                  onChange={(e) => setAppIdInput(e.target.value)}
                  placeholder="1083948293849102"
                  className={`${inputClass} font-mono`}
                />
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-foreground">
                  الرمز السري للتطبيق (Meta App Secret)
                </label>
                <div className="relative">
                  <input
                    type={showSecret ? "text" : "password"}
                    dir="ltr"
                    value={appSecretInput}
                    onChange={(e) => setAppSecretInput(e.target.value)}
                    placeholder={
                      form.has_secret ? "•••••••••••• (محفوظ على الخادم)" : "أدخل الرمز السري"
                    }
                    className={`${inputClass} pl-10 font-mono`}
                  />
                  <button
                    type="button"
                    onClick={() => setShowSecret((s) => !s)}
                    className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                  >
                    {showSecret ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </div>
            </div>

            <div className="flex justify-end">
              <button
                type="button"
                onClick={handleSaveAppKeys}
                disabled={savingKeys}
                className="inline-flex items-center gap-1.5 rounded-xl bg-primary px-5 py-2.5 text-xs font-semibold text-primary-foreground transition hover:opacity-90 disabled:opacity-50"
              >
                <Check className="h-4 w-4" />
                {savingKeys ? "جاري الحفظ…" : "حفظ بيانات التطبيق"}
              </button>
            </div>
          </div>

          {/* Single Valid OAuth Redirect URI */}
          <div className="rounded-2xl border border-border bg-card p-6 shadow-sm space-y-4">
            <h3 className="flex items-center gap-2 text-sm font-bold text-foreground">
              <Copy className="h-4 w-4 text-primary" />
              رابط إعادة التوجيه المصرح به (Valid OAuth Redirect URI)
            </h3>
            <p className="text-xs text-muted-foreground">
              أضف هذا الرابط المعتمد فقط في <b>Facebook Login for Business &gt; Settings &gt; Valid OAuth Redirect URIs</b>:
            </p>
            <div className="flex items-center justify-between gap-3 rounded-xl border border-border bg-muted/30 p-3 font-mono text-xs">
              <span className="truncate text-foreground" dir="ltr">
                {callbackUrl}
              </span>
              <button
                type="button"
                onClick={() => copyToClipboard(callbackUrl, "cb1")}
                className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-border bg-background px-3 py-1.5 font-sans text-xs font-semibold hover:bg-muted"
              >
                {copiedKey === "cb1" ? (
                  <Check className="h-3.5 w-3.5 text-emerald-600" />
                ) : (
                  <Copy className="h-3.5 w-3.5" />
                )}
                نسخ
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
