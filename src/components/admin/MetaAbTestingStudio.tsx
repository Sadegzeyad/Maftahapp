import { useMemo, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import {
  BookmarkPlus,
  ExternalLink,
  FlaskConical,
  PauseCircle,
  RefreshCw,
  Trash2,
  Trophy,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { showConfirm } from "@/components/admin/ConfirmModal";
import { useProducts } from "@/lib/store";
import { resolvePublicMediaUrl } from "@/lib/media-url";
import { dailyBudgetSchema } from "@/lib/meta/ads-validation";
import {
  createMetaAbTest,
  deleteMetaAbTestRecord,
  deleteMetaAdTemplate,
  getMetaAbTests,
  getMetaAdTemplates,
  pauseMetaAd,
  saveMetaAdTemplate,
} from "@/lib/meta/automation.functions";
import type { AbVariantMetrics } from "@/lib/meta/automation";

function fmtMetric(v: number | null | undefined, suffix = ""): string {
  if (v === null || v === undefined || !Number.isFinite(v)) return "—";
  return `${v.toLocaleString("en-US", { maximumFractionDigits: 2 })}${suffix ? ` ${suffix}` : ""}`;
}

export function MetaAbTestingStudio() {
  const qc = useQueryClient();
  const { data: products = [] } = useProducts();

  const fetchTemplates = useServerFn(getMetaAdTemplates);
  const saveTemplateFn = useServerFn(saveMetaAdTemplate);
  const deleteTemplateFn = useServerFn(deleteMetaAdTemplate);
  const fetchTests = useServerFn(getMetaAbTests);
  const createTestFn = useServerFn(createMetaAbTest);
  const pauseAdFn = useServerFn(pauseMetaAd);
  const deleteTestFn = useServerFn(deleteMetaAbTestRecord);

  const templatesQuery = useQuery({
    queryKey: ["meta-ad-templates"],
    queryFn: () => fetchTemplates(),
    staleTime: 60_000,
  });

  const testsQuery = useQuery({
    queryKey: ["meta-ab-tests"],
    queryFn: () => fetchTests(),
    staleTime: 120_000,
    retry: false,
  });

  const [testName, setTestName] = useState(
    `اختبار إعلاني A/B — ${new Date().toLocaleDateString("ar-SA")}`,
  );
  const [selectedProductId, setSelectedProductId] = useState<string>("");
  const [dailyBudget, setDailyBudget] = useState<number>(2);
  const [countries, setCountries] = useState<string[]>(["YE"]);
  const [gender, setGender] = useState<"all" | "female" | "male">("female");

  const [variantA, setVariantA] = useState({
    label: "النسخة A",
    headline: "",
    message: "",
    imageUrl: "",
  });
  const [variantB, setVariantB] = useState({
    label: "النسخة B",
    headline: "",
    message: "",
    imageUrl: "",
  });

  const [newTplName, setNewTplName] = useState("");
  const [newTplSource, setNewTplSource] = useState<"A" | "B">("A");

  const selectedProduct = useMemo(
    () => products.find((p) => p.id === selectedProductId) ?? products[0] ?? null,
    [products, selectedProductId],
  );

  const productImages = useMemo(
    () =>
      (selectedProduct?.images ?? [])
        .map((img) => resolvePublicMediaUrl(img) ?? img)
        .filter(Boolean),
    [selectedProduct],
  );

  const effectiveImgA = variantA.imageUrl || productImages[0] || "";
  const effectiveImgB = variantB.imageUrl || productImages[1] || productImages[0] || "";

  const saveTemplateMutation = useMutation({
    mutationFn: () => {
      const src = newTplSource === "A" ? variantA : variantB;
      if (!newTplName.trim() || !src.headline.trim() || !src.message.trim()) {
        throw new Error("أدخل اسم القالب والعنوان والنص الإعلاني أولاً");
      }
      return saveTemplateFn({
        data: {
          name: newTplName.trim(),
          category: "custom",
          headline: src.headline.trim().slice(0, 40),
          message: src.message.trim().slice(0, 125),
        },
      });
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["meta-ad-templates"] });
      setNewTplName("");
      toast.success("تم حفظ القالب في المكتبة");
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const deleteTemplateMutation = useMutation({
    mutationFn: (id: string) => deleteTemplateFn({ data: { id } }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["meta-ad-templates"] });
      toast.success("تم حذف القالب");
    },
  });

  const launchMutation = useMutation({
    mutationFn: async () => {
      dailyBudgetSchema.parse(dailyBudget);
      if (!effectiveImgA || !effectiveImgB) {
        throw new Error("اختر منتجاً يحتوي على صورة أو أدخل رابط صورة صالحاً لكل من النسختين A و B");
      }
      const headlineA = (variantA.headline.trim() || selectedProduct?.name || "عرض خاص").slice(0, 40);
      const headlineB = (variantB.headline.trim() || selectedProduct?.name || "الأكثر مبيعاً").slice(0, 40);
      const messageA = variantA.message.trim().slice(0, 125);
      const messageB = variantB.message.trim().slice(0, 125);
      if (messageA.length < 5 || messageB.length < 5) {
        throw new Error("يجب إدخال نص إعلاني (5 أحرف على الأقل) لكل من النسخة A والنسخة B");
      }
      if (headlineA === headlineB && messageA === messageB && effectiveImgA === effectiveImgB) {
        throw new Error("لإجراء اختبار A/B فعّال، غيّر الصورة أو العنوان أو النص بين النسخة A والنسخة B");
      }

      const origin =
        typeof window !== "undefined" && window.location.origin.startsWith("https://")
          ? window.location.origin
          : "https://ehabstore.com";
      const link = selectedProduct?.slug ? `${origin}/product/${selectedProduct.slug}` : origin;

      return createTestFn({
        data: {
          name: testName.trim().slice(0, 80) || "اختبار A/B",
          productId: selectedProduct?.id ?? null,
          productName: selectedProduct?.name ?? null,
          dailyBudget,
          link,
          countries: countries.length ? countries : ["YE"],
          gender,
          platforms: ["facebook", "instagram"],
          variantA: {
            label: variantA.label || "النسخة A",
            headline: headlineA,
            message: messageA,
            imageUrl: effectiveImgA,
          },
          variantB: {
            label: variantB.label || "النسخة B",
            headline: headlineB,
            message: messageB,
            imageUrl: effectiveImgB,
          },
          confirmed: true,
        },
      });
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["meta-ab-tests"] });
      void qc.invalidateQueries({ queryKey: ["meta-cloud-status"] });
      toast.success("تم إطلاق اختبار A/B في Meta بحالة متوقفة (PAUSED) وجاهز للتفعيل");
    },
    onError: (e: Error) => toast.error(e.message || "تعذر إطلاق اختبار A/B"),
  });

  const pauseAdMutation = useMutation({
    mutationFn: (adId: string) => pauseAdFn({ data: { adId, confirmed: true } }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["meta-ab-tests"] });
      toast.success("تم إيقاف النسخة الأضعف في Meta بنجاح");
    },
    onError: (e: Error) => toast.error(e.message || "تعذر إيقاف الإعلان"),
  });

  const deleteTestMutation = useMutation({
    mutationFn: (id: string) => deleteTestFn({ data: { id } }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["meta-ab-tests"] });
      toast.success("تمت إزالة الاختبار من السجل");
    },
  });

  const templates = templatesQuery.data ?? [];
  const tests = testsQuery.data ?? [];

  const renderMetricRow = (label: string, m: AbVariantMetrics, currency: string, isWinner: boolean, status?: string) => (
    <tr className={isWinner ? "bg-emerald-500/5" : ""}>
      <td className="px-3 py-2.5 font-bold text-foreground">
        <div className="flex items-center gap-1.5">
          {isWinner && <Trophy className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />}
          <span>{label}</span>
          {status && (
            <span className="text-[11px] font-normal text-muted-foreground">({status})</span>
          )}
        </div>
      </td>
      <td className="px-3 py-2.5">{fmtMetric(m.impressions)}</td>
      <td className="px-3 py-2.5">{fmtMetric(m.clicks)}</td>
      <td className="px-3 py-2.5 font-semibold text-foreground">{fmtMetric(m.ctr, "%")}</td>
      <td className="px-3 py-2.5">{fmtMetric(m.spend, currency)}</td>
      <td className="px-3 py-2.5 font-semibold text-foreground">{fmtMetric(m.purchases)}</td>
      <td className="px-3 py-2.5 font-semibold text-foreground">{fmtMetric(m.costPerPurchase, currency)}</td>
      <td className="px-3 py-2.5">{fmtMetric(m.roas, "×")}</td>
    </tr>
  );

  return (
    <section dir="rtl" className="space-y-6">
      {/* 1. Ad Copy Templates Library */}
      <div className="rounded-2xl border border-border bg-card p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-bold text-foreground">مكتبة القوالب الإعلانية الجاهزة</h2>
            <p className="text-xs text-muted-foreground">
              طبّقي أي قالب بنقرة واحدة على النسخة A أو النسخة B، أو احفظ نصوصك الناجحة لإعادة استخدامها.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <input
              type="text"
              value={newTplName}
              onChange={(e) => setNewTplName(e.target.value)}
              placeholder="اسم قالب جديد…"
              className="w-40 rounded-lg border border-input bg-background px-2.5 py-1.5 text-xs outline-none focus:border-primary"
            />
            <select
              value={newTplSource}
              onChange={(e) => setNewTplSource(e.target.value as "A" | "B")}
              className="rounded-lg border border-input bg-background px-2 py-1.5 text-xs"
            >
              <option value="A">من A</option>
              <option value="B">من B</option>
            </select>
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={saveTemplateMutation.isPending}
              onClick={() => saveTemplateMutation.mutate()}
              className="whitespace-nowrap"
            >
              <BookmarkPlus className="h-3.5 w-3.5" />
              حفظ قالب
            </Button>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
          {templates.map((tpl) => (
            <div
              key={tpl.id}
              className="flex flex-col justify-between gap-2.5 rounded-xl border border-border bg-muted/20 p-3.5"
            >
              <div className="space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold text-foreground">{tpl.name}</span>
                  {!tpl.isDefault && (
                    <button
                      type="button"
                      aria-label={`حذف قالب ${tpl.name}`}
                      onClick={() => deleteTemplateMutation.mutate(tpl.id)}
                      className="text-muted-foreground hover:text-destructive"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
                <p className="text-xs font-semibold text-primary">{tpl.headline}</p>
                <p className="text-[11px] text-muted-foreground leading-relaxed">{tpl.message}</p>
              </div>
              <div className="flex items-center gap-2 pt-1">
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() =>
                    setVariantA((v) => ({ ...v, headline: tpl.headline, message: tpl.message }))
                  }
                  className="text-[11px] h-7 px-2.5"
                >
                  تطبيق على A
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() =>
                    setVariantB((v) => ({ ...v, headline: tpl.headline, message: tpl.message }))
                  }
                  className="text-[11px] h-7 px-2.5"
                >
                  تطبيق على B
                </Button>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* 2. Create Structured A/B Test (1 AdSet + 2 Ads) */}
      <div className="rounded-2xl border border-border bg-card p-5 space-y-5">
        <div className="flex items-center gap-2">
          <FlaskConical className="h-4 w-4 text-primary" />
          <div>
            <h2 className="text-sm font-bold text-foreground">
              إطلاق اختبار A/B منظم (نسختان داخل مجموعة إعلانية واحدة)
            </h2>
            <p className="text-xs text-muted-foreground">
              يُنشئ النظام حملة متوقفة (PAUSED) مع مجموعة إعلانية واحدة وإعلانين متنافسين لقياس CTR وCPA بعدالة.
            </p>
          </div>
        </div>

        {/* Shared test parameters */}
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <label className="block text-xs font-semibold text-foreground">
            اسم الاختبار
            <input
              type="text"
              value={testName}
              onChange={(e) => setTestName(e.target.value)}
              className="mt-1 w-full rounded-lg border border-input bg-background px-3 py-2 text-xs outline-none focus:border-primary"
            />
          </label>

          <label className="block text-xs font-semibold text-foreground">
            المنتج المستهدف
            <select
              value={selectedProduct?.id ?? ""}
              onChange={(e) => {
                setSelectedProductId(e.target.value);
                setVariantA((v) => ({ ...v, imageUrl: "" }));
                setVariantB((v) => ({ ...v, imageUrl: "" }));
              }}
              className="mt-1 w-full rounded-lg border border-input bg-background px-3 py-2 text-xs outline-none focus:border-primary"
            >
              {products.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </label>

          <label className="block text-xs font-semibold text-foreground">
            الميزانية اليومية المشتركة (1–10)
            <input
              type="number"
              min={1}
              max={10}
              step={1}
              value={dailyBudget}
              onChange={(e) => setDailyBudget(Number(e.target.value) || 1)}
              className="mt-1 w-full rounded-lg border border-input bg-background px-3 py-2 text-xs font-bold tabular-nums outline-none focus:border-primary"
            />
          </label>

          <label className="block text-xs font-semibold text-foreground">
            الدولة والجنس
            <div className="mt-1 flex gap-2">
              <select
                value={countries[0] ?? "YE"}
                onChange={(e) => setCountries([e.target.value])}
                className="flex-1 rounded-lg border border-input bg-background px-2.5 py-2 text-xs"
              >
                <option value="YE">اليمن</option>
                <option value="SA">السعودية</option>
                <option value="AE">الإمارات</option>
                <option value="KW">الكويت</option>
              </select>
              <select
                value={gender}
                onChange={(e) => setGender(e.target.value as "all" | "female" | "male")}
                className="flex-1 rounded-lg border border-input bg-background px-2.5 py-2 text-xs"
              >
                <option value="female">نساء</option>
                <option value="all">الكل</option>
                <option value="male">رجال</option>
              </select>
            </div>
          </label>
        </div>

        {/* Variant A vs Variant B Side-by-side */}
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          {(
            [
              { key: "A", state: variantA, setState: setVariantA, effectiveImg: effectiveImgA },
              { key: "B", state: variantB, setState: setVariantB, effectiveImg: effectiveImgB },
            ] as const
          ).map(({ key, state, setState, effectiveImg }) => (
            <div key={key} className="rounded-xl border border-border bg-muted/15 p-4 space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-bold text-foreground">الإعلان {key}</h3>
                {productImages.length > 1 && (
                  <div className="flex items-center gap-1.5">
                    {productImages.slice(0, 4).map((img, idx) => (
                      <button
                        key={img}
                        type="button"
                        onClick={() => setState((v) => ({ ...v, imageUrl: img }))}
                        className={`h-8 w-8 overflow-hidden rounded-md border ${
                          effectiveImg === img ? "border-primary ring-1 ring-primary" : "border-border"
                        }`}
                        title={`صورة ${idx + 1}`}
                      >
                        <img
                          src={img}
                          alt={`خيار صورة ${idx + 1}`}
                          referrerPolicy="no-referrer"
                          className="h-full w-full object-cover"
                        />
                      </button>
                    ))}
                  </div>
                )}
              </div>

              <label className="block text-xs font-medium text-foreground">
                العنوان الإعلاني (حتى 40 حرفاً)
                <input
                  type="text"
                  maxLength={40}
                  value={state.headline}
                  onChange={(e) => setState((v) => ({ ...v, headline: e.target.value }))}
                  placeholder={selectedProduct?.name || `عنوان النسخة ${key}`}
                  className="mt-1 w-full rounded-lg border border-input bg-background px-3 py-1.5 text-xs outline-none focus:border-primary"
                />
              </label>

              <label className="block text-xs font-medium text-foreground">
                النص الأساسي (حتى 125 حرفاً)
                <textarea
                  rows={2}
                  maxLength={125}
                  value={state.message}
                  onChange={(e) => setState((v) => ({ ...v, message: e.target.value }))}
                  placeholder={`اكتب نص النسخة ${key} أو اختر قالباً من المكتبة أعلاه…`}
                  className="mt-1 w-full rounded-lg border border-input bg-background px-3 py-1.5 text-xs outline-none focus:border-primary"
                />
              </label>

              <label className="block text-xs font-medium text-foreground">
                رابط صورة مخصصة (اختياري)
                <input
                  type="text"
                  dir="ltr"
                  value={state.imageUrl}
                  onChange={(e) => setState((v) => ({ ...v, imageUrl: e.target.value }))}
                  placeholder={effectiveImg || "https://..."}
                  className="mt-1 w-full rounded-lg border border-input bg-background px-3 py-1.5 text-[11px] font-mono outline-none focus:border-primary"
                />
              </label>
            </div>
          ))}
        </div>

        <div className="flex justify-end">
          <Button
            type="button"
            disabled={launchMutation.isPending}
            onClick={async () => {
              const ok = await showConfirm({
                title: "تأكيد إطلاق اختبار A/B في Meta",
                message: `سيتم إنشاء حملة متوقفة (PAUSED) بميزانية يومية ${dailyBudget} تضم إعلانين متنافسين (النسخة A والنسخة B) داخل مجموعة إعلانية واحدة. هل تريد المتابعة؟`,
                confirmText: "إنشاء الاختبار (متوقف)",
              });
              if (ok) launchMutation.mutate();
            }}
          >
            <FlaskConical className="h-4 w-4" />
            {launchMutation.isPending ? "جارٍ الإنشاء في Meta…" : "إطلاق اختبار A/B (PAUSED)"}
          </Button>
        </div>
      </div>

      {/* 3. Live A/B Test Results Comparison */}
      <div className="rounded-2xl border border-border bg-card">
        <div className="flex items-center justify-between gap-2 border-b border-border px-5 py-3.5">
          <h3 className="text-sm font-bold text-foreground">
            مقارنة نتائج اختبارات A/B المباشرة ({tests.length})
          </h3>
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={testsQuery.isFetching}
            onClick={() => void testsQuery.refetch()}
          >
            <RefreshCw className={`h-3.5 w-3.5 ${testsQuery.isFetching ? "animate-spin" : ""}`} />
            تحديث النتائج
          </Button>
        </div>

        {testsQuery.isLoading ? (
          <div className="space-y-3 p-5">
            <div className="h-24 animate-pulse rounded-xl bg-muted/40" />
          </div>
        ) : tests.length === 0 ? (
          <div className="p-6 text-center text-xs text-muted-foreground">
            لا توجد اختبارات A/B مسجلة بعد. أطلقي أول اختبار من النموذج أعلاه لمقارنة CTR وCPA بين نسختين بالأرقام.
          </div>
        ) : (
          <div className="divide-y divide-border">
            {tests.map((test) => {
              const ev = test.evaluation;
              return (
                <div key={test.id} className="p-5 space-y-3">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2 text-sm">
                        <span className="font-bold text-foreground">{test.name}</span>
                        <span className="text-xs text-muted-foreground tabular-nums">
                          · {test.dailyBudget} {test.currency}/يوم ·{" "}
                          {new Date(test.createdAt).toLocaleDateString("ar-SA")}
                        </span>
                      </div>
                      <p className="text-xs text-muted-foreground">{ev.reason}</p>
                    </div>

                    <div className="flex items-center gap-2">
                      {ev.loserAdId && (
                        <Button
                          type="button"
                          size="sm"
                          variant="destructive"
                          disabled={pauseAdMutation.isPending}
                          onClick={async () => {
                            const loserLabel = ev.winner === "A" ? "النسخة B" : "النسخة A";
                            const ok = await showConfirm({
                              title: `إيقاف ${loserLabel} الأضعف`,
                              message: `سيتم إيقاف إعلان ${loserLabel} في Meta لتركيز الميزانية على النسخة الرابحة. هل تريد المتابعة؟`,
                              confirmText: "إيقاف النسخة الأضعف",
                              isDanger: true,
                            });
                            if (ok) pauseAdMutation.mutate(ev.loserAdId!);
                          }}
                          className="whitespace-nowrap"
                        >
                          <PauseCircle className="h-3.5 w-3.5" />
                          إيقاف النسخة الأضعف
                        </Button>
                      )}

                      <a
                        href={`https://adsmanager.facebook.com/adsmanager/manage/ads?selected_campaign_ids=${test.campaignId}`}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 rounded-lg border border-border px-2.5 py-1.5 text-xs font-semibold text-primary hover:bg-muted whitespace-nowrap"
                      >
                        مدير الإعلانات
                        <ExternalLink className="h-3 w-3" />
                      </a>

                      <Button
                        type="button"
                        size="icon"
                        variant="ghost"
                        aria-label={`حذف سجل ${test.name}`}
                        onClick={async () => {
                          const ok = await showConfirm({
                            title: "حذف من سجل الاختبارات",
                            message: `إزالة «${test.name}» من سجل المتجر؟ (لن يحذف الحملة من Meta)`,
                            confirmText: "حذف",
                            isDanger: true,
                          });
                          if (ok) deleteTestMutation.mutate(test.id);
                        }}
                      >
                        <Trash2 className="h-3.5 w-3.5 text-muted-foreground hover:text-destructive" />
                      </Button>
                    </div>
                  </div>

                  <div className="overflow-x-auto rounded-xl border border-border">
                    <table className="w-full text-right text-xs tabular-nums">
                      <thead className="border-b border-border bg-muted/20 text-muted-foreground">
                        <tr>
                          <th className="px-3 py-2 font-semibold">النسخة</th>
                          <th className="px-3 py-2 font-semibold">الظهور</th>
                          <th className="px-3 py-2 font-semibold">النقرات</th>
                          <th className="px-3 py-2 font-semibold">CTR</th>
                          <th className="px-3 py-2 font-semibold">الإنفاق</th>
                          <th className="px-3 py-2 font-semibold">المشتريات</th>
                          <th className="px-3 py-2 font-semibold">CPA</th>
                          <th className="px-3 py-2 font-semibold">ROAS</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-border">
                        {renderMetricRow(
                          `${test.variantA.label} — ${test.variantA.headline}`,
                          test.metricsA,
                          test.currency,
                          ev.winner === "A",
                          test.variantA.status,
                        )}
                        {renderMetricRow(
                          `${test.variantB.label} — ${test.variantB.headline}`,
                          test.metricsB,
                          test.currency,
                          ev.winner === "B",
                          test.variantB.status,
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </section>
  );
}
