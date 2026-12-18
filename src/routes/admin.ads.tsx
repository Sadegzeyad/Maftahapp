import { useState, useMemo, useEffect, useRef } from "react";
import { useServerFn } from "@tanstack/react-start";
import { Button } from "@/components/ui/button";
import { MetaCloudPanel } from "@/components/admin/MetaCloudPanel";
import { MetaLiveReports } from "@/components/admin/MetaLiveReports";
import { MetaAudiencesPanel } from "@/components/admin/MetaAudiencesPanel";
import { MetaAbTestingStudio } from "@/components/admin/MetaAbTestingStudio";
import { generateAdCopy } from "@/lib/meta/ads-tools.functions";
import { createMetaWebsiteAd, searchMetaInterests } from "@/lib/meta/cloud.functions";
import { dailyBudgetSchema } from "@/lib/meta/ads-validation";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { showConfirm } from "@/components/admin/ConfirmModal";
import {
  Megaphone,
  PlusCircle,
  BarChart3,
  ListFilter,
  Globe2,
  Users,
  Target,
  DollarSign,
  TrendingUp,
  Layers,
  ExternalLink,
  Smartphone,
  Facebook,
  Instagram,
  ShoppingBag,
  Search,
  Trash2,
  X,
  MessageCircle,
  Sparkles,
  FlaskConical,
} from "lucide-react";
import { useProducts, useCategories, priceOf } from "@/lib/store";
import { useCurrency } from "@/lib/currency";
import { SmartImage } from "@/components/SmartImage";
import { fallbackFor } from "@/lib/images";
import { resolvePublicMediaUrl } from "@/lib/media-url";
import { getMetaConfig, getMetaCampaigns, saveMetaCampaigns } from "@/lib/meta/storage";

import type {
  MetaCampaign,
  MetaObjective,
  MetaPlatform,
  MetaBudgetType,
  MetaGender,
  MetaTargeting,
} from "@/lib/meta/types";

type AdsTab = "campaigns" | "create" | "ab" | "audiences" | "reports";

type AdsSearch = {
  tab?: AdsTab | undefined;
  products?: string | undefined;
};

export const Route = createFileRoute("/admin/ads")({
  validateSearch: (search: Record<string, unknown>): AdsSearch => ({
    tab:
      search["tab"] === "create" ||
      search["tab"] === "ab" ||
      search["tab"] === "audiences" ||
      search["tab"] === "reports"
        ? search["tab"]
        : "campaigns",
    products: typeof search["products"] === "string" ? search["products"] : undefined,
  }),
  head: () => ({
    meta: [
      { title: "إعلانات مفتاح الجمال | لوحة التحكم" },
      { name: "description", content: "إدارة حملات مفتاح الجمال، النشر إلى Meta، وتحليل الأداء." },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: AdsManagementPage,
});

function AdsManagementPage() {
  const qc = useQueryClient();
  const generateCopy = useServerFn(generateAdCopy);
  const publishAdFn = useServerFn(createMetaWebsiteAd);
  const searchInterestsFn = useServerFn(searchMetaInterests);

  const [slide, setSlide] = useState(0);
  const touchX = useRef(0);
  const [adType, setAdType] = useState<"store" | "whatsapp">("store");
  const [whatsappNumber, setWhatsappNumber] = useState("");
  const [adHeadline, setAdHeadline] = useState("");
  const [adText, setAdText] = useState("");
  const [customMedia, setCustomMedia] = useState<{ url: string; video: boolean } | null>(null);
  useEffect(
    () => () => {
      if (customMedia) URL.revokeObjectURL(customMedia.url);
    },
    [customMedia],
  );

  const searchParams = Route.useSearch();
  const navigate = useNavigate();
  const { symbol } = useCurrency();

  const [activeTab, setActiveTab] = useState<AdsTab>(
    searchParams.tab || "campaigns",
  );

  const { data: config } = useQuery({
    queryKey: ["meta-settings"],
    queryFn: getMetaConfig,
  });

  const { data: campaigns = [] } = useQuery({
    queryKey: ["meta-campaigns"],
    queryFn: getMetaCampaigns,
  });

  const { data: products = [] } = useProducts();
  const { data: categories = [] } = useCategories();

  useEffect(() => {
    if (searchParams.tab) {
      setActiveTab(searchParams.tab);
    }
  }, [searchParams.tab]);

  // Campaign Creator State
  const [campaignName, setCampaignName] = useState(
    `حملة ترويجية — ${new Date().toLocaleDateString("ar-SA")}`,
  );
  const [objective, setObjective] = useState<MetaObjective>("OUTCOME_SALES");
  const [productSelectionType, setProductSelectionType] = useState<
    "single" | "multiple" | "category" | "all_catalog"
  >(searchParams.products ? "multiple" : "all_catalog");
  const [selectedProductIds, setSelectedProductIds] = useState<string[]>(
    searchParams.products ? searchParams.products.split(",").filter(Boolean) : [],
  );
  const [selectedCategoryId, setSelectedCategoryId] = useState<string>("");
  const [isDynamicCatalog, setIsDynamicCatalog] = useState(true);
  const [platforms, setPlatforms] = useState<MetaPlatform[]>(["facebook", "instagram"]);
  const [budgetType, setBudgetType] = useState<MetaBudgetType>("daily");
  const [budgetAmount, setBudgetAmount] = useState<number>(2);
  const [startDate, setStartDate] = useState(new Date().toISOString().split("T")[0] ?? "");
  const [endDate, setEndDate] = useState<string>("");
  const [hasEndDate, setHasEndDate] = useState(false);

  // Audience Targeting
  const [targetCountries, setTargetCountries] = useState<string[]>(["YE"]);
  const [ageMin, setAgeMin] = useState(18);
  const [ageMax, setAgeMax] = useState(50);
  const [gender, setGender] = useState<MetaGender>("female");
  const [interests, setInterests] = useState<string[]>([
    "مستحضرات التجميل",
    "العناية بالبشرة",
    "المكياج",
  ]);
  const [interestInput, setInterestInput] = useState("");
  const [metaInterestQuery, setMetaInterestQuery] = useState("");
  const [metaInterestResults, setMetaInterestResults] = useState<
    Array<{ id: string; name: string; audienceMax: number | null }>
  >([]);
  const [selectedMetaInterests, setSelectedMetaInterests] = useState<
    Array<{ id: string; name: string }>
  >([]);

  const [previewPlatform, setPreviewPlatform] = useState<"instagram" | "facebook">("instagram");

  const copyMutation = useMutation({
    mutationFn: (id: string) => generateCopy({ data: { productId: id } }),
    onSuccess: (copy) => {
      setAdHeadline(copy.headline.slice(0, 40));
      setAdText(copy.text.slice(0, 125));
      if (copy.interests?.length) setInterests(copy.interests);
      toast.success("تم توليد النص الإعلاني بنجاح");
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const interestSearchMutation = useMutation({
    mutationFn: (q: string) => searchInterestsFn({ data: { query: q } }),
    onSuccess: (list) => {
      setMetaInterestResults(list);
      if (list.length === 0) toast.info("لم يتم العثور على اهتمامات مطابقة في Meta");
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const previewProducts = useMemo(() => {
    if (selectedProductIds.length > 0) {
      return products.filter((p) => selectedProductIds.includes(p.id));
    }
    if (selectedCategoryId) {
      return products.filter((p) => p.category_id === selectedCategoryId);
    }
    return products.slice(0, 4);
  }, [products, selectedProductIds, selectedCategoryId]);

  const activePreviewProduct =
    previewProducts[slide % Math.max(previewProducts.length, 1)] ?? null;

  const buildCampaignRecord = (metaCampaignId?: string): MetaCampaign => {
    const targeting: MetaTargeting = {
      countries: targetCountries.length ? targetCountries : ["YE"],
      cities: [],
      age_min: ageMin,
      age_max: Math.max(ageMin, ageMax),
      genders: gender,
      interests: [
        ...selectedMetaInterests.map((i) => i.name),
        ...interests.filter((x) => !selectedMetaInterests.some((m) => m.name === x)),
      ],
    };
    return {
      id: metaCampaignId || crypto.randomUUID(),
      ...(metaCampaignId ? { meta_campaign_id: metaCampaignId } : {}),
      name: campaignName.trim() || "حملة إعلانية جديدة",
      objective: adType === "whatsapp" ? "OUTCOME_ENGAGEMENT" : objective,
      status: "PAUSED",
      platforms,
      budget_type: budgetType,
      budget_amount: budgetAmount,
      currency: config?.ad_account_currency || "USD",
      start_date: startDate,
      end_date: hasEndDate && endDate ? endDate : null,
      targeting,
      product_selection_type: productSelectionType,
      selected_product_ids: selectedProductIds,
      selected_category_id: selectedCategoryId || null,
      is_dynamic_catalog: isDynamicCatalog,
      draft_creative: { headline: adHeadline, text: adText, ad_type: adType },
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    };
  };

  // Save as local/server draft only
  const saveDraftMutation = useMutation({
    mutationFn: async () => {
      dailyBudgetSchema.parse(budgetAmount);
      const record = buildCampaignRecord();
      await saveMetaCampaigns([record, ...campaigns]);
      return record;
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["meta-campaigns"] });
      toast.success("تم حفظ مسودة الحملة بنجاح");
      setActiveTab("campaigns");
      void navigate({ to: "/admin/ads", search: { tab: "campaigns" } as never });
    },
    onError: (err: Error) => toast.error(err?.message || "تعذر حفظ المسودة"),
  });

  // Publish real PAUSED campaign to Meta (with automatic server rollback on partial failure)
  const publishMetaMutation = useMutation({
    mutationFn: async () => {
      dailyBudgetSchema.parse(budgetAmount);
      const primaryProduct = activePreviewProduct ?? products[0];
      const rawImage = primaryProduct?.images?.[0];
      const imageUrl = rawImage ? resolvePublicMediaUrl(rawImage) ?? rawImage : "";
      if (!imageUrl) {
        throw new Error("اختر منتجاً يحتوي على صورة صالحة للنشر في Meta");
      }

      const headline = (adHeadline.trim() || primaryProduct?.name || "مفتاح الجمال").slice(0, 40);
      const message = (
        adText.trim() ||
        `تسوق ${primaryProduct?.name || "أرقى منتجات التجميل والعناية"} الآن من مفتاح الجمال`
      ).slice(0, 125);
      const origin =
        typeof window !== "undefined" && window.location.origin.startsWith("https://")
          ? window.location.origin
          : "https://ehabstore.com";
      const link = primaryProduct?.slug ? `${origin}/product/${primaryProduct.slug}` : origin;

      const carouselCards =
        adType === "store" && previewProducts.length >= 2
          ? previewProducts
              .filter((p) => Boolean(p.images?.[0]))
              .slice(0, 5)
              .map((p) => ({
                link: `${origin}/product/${p.slug}`,
                imageUrl: resolvePublicMediaUrl(p.images![0]!) ?? p.images![0]!,
                name: p.name.slice(0, 40),
                price: `${priceOf(p)}`,
              }))
          : undefined;

      const res = await publishAdFn({
        data: {
          name: (campaignName.trim() || `إعلان ${headline}`).slice(0, 80),
          dailyBudget: budgetAmount,
          link,
          imageUrl,
          message,
          headline,
          confirmed: true,
          destinationType: adType === "whatsapp" ? "whatsapp" : "website",
          ...(adType === "whatsapp" && whatsappNumber.trim()
            ? { whatsappNumber: whatsappNumber.trim() }
            : {}),
          countries: targetCountries.length ? targetCountries : ["YE"],
          ageMin,
          ageMax: Math.max(ageMin, ageMax),
          gender,
          platforms: platforms.length ? platforms : ["facebook", "instagram"],
          ...(selectedMetaInterests.length ? { interestIds: selectedMetaInterests } : {}),
          ...(carouselCards && carouselCards.length >= 2 ? { cards: carouselCards } : {}),
        },
      });

      const record = buildCampaignRecord(res.campaignId);
      await saveMetaCampaigns([record, ...campaigns]);
      return res;
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["meta-campaigns"] });
      void qc.invalidateQueries({ queryKey: ["meta-cloud-status"] });
      toast.success("تم إنشاء الحملة في Meta بنجاح بحالة متوقفة (PAUSED)");
      setActiveTab("campaigns");
      void navigate({ to: "/admin/ads", search: { tab: "campaigns" } as never });
    },
    onError: (err: Error) => {
      toast.error(err?.message || "تعذر إنشاء الحملة في Meta");
    },
  });

  const deleteDraftMutation = useMutation({
    mutationFn: async (id: string) => {
      await saveMetaCampaigns(campaigns.filter((c) => c.id !== id));
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["meta-campaigns"] });
      toast.success("تم حذف المسودة من السجل المحلي");
    },
  });

  const busy = saveDraftMutation.isPending || publishMetaMutation.isPending;

  return (
    <div dir="rtl" className="mx-auto max-w-6xl space-y-6 pb-24">
      {/* Page Header & Tabs */}
      <div className="flex flex-col gap-4 rounded-2xl border border-border bg-card p-6 shadow-sm md:flex-row md:items-center md:justify-between">
        <div className="flex items-center gap-3">
          <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-primary/10 text-primary">
            <Megaphone className="h-5 w-5" />
          </div>
          <div>
            <h1 className="text-xl font-bold text-foreground">
              إدارة إعلانات Facebook وInstagram
            </h1>
            <p className="text-xs text-muted-foreground">
              إدارة الحملات الحيّة، إنشاء حملات مبيعات أو واتساب، وتحليل العائد الحقيقي مقابل الطلبات.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 rounded-xl border border-border bg-muted/30 p-1">
          <button
            type="button"
            onClick={() => {
              setActiveTab("campaigns");
              void navigate({ to: "/admin/ads", search: { tab: "campaigns" } as never });
            }}
            className={`flex items-center gap-1.5 rounded-lg px-3 py-2 text-xs font-semibold whitespace-nowrap shrink-0 transition ${
              activeTab === "campaigns"
                ? "bg-card text-foreground shadow-sm"
                : "text-muted-foreground hover:text-foreground"
            }`}
          >
            <ListFilter className="h-3.5 w-3.5" />
            الحملات الحالية
          </button>

          <button
            type="button"
            onClick={() => {
              setActiveTab("create");
              void navigate({ to: "/admin/ads", search: { tab: "create" } as never });
            }}
            className={`flex items-center gap-1.5 rounded-lg px-3 py-2 text-xs font-semibold whitespace-nowrap shrink-0 transition ${
              activeTab === "create"
                ? "bg-primary text-primary-foreground shadow-sm"
                : "text-muted-foreground hover:text-foreground"
            }`}
          >
            <PlusCircle className="h-3.5 w-3.5" />
            إنشاء حملة
          </button>

          <button
            type="button"
            onClick={() => {
              setActiveTab("ab");
              void navigate({ to: "/admin/ads", search: { tab: "ab" } as never });
            }}
            className={`flex items-center gap-1.5 rounded-lg px-3 py-2 text-xs font-semibold whitespace-nowrap shrink-0 transition ${
              activeTab === "ab"
                ? "bg-card text-foreground shadow-sm"
                : "text-muted-foreground hover:text-foreground"
            }`}
          >
            <FlaskConical className="h-3.5 w-3.5" />
            اختبار A/B والقوالب
          </button>

          <button
            type="button"
            onClick={() => {
              setActiveTab("audiences");
              void navigate({ to: "/admin/ads", search: { tab: "audiences" } as never });
            }}
            className={`flex items-center gap-1.5 rounded-lg px-3 py-2 text-xs font-semibold whitespace-nowrap shrink-0 transition ${
              activeTab === "audiences"
                ? "bg-card text-foreground shadow-sm"
                : "text-muted-foreground hover:text-foreground"
            }`}
          >
            <Users className="h-3.5 w-3.5" />
            الجماهير المخصصة
          </button>

          <button
            type="button"
            onClick={() => {
              setActiveTab("reports");
              void navigate({ to: "/admin/ads", search: { tab: "reports" } as never });
            }}
            className={`flex items-center gap-1.5 rounded-lg px-3 py-2 text-xs font-semibold whitespace-nowrap shrink-0 transition ${
              activeTab === "reports"
                ? "bg-card text-foreground shadow-sm"
                : "text-muted-foreground hover:text-foreground"
            }`}
          >
            <BarChart3 className="h-3.5 w-3.5" />
            التقارير والتنبيهات
          </button>
        </div>
      </div>

      {/* ===================== TAB 1: CAMPAIGNS (SINGLE PANEL + DRAFTS) ===================== */}
      {activeTab === "campaigns" && (
        <div className="space-y-6">
          <MetaCloudPanel manage />

          {/* Local / Linked Drafts History */}
          {campaigns.length > 0 && (
            <section className="rounded-2xl border border-border bg-card p-5 shadow-sm">
              <div className="mb-3 flex items-center justify-between">
                <div>
                  <h2 className="text-sm font-bold text-foreground">
                    سجل المسودات والحملات المنشأة من المعالج ({campaigns.length})
                  </h2>
                  <p className="text-xs text-muted-foreground">
                    المسودات المحلية والحملات التي تم إرسالها إلى Meta من معالج الإنشاء.
                  </p>
                </div>
              </div>

              <div className="divide-y divide-border rounded-xl border border-border">
                {campaigns.map((c) => (
                  <div
                    key={c.id}
                    className="flex flex-wrap items-center justify-between gap-3 p-3.5 text-xs"
                  >
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-bold text-foreground">{c.name}</span>
                        <span
                          className={`rounded-md px-2 py-0.5 text-[11px] font-semibold ${
                            c.meta_campaign_id
                              ? "bg-emerald-500/10 text-emerald-700 dark:text-emerald-400"
                              : "bg-muted text-muted-foreground"
                          }`}
                        >
                          {c.meta_campaign_id ? "منشورة في Meta (PAUSED)" : "مسودة محلية"}
                        </span>
                      </div>
                      <p className="text-muted-foreground tabular-nums">
                        الميزانية: {c.budget_amount} {c.currency} / يوم · الدول:{" "}
                        {c.targeting.countries.join("، ")} ·{" "}
                        {new Date(c.created_at).toLocaleDateString("ar-SA")}
                      </p>
                    </div>

                    <div className="flex items-center gap-2">
                      {c.meta_campaign_id && (
                        <a
                          href={`https://adsmanager.facebook.com/adsmanager/manage/campaigns?selected_campaign_ids=${c.meta_campaign_id}`}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 rounded-lg border border-border px-2.5 py-1.5 font-semibold text-primary hover:bg-muted"
                        >
                          مدير الإعلانات
                          <ExternalLink className="h-3 w-3" />
                        </a>
                      )}
                      <Button
                        size="icon"
                        variant="ghost"
                        aria-label={`حذف ${c.name}`}
                        onClick={async () => {
                          const ok = await showConfirm({
                            title: "حذف من سجل المسودات",
                            message: `حذف «${c.name}» من سجل المسودات المحلي؟ (لن يحذف الحملة من Meta)`,
                            confirmText: "حذف",
                            isDanger: true,
                          });
                          if (ok) deleteDraftMutation.mutate(c.id);
                        }}
                      >
                        <Trash2 className="h-4 w-4 text-muted-foreground hover:text-destructive" />
                      </Button>
                    </div>
                  </div>
                ))}
              </div>
            </section>
          )}
        </div>
      )}

      {/* ===================== TAB 2: CREATE CAMPAIGN WIZARD ===================== */}
      {activeTab === "create" && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
          <div className="space-y-5 lg:col-span-2">
            {/* Step 1: Name & Objective */}
            <div className="rounded-2xl border border-border bg-card p-5 shadow-sm space-y-4">
              <div className="flex items-center gap-2">
                <Target className="h-4 w-4 text-primary" />
                <h2 className="text-sm font-bold text-foreground">1. الهدف الإعلاني واسم الحملة</h2>
              </div>

              <div>
                <label className="text-xs font-semibold text-foreground">اسم الحملة</label>
                <input
                  type="text"
                  value={campaignName}
                  onChange={(e) => setCampaignName(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-input bg-background px-3.5 py-2.5 text-xs font-semibold outline-none focus:border-primary"
                />
              </div>

              <div>
                <label className="text-xs font-semibold text-foreground">نوع الوجهة والهدف</label>
                <div className="mt-2 grid grid-cols-1 gap-3 sm:grid-cols-3">
                  <button
                    type="button"
                    onClick={() => {
                      setAdType("store");
                      setObjective("OUTCOME_SALES");
                    }}
                    className={`flex flex-col items-start rounded-xl border p-3.5 text-right transition ${
                      adType === "store" && objective === "OUTCOME_SALES"
                        ? "border-primary bg-primary/5 text-primary"
                        : "border-border hover:bg-muted/30 text-foreground"
                    }`}
                  >
                    <ShoppingBag className="mb-2 h-4 w-4 text-primary" />
                    <span className="text-xs font-bold">زيادة المبيعات (المتجر)</span>
                    <span className="mt-0.5 text-[11px] text-muted-foreground">
                      تحويلات شراء مرتبطة بالبكسل
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setAdType("whatsapp");
                      setObjective("OUTCOME_ENGAGEMENT");
                    }}
                    className={`flex flex-col items-start rounded-xl border p-3.5 text-right transition ${
                      adType === "whatsapp"
                        ? "border-emerald-600 bg-emerald-500/10 text-emerald-700 dark:text-emerald-400"
                        : "border-border hover:bg-muted/30 text-foreground"
                    }`}
                  >
                    <MessageCircle className="mb-2 h-4 w-4 text-emerald-600" />
                    <span className="text-xs font-bold">محادثات واتساب مباشرة</span>
                    <span className="mt-0.5 text-[11px] text-muted-foreground">
                      Click-to-WhatsApp عبر Meta API
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setAdType("store");
                      setObjective("OUTCOME_TRAFFIC");
                    }}
                    className={`flex flex-col items-start rounded-xl border p-3.5 text-right transition ${
                      adType === "store" && objective === "OUTCOME_TRAFFIC"
                        ? "border-primary bg-primary/5 text-primary"
                        : "border-border hover:bg-muted/30 text-foreground"
                    }`}
                  >
                    <TrendingUp className="mb-2 h-4 w-4 text-blue-600" />
                    <span className="text-xs font-bold">زيارات لصفحة المنتج</span>
                    <span className="mt-0.5 text-[11px] text-muted-foreground">
                      نقرات مباشرة لمفتاح الجمال
                    </span>
                  </button>
                </div>
              </div>

              {adType === "whatsapp" && (
                <div>
                  <label className="text-xs font-semibold text-foreground">
                    رقم واتساب الأعمال (اختياري — يُربط برابط المحادثة)
                  </label>
                  <input
                    type="text"
                    dir="ltr"
                    placeholder="967770000000"
                    value={whatsappNumber}
                    onChange={(e) => setWhatsappNumber(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-input bg-background px-3.5 py-2 text-xs font-mono outline-none focus:border-primary"
                  />
                </div>
              )}
            </div>

            {/* Step 2: Products Selection */}
            <div className="rounded-2xl border border-border bg-card p-5 shadow-sm space-y-4">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Layers className="h-4 w-4 text-primary" />
                  <h2 className="text-sm font-bold text-foreground">2. المنتجات والكتالوج</h2>
                </div>
                <Link to="/admin/ad-products" className="text-xs font-semibold text-primary hover:underline">
                  تحديد منتجات من الجدول ←
                </Link>
              </div>

              <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                {(
                  [
                    ["all_catalog", "كل الكتالوج"],
                    ["multiple", `منتجات محددة (${selectedProductIds.length})`],
                    ["category", "تصنيف محدد"],
                    ["single", "منتج واحد"],
                  ] as const
                ).map(([type, label]) => (
                  <button
                    key={type}
                    type="button"
                    onClick={() => {
                      setProductSelectionType(type);
                      setIsDynamicCatalog(type === "all_catalog" || type === "multiple");
                    }}
                    className={`rounded-xl border p-2.5 text-center text-xs font-semibold transition ${
                      productSelectionType === type
                        ? "border-primary bg-primary/5 text-primary"
                        : "border-border text-foreground hover:bg-muted/30"
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>

              {productSelectionType === "category" && (
                <select
                  value={selectedCategoryId}
                  onChange={(e) => setSelectedCategoryId(e.target.value)}
                  className="w-full rounded-xl border border-input bg-background px-3.5 py-2 text-xs font-medium outline-none focus:border-primary"
                >
                  <option value="">اختر تصنيف المنتجات…</option>
                  {categories.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              )}

              {productSelectionType === "single" && (
                <select
                  value={selectedProductIds[0] ?? ""}
                  onChange={(e) =>
                    setSelectedProductIds(e.target.value ? [e.target.value] : [])
                  }
                  className="w-full rounded-xl border border-input bg-background px-3.5 py-2 text-xs font-medium outline-none focus:border-primary"
                >
                  <option value="">اختر منتجاً…</option>
                  {products.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </select>
              )}
            </div>

            {/* Step 3: Placements & Budget */}
            <div className="rounded-2xl border border-border bg-card p-5 shadow-sm space-y-4">
              <div className="flex items-center gap-2">
                <Globe2 className="h-4 w-4 text-primary" />
                <h2 className="text-sm font-bold text-foreground">3. المنصات والميزانية اليومية</h2>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <label className="flex cursor-pointer items-center justify-between rounded-xl border border-border p-3.5 hover:bg-muted/30">
                  <div className="flex items-center gap-2.5">
                    <Instagram className="h-4 w-4 text-pink-600" />
                    <div>
                      <p className="text-xs font-bold text-foreground">Instagram</p>
                      <span className="text-[11px] text-muted-foreground">Feed, Stories, Reels</span>
                    </div>
                  </div>
                  <input
                    type="checkbox"
                    checked={platforms.includes("instagram")}
                    onChange={(e) => {
                      if (e.target.checked) setPlatforms([...platforms, "instagram"]);
                      else if (platforms.length > 1)
                        setPlatforms(platforms.filter((p) => p !== "instagram"));
                    }}
                    className="h-4 w-4 rounded accent-primary"
                  />
                </label>

                <label className="flex cursor-pointer items-center justify-between rounded-xl border border-border p-3.5 hover:bg-muted/30">
                  <div className="flex items-center gap-2.5">
                    <Facebook className="h-4 w-4 text-blue-600" />
                    <div>
                      <p className="text-xs font-bold text-foreground">Facebook</p>
                      <span className="text-[11px] text-muted-foreground">Feed, Stories, Video</span>
                    </div>
                  </div>
                  <input
                    type="checkbox"
                    checked={platforms.includes("facebook")}
                    onChange={(e) => {
                      if (e.target.checked) setPlatforms([...platforms, "facebook"]);
                      else if (platforms.length > 1)
                        setPlatforms(platforms.filter((p) => p !== "facebook"));
                    }}
                    className="h-4 w-4 rounded accent-primary"
                  />
                </label>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label className="flex items-center gap-1 text-xs font-semibold text-foreground">
                    <DollarSign className="h-3.5 w-3.5 text-emerald-600" />
                    الميزانية اليومية (1–10 {config?.ad_account_currency || "USD"})
                  </label>
                  <div className="mt-1.5 flex items-center gap-2">
                    <input
                      type="number"
                      min={1}
                      max={10}
                      step={1}
                      value={budgetAmount}
                      onChange={(e) => setBudgetAmount(Number(e.target.value))}
                      className="w-24 rounded-xl border border-input bg-background px-3 py-2 text-xs font-bold tabular-nums outline-none focus:border-primary"
                    />
                    <div className="flex gap-1.5">
                      {[1, 2, 5, 10].map((v) => (
                        <Button
                          key={v}
                          type="button"
                          size="sm"
                          variant={budgetAmount === v ? "default" : "outline"}
                          onClick={() => {
                            setBudgetType("daily");
                            setBudgetAmount(v);
                          }}
                        >
                          {v}
                        </Button>
                      ))}
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="text-xs font-semibold text-foreground">تاريخ البدء</label>
                    <input
                      type="date"
                      value={startDate}
                      onChange={(e) => setStartDate(e.target.value)}
                      className="mt-1.5 w-full rounded-xl border border-input bg-background px-2.5 py-2 text-xs tabular-nums"
                    />
                  </div>
                  <div>
                    <label className="flex items-center justify-between text-xs font-semibold text-foreground">
                      <span>الانتهاء</span>
                      <input
                        type="checkbox"
                        checked={hasEndDate}
                        onChange={(e) => setHasEndDate(e.target.checked)}
                        className="rounded accent-primary"
                      />
                    </label>
                    <input
                      type="date"
                      disabled={!hasEndDate}
                      value={endDate}
                      onChange={(e) => setEndDate(e.target.value)}
                      className="mt-1.5 w-full rounded-xl border border-input bg-background px-2.5 py-2 text-xs tabular-nums disabled:opacity-50"
                    />
                  </div>
                </div>
              </div>
            </div>

            {/* Step 4: Ad Copy */}
            <div className="rounded-2xl border border-border bg-card p-5 shadow-sm space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-bold text-foreground">4. محتوى الإعلان والنص التسويقي</h2>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={copyMutation.isPending || !activePreviewProduct}
                  onClick={() => {
                    if (activePreviewProduct) copyMutation.mutate(activePreviewProduct.id);
                  }}
                >
                  <Sparkles className="h-3.5 w-3.5" />
                  {copyMutation.isPending ? "جارٍ التوليد…" : "توليد بالذكاء الاصطناعي"}
                </Button>
              </div>

              <div className="space-y-3">
                <label className="block text-xs font-semibold text-foreground">
                  العنوان الإعلاني (حتى 40 حرفاً)
                  <input
                    aria-label="عنوان الإعلان"
                    maxLength={40}
                    value={adHeadline}
                    onChange={(e) => setAdHeadline(e.target.value)}
                    placeholder={activePreviewProduct?.name || "عنوان جذاب وقصير"}
                    className="mt-1.5 w-full rounded-xl border border-input bg-background px-3.5 py-2 text-xs outline-none focus:border-primary"
                  />
                </label>

                <label className="block text-xs font-semibold text-foreground">
                  النص الأساسي (حتى 125 حرفاً)
                  <textarea
                    aria-label="نص الإعلان"
                    maxLength={125}
                    rows={3}
                    value={adText}
                    onChange={(e) => setAdText(e.target.value)}
                    placeholder="اكتب عرضاً واضحاً ومباشراً يشجع على الشراء أو المراسلة…"
                    className="mt-1.5 w-full rounded-xl border border-input bg-background px-3.5 py-2 text-xs outline-none focus:border-primary"
                  />
                </label>

                <label className="block text-xs font-semibold text-foreground">
                  معاينة وسائط مخصصة (اختياري للمعاينة المحلية)
                  <input
                    aria-label="وسائط الإعلان"
                    type="file"
                    accept="image/jpeg,image/png,image/webp,video/mp4"
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      if (!file) return;
                      if (
                        !["image/jpeg", "image/png", "image/webp", "video/mp4"].includes(file.type) ||
                        file.size > 20 * 1024 * 1024
                      ) {
                        toast.error("اختر صورة أو فيديو MP4 حتى 20 ميجابايت");
                        e.target.value = "";
                        return;
                      }
                      setCustomMedia({
                        url: URL.createObjectURL(file),
                        video: file.type.startsWith("video/"),
                      });
                    }}
                    className="mt-1.5 block w-full text-xs text-muted-foreground"
                  />
                </label>
                {customMedia && (
                  <Button type="button" size="sm" variant="ghost" onClick={() => setCustomMedia(null)}>
                    الرجوع لصورة المنتج
                  </Button>
                )}
              </div>
            </div>

            {/* Step 5: Targeting + Live Meta Interests */}
            <div className="rounded-2xl border border-border bg-card p-5 shadow-sm space-y-4">
              <div className="flex items-center gap-2">
                <Users className="h-4 w-4 text-primary" />
                <h2 className="text-sm font-bold text-foreground">5. استهداف الجمهور واهتمامات Meta</h2>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label className="text-xs font-semibold text-foreground">الدول المستهدفة</label>
                  <div className="mt-1.5 flex flex-wrap gap-2">
                    {[
                      { code: "YE", label: "اليمن" },
                      { code: "SA", label: "السعودية" },
                      { code: "AE", label: "الإمارات" },
                      { code: "KW", label: "الكويت" },
                    ].map((c) => {
                      const active = targetCountries.includes(c.code);
                      return (
                        <button
                          key={c.code}
                          type="button"
                          onClick={() => {
                            if (active && targetCountries.length > 1) {
                              setTargetCountries(targetCountries.filter((x) => x !== c.code));
                            } else if (!active) {
                              setTargetCountries([...targetCountries, c.code]);
                            }
                          }}
                          className={`rounded-xl px-3 py-1.5 text-xs font-semibold transition ${
                            active
                              ? "bg-primary text-primary-foreground"
                              : "border border-border bg-background text-foreground hover:bg-muted"
                          }`}
                        >
                          {c.label}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div>
                  <label className="text-xs font-semibold text-foreground">الجنس</label>
                  <div className="mt-1.5 flex gap-2">
                    {(
                      [
                        ["all", "الكل"],
                        ["female", "نساء"],
                        ["male", "رجال"],
                      ] as const
                    ).map(([val, label]) => (
                      <button
                        key={val}
                        type="button"
                        onClick={() => setGender(val)}
                        className={`flex-1 rounded-xl py-1.5 text-xs font-semibold transition ${
                          gender === val
                            ? "bg-primary text-primary-foreground"
                            : "border border-border bg-background text-foreground hover:bg-muted"
                        }`}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-4 tabular-nums">
                <div>
                  <label className="text-xs font-semibold text-foreground">
                    من عمر: {ageMin} سنة
                  </label>
                  <input
                    type="range"
                    min={18}
                    max={65}
                    value={ageMin}
                    onChange={(e) => setAgeMin(Number(e.target.value))}
                    className="mt-1 w-full accent-primary"
                  />
                </div>
                <div>
                  <label className="text-xs font-semibold text-foreground">
                    إلى عمر: {Math.max(ageMin, ageMax)} سنة
                  </label>
                  <input
                    type="range"
                    min={18}
                    max={65}
                    value={Math.max(ageMin, ageMax)}
                    onChange={(e) => setAgeMax(Number(e.target.value))}
                    className="mt-1 w-full accent-primary"
                  />
                </div>
              </div>

              {/* Live Meta Interest Search */}
              <div className="space-y-2 border-t border-border pt-3">
                <label className="text-xs font-semibold text-foreground">
                  بحث حي في اهتمامات Meta (يُرسل بمعرّفات Graph API الحقيقية عند النشر)
                </label>
                <div className="flex gap-2">
                  <input
                    type="text"
                    placeholder="ابحث مثل: Cosmetics أو Skincare أو عطور…"
                    value={metaInterestQuery}
                    onChange={(e) => setMetaInterestQuery(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" && metaInterestQuery.trim().length >= 2) {
                        e.preventDefault();
                        interestSearchMutation.mutate(metaInterestQuery.trim());
                      }
                    }}
                    className="flex-1 rounded-xl border border-input bg-background px-3 py-2 text-xs outline-none focus:border-primary"
                  />
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={interestSearchMutation.isPending || metaInterestQuery.trim().length < 2}
                    onClick={() => interestSearchMutation.mutate(metaInterestQuery.trim())}
                  >
                    <Search className="h-3.5 w-3.5" />
                    بحث Meta
                  </Button>
                </div>

                {metaInterestResults.length > 0 && (
                  <div className="flex max-h-32 flex-wrap gap-1.5 overflow-y-auto rounded-xl border border-border bg-muted/20 p-2.5">
                    {metaInterestResults.map((item) => {
                      const exists = selectedMetaInterests.some((s) => s.id === item.id);
                      return (
                        <button
                          key={item.id}
                          type="button"
                          disabled={exists}
                          onClick={() =>
                            setSelectedMetaInterests((prev) =>
                              prev.some((x) => x.id === item.id)
                                ? prev
                                : [...prev, { id: item.id, name: item.name }],
                            )
                          }
                          className="rounded-lg border border-border bg-background px-2.5 py-1 text-[11px] font-medium text-foreground transition hover:border-primary disabled:opacity-40"
                        >
                          + {item.name}
                          {item.audienceMax
                            ? ` (${Math.round(item.audienceMax / 1000).toLocaleString()}K)`
                            : ""}
                        </button>
                      );
                    })}
                  </div>
                )}

                {selectedMetaInterests.length > 0 && (
                  <div className="flex flex-wrap gap-1.5">
                    {selectedMetaInterests.map((item) => (
                      <span
                        key={item.id}
                        className="inline-flex items-center gap-1 rounded-lg bg-primary/10 px-2.5 py-1 text-xs font-semibold text-primary"
                      >
                        {item.name}
                        <button
                          type="button"
                          onClick={() =>
                            setSelectedMetaInterests((prev) => prev.filter((x) => x.id !== item.id))
                          }
                        >
                          <X className="h-3 w-3" />
                        </button>
                      </span>
                    ))}
                  </div>
                )}
              </div>

              {/* Manual Draft Interest Notes */}
              <div className="space-y-2 border-t border-border pt-3">
                <label className="text-xs font-semibold text-muted-foreground">
                  ملاحظات اهتمامات إضافية للمسودة
                </label>
                <div className="flex flex-wrap gap-1.5">
                  {interests.map((interest) => (
                    <span
                      key={interest}
                      className="inline-flex items-center gap-1 rounded-lg border border-border bg-muted/40 px-2.5 py-1 text-xs text-foreground"
                    >
                      {interest}
                      <button
                        type="button"
                        onClick={() => setInterests(interests.filter((i) => i !== interest))}
                        className="text-muted-foreground hover:text-destructive"
                      >
                        ×
                      </button>
                    </span>
                  ))}
                </div>
                <div className="flex gap-2">
                  <input
                    type="text"
                    placeholder="أضف وسماً للمسودة…"
                    value={interestInput}
                    onChange={(e) => setInterestInput(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" && interestInput.trim()) {
                        e.preventDefault();
                        setInterests([...interests, interestInput.trim()]);
                        setInterestInput("");
                      }
                    }}
                    className="flex-1 rounded-xl border border-input bg-background px-3 py-1.5 text-xs outline-none focus:border-primary"
                  />
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      if (interestInput.trim()) {
                        setInterests([...interests, interestInput.trim()]);
                        setInterestInput("");
                      }
                    }}
                  >
                    إضافة
                  </Button>
                </div>
              </div>
            </div>

            {/* Publish / Save Actions */}
            <div className="flex flex-wrap items-center justify-end gap-3 pt-1">
              <Button
                type="button"
                variant="ghost"
                onClick={() => setActiveTab("campaigns")}
              >
                إلغاء
              </Button>

              <Button
                type="button"
                variant="outline"
                disabled={busy || !dailyBudgetSchema.safeParse(budgetAmount).success}
                onClick={() => saveDraftMutation.mutate()}
              >
                {saveDraftMutation.isPending ? "جارٍ الحفظ…" : "حفظ كمسودة فقط"}
              </Button>

              <Button
                type="button"
                disabled={busy || !dailyBudgetSchema.safeParse(budgetAmount).success}
                onClick={async () => {
                  const ok = await showConfirm({
                    title: "نشر الحملة إلى Meta بحالة متوقفة",
                    message: `إنشاء «${campaignName}» (${
                      adType === "whatsapp" ? "محادثات واتساب" : "مبيعات المتجر"
                    }) بميزانية ${budgetAmount} يومياً؟ ستُنشأ متوقفة (PAUSED) مع تنظيف تلقائي عند فشل أي خطوة.`,
                    confirmText: "نشر إلى Meta (متوقف)",
                  });
                  if (ok) publishMetaMutation.mutate();
                }}
              >
                <Megaphone className="h-4 w-4" />
                {publishMetaMutation.isPending ? "جارٍ النشر إلى Meta…" : "نشر في Meta (متوقف)"}
              </Button>
            </div>
          </div>

          {/* Mobile Ad Preview Sidebar */}
          <div className="space-y-4">
            <div className="sticky top-6 rounded-2xl border border-border bg-card p-5 shadow-sm">
              <div className="mb-4 flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Smartphone className="h-4 w-4 text-primary" />
                  <span className="text-xs font-bold text-foreground">معاينة الإعلان</span>
                </div>

                <div className="flex rounded-lg bg-muted/50 p-0.5">
                  <button
                    type="button"
                    onClick={() => setPreviewPlatform("instagram")}
                    className={`rounded-md px-2 py-1 text-[11px] font-semibold ${
                      previewPlatform === "instagram"
                        ? "bg-card text-foreground shadow-sm"
                        : "text-muted-foreground"
                    }`}
                  >
                    Instagram
                  </button>
                  <button
                    type="button"
                    onClick={() => setPreviewPlatform("facebook")}
                    className={`rounded-md px-2 py-1 text-[11px] font-semibold ${
                      previewPlatform === "facebook"
                        ? "bg-card text-foreground shadow-sm"
                        : "text-muted-foreground"
                    }`}
                  >
                    Facebook
                  </button>
                </div>
              </div>

              <div className="overflow-hidden rounded-xl border border-border bg-background text-foreground shadow-sm">
                <div className="flex items-center justify-between border-b border-border/60 p-3">
                  <div className="flex items-center gap-2">
                    <div className="flex h-7 w-7 items-center justify-center rounded-full bg-primary/15 text-[10px] font-bold text-primary">
                      EH
                    </div>
                    <div>
                      <p className="text-xs font-bold leading-none">
                        {config?.instagram_username || "miftah_beauty_official"}
                      </p>
                      <span className="text-[10px] text-muted-foreground">
                        إعلان مموّل · {previewPlatform === "instagram" ? "Instagram" : "Facebook"}
                      </span>
                    </div>
                  </div>
                  <span className="text-xs font-bold text-muted-foreground">•••</span>
                </div>

                <div
                  className="relative aspect-square w-full bg-muted"
                  onTouchStart={(e) => {
                    touchX.current = e.touches[0]?.clientX ?? 0;
                  }}
                  onTouchEnd={(e) => {
                    const d = (e.changedTouches[0]?.clientX ?? 0) - touchX.current;
                    if (Math.abs(d) > 40 && previewProducts.length > 1) {
                      setSlide((i) => (i + (d < 0 ? 1 : -1) + previewProducts.length) % previewProducts.length);
                    }
                  }}
                >
                  {customMedia ? (
                    customMedia.video ? (
                      <video src={customMedia.url} controls playsInline className="h-full w-full object-contain" />
                    ) : (
                      <img src={customMedia.url} alt="وسائط الإعلان" className="h-full w-full object-contain" />
                    )
                  ) : activePreviewProduct ? (
                    <SmartImage
                      paths={activePreviewProduct.images ?? undefined}
                      size="card"
                      fallback={fallbackFor("product")}
                      alt={activePreviewProduct.name}
                      className="h-full w-full object-cover"
                    />
                  ) : (
                    <div className="flex h-full items-center justify-center text-xs text-muted-foreground">
                      صور الكتالوج الديناميكي
                    </div>
                  )}

                  {!customMedia && previewProducts.length > 1 && (
                    <>
                      <button
                        type="button"
                        aria-label="السابق"
                        onClick={() =>
                          setSlide((i) => (i - 1 + previewProducts.length) % previewProducts.length)
                        }
                        className="absolute right-2 top-1/2 -translate-y-1/2 rounded-full bg-background/85 px-2.5 py-1 text-sm font-bold shadow"
                      >
                        ›
                      </button>
                      <button
                        type="button"
                        aria-label="التالي"
                        onClick={() => setSlide((i) => (i + 1) % previewProducts.length)}
                        className="absolute left-2 top-1/2 -translate-y-1/2 rounded-full bg-background/85 px-2.5 py-1 text-sm font-bold shadow"
                      >
                        ‹
                      </button>
                      <div className="absolute bottom-2 left-2 rounded-md bg-background/85 px-2 py-0.5 text-[10px] font-bold tabular-nums">
                        {(slide % previewProducts.length) + 1}/{previewProducts.length}
                      </div>
                    </>
                  )}
                </div>

                <div className="flex items-center justify-between bg-primary/10 px-3 py-2.5">
                  <div className="min-w-0 text-right">
                    <p className="truncate text-xs font-bold text-foreground">
                      {adHeadline || activePreviewProduct?.name || "مفتاح الجمال"}
                    </p>
                    <span className="text-[11px] font-semibold text-primary tabular-nums">
                      {activePreviewProduct
                        ? `${priceOf(activePreviewProduct)} ${symbol}`
                        : "تسوق الآن بأفضل الأسعار"}
                    </span>
                  </div>
                  <span className="shrink-0 rounded-lg bg-primary px-3 py-1.5 text-[11px] font-bold text-primary-foreground">
                    {adType === "whatsapp" ? "راسلنا واتساب" : "تسوّق الآن"}
                  </span>
                </div>

                <div className="space-y-1 p-3 text-[11px]">
                  <p>
                    <strong className="ml-1">
                      {config?.instagram_username || "miftah_beauty_official"}
                    </strong>
                    {adText || "اختر منتجات التجميل والعناية الأصلية من مفتاح الجمال."}
                  </p>
                </div>
              </div>

              <div className="mt-4 space-y-2 border-t border-border pt-3 text-xs tabular-nums">
                <div className="flex justify-between">
                  <span className="text-muted-foreground">الميزانية اليومية:</span>
                  <span className="font-bold text-foreground">
                    {budgetAmount} {config?.ad_account_currency || "USD"} / يوم
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-muted-foreground">الدول المستهدفة:</span>
                  <span className="font-semibold text-foreground">{targetCountries.join("، ")}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-muted-foreground">اهتمامات Meta المربوطة:</span>
                  <span className="font-semibold text-foreground">{selectedMetaInterests.length}</span>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ===================== TAB 3: CREATIVE A/B TESTING STUDIO ===================== */}
      {activeTab === "ab" && <MetaAbTestingStudio />}

      {/* ===================== TAB 4: CUSTOM & LOOKALIKE AUDIENCES ===================== */}
      {activeTab === "audiences" && <MetaAudiencesPanel />}

      {/* ===================== TAB 5: PERFORMANCE REPORTS & GUARDRAILS ===================== */}
      {activeTab === "reports" && <MetaLiveReports />}
    </div>
  );
}
