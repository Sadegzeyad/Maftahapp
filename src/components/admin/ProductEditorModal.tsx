import { useEffect, type Dispatch, type ReactNode, type SetStateAction } from "react";
import {
  AlertTriangle,
  Check as CheckIcon,
  Coins,
  FileText,
  Image as ImageIcon,
  Loader2,
  Lock,
  Palette,
  Plus,
  Sparkles,
  Star,
  Wand2,
  X,
} from "lucide-react";
import { SmartImage } from "@/components/SmartImage";
import { ProductOptionsEditor } from "@/components/admin/ProductOptionsEditor";
import { MediaDimensionGuideCard } from "@/components/admin/dam/MediaDimensionGuideCard";
import { UploadConfirmationCard } from "@/components/admin/dam/UploadConfirmationCard";
import type { DimensionEvaluation } from "@/lib/dam/dimensions";
import type { DamUploadConfirmation } from "@/lib/dam/processor.server";
import { fallbackFor } from "@/lib/images";
import type { Category } from "@/lib/store";
import type { Currency } from "@/lib/currency";
import {
  computeProductMargin,
  promoteImageToCover,
} from "@/lib/admin/catalog-management-helpers";

export type ProductModalTab = "basic" | "pricing" | "images" | "options";

export type ProductDraft = {
  id?: string | undefined;
  slug?: string | undefined;
  name: string;
  sku: string;
  description: string;
  ingredients: string;
  usage_instructions: string;
  price: string;
  discount_price: string;
  cost_price: string;
  category_id: string;
  brand_id: string;
  show_brand_only: boolean;
  stock: string;
  status: boolean;
  is_featured: boolean;
  is_bestseller: boolean;
  images: string[];
  prices: Record<string, { price: string; discount_price: string }>;
  extra: string[];
};

export const emptyProductDraft: ProductDraft = {
  name: "",
  sku: "",
  description: "",
  ingredients: "",
  usage_instructions: "",
  price: "",
  discount_price: "",
  cost_price: "",
  category_id: "",
  brand_id: "",
  show_brand_only: false,
  stock: "0",
  status: true,
  is_featured: false,
  is_bestseller: false,
  images: [],
  prices: {},
  extra: [],
};

type ProductEditorModalProps = {
  draft: ProductDraft;
  setDraft: Dispatch<SetStateAction<ProductDraft | null>>;
  modalTab: ProductModalTab;
  setModalTab: (tab: ProductModalTab) => void;
  busy: boolean;
  aiCopyBusy: boolean;
  enhancing: string | null;
  mainCats: { category: Category; depth: number }[];
  brandCats: Category[];
  currencies: Currency[];
  currencyLabel: string;
  onClose: () => void;
  onSave: (continueToOptions?: boolean) => void;
  onAiWriteDescription: () => void;
  onUploadImages: (files: FileList | null) => void;
  onEnhanceImage: (path: string) => void;
  nextSkuPreview?: string;
  imageNamingPreview?: string;
  dimensionEval?: DimensionEvaluation | null;
  uploadConfirmation?: DamUploadConfirmation | null;
  onDismissConfirmation?: () => void;
};

const inputCls =
  "mt-1.5 w-full rounded-xl border border-border bg-background px-3 py-2 text-xs text-foreground outline-none transition placeholder:text-muted-foreground/70 focus:border-primary focus:ring-2 focus:ring-primary/15";

export function ProductEditorModal({
  draft,
  setDraft,
  modalTab,
  setModalTab,
  busy,
  aiCopyBusy,
  enhancing,
  mainCats,
  brandCats,
  currencies,
  currencyLabel,
  onClose,
  onSave,
  onAiWriteDescription,
  onUploadImages,
  onEnhanceImage,
  nextSkuPreview,
  imageNamingPreview,
  dimensionEval,
  uploadConfirmation,
  onDismissConfirmation,
}: ProductEditorModalProps) {
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !busy) {
        onClose();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [busy, onClose]);

  const parsedPrice = Number(draft.price || 0);
  const parsedDiscount = draft.discount_price.trim() ? Number(draft.discount_price) : null;
  const parsedCost = draft.cost_price.trim() ? Number(draft.cost_price) : null;
  const discountInvalid =
    parsedDiscount != null &&
    Number.isFinite(parsedDiscount) &&
    parsedDiscount > 0 &&
    Number.isFinite(parsedPrice) &&
    parsedPrice > 0 &&
    parsedDiscount >= parsedPrice;

  const margin = computeProductMargin(parsedPrice, parsedDiscount, parsedCost);

  const tabs: { id: ProductModalTab; label: string; icon: typeof FileText }[] = [
    { id: "basic", label: "البيانات الأساسية", icon: FileText },
    { id: "pricing", label: "الأسعار والمخزون", icon: Coins },
    { id: "images", label: `الصور (${draft.images.length}/5)`, icon: ImageIcon },
    { id: "options", label: "الألوان والمقاسات", icon: Palette },
  ];

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="product-editor-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-3 backdrop-blur-[2px] sm:p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget && !busy) onClose();
      }}
    >
      <div className="flex max-h-[92vh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl border border-border bg-card shadow-2xl">
        {/* رأس النافذة الثابت */}
        <div className="flex items-center justify-between gap-3 border-b border-border px-4 py-3.5 sm:px-6">
          <div className="min-w-0">
            <h2
              id="product-editor-title"
              className="truncate text-base font-extrabold text-foreground sm:text-lg"
            >
              {draft.id ? `تعديل منتج: ${draft.name || "بدون اسم"}` : "إضافة منتج جديد"}
            </h2>
            <p className="mt-0.5 text-[11px] text-muted-foreground">
              {draft.id
                ? "تحديث تفاصيل المنتج، التسعير، الصور، وخيارات الألوان والمقاسات"
                : "أدخل بيانات المنتج الجديد ثم احفظ لإضافته فوراً إلى المتجر"}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={busy}
            aria-label="إغلاق نافذة المنتج"
            className="rounded-xl p-2 text-muted-foreground transition hover:bg-secondary hover:text-foreground disabled:opacity-50"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* شريط التبويبات */}
        <div className="border-b border-border bg-secondary/25 px-4 py-2 sm:px-6">
          <div className="no-scrollbar flex gap-1 overflow-x-auto" role="tablist">
            {tabs.map((t) => {
              const Icon = t.icon;
              const active = modalTab === t.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setModalTab(t.id)}
                  className={`flex shrink-0 items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-bold transition ${
                    active
                      ? "bg-card text-primary shadow-xs ring-1 ring-border"
                      : "text-muted-foreground hover:bg-secondary/60 hover:text-foreground"
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" />
                  <span>{t.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* محتوى التبويب القابل للتمرير */}
        <div className="flex-1 overflow-y-auto px-4 py-4 sm:px-6 sm:py-5">
          {/* 1. البيانات الأساسية */}
          {modalTab === "basic" && (
            <div className="space-y-4">
              <div className="grid gap-3.5 sm:grid-cols-2">
                <Field label="اسم المنتج *">
                  <input
                    className={inputCls}
                    placeholder="مثال: روج سائل مطفي فيلفت"
                    value={draft.name}
                    onChange={(e) => setDraft({ ...draft, name: e.target.value })}
                  />
                </Field>

                <Field
                  label={
                    draft.id
                      ? "رمز المنتج الثابت SKU (مقفول نهائياً)"
                      : "رمز المنتج الثابت SKU (توليد تسلسلي PR-XXXX)"
                  }
                >
                  <div className="relative mt-1.5">
                    <input
                      dir="ltr"
                      readOnly={Boolean(draft.id && draft.sku.trim())}
                      placeholder={nextSkuPreview || "PR-1001"}
                      className={`${inputCls} mt-0 font-mono tabular-nums ${
                        draft.id && draft.sku.trim()
                          ? "cursor-not-allowed bg-secondary/50 pe-8 font-bold text-muted-foreground"
                          : ""
                      }`}
                      value={draft.sku}
                      onChange={(e) => {
                        if (draft.id && draft.sku.trim()) return;
                        setDraft({ ...draft, sku: e.target.value.toUpperCase() });
                      }}
                    />
                    {draft.id && draft.sku.trim() && (
                      <Lock
                        aria-label="رمز SKU مقفول ولا يمكن تغييره"
                        className="pointer-events-none absolute end-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground"
                      />
                    )}
                  </div>
                  <span className="mt-1 block text-[10px] text-muted-foreground">
                    {draft.id && draft.sku.trim()
                      ? "ثابت للأبد لضمان استقرار روابط الصور والجرد حتى عند تغيير الاسم أو القسم."
                      : `سيُخصص تلقائياً (${nextSkuPreview || "PR-1001"}) ويُقفل فور الحفظ.`}
                  </span>
                </Field>

                <Field label="التصنيف الأساسي">
                  <select
                    className={inputCls}
                    value={draft.category_id}
                    onChange={(e) =>
                      setDraft({
                        ...draft,
                        category_id: e.target.value,
                        extra: draft.extra.filter((id) => id !== e.target.value),
                      })
                    }
                  >
                    <option value="">بدون تصنيف</option>
                    {mainCats.map(({ category: c, depth }) => (
                      <option key={c.id} value={c.id}>
                        {`${"— ".repeat(depth)}${c.name}`}
                      </option>
                    ))}
                  </select>
                </Field>

                <Field label="الماركة">
                  <select
                    className={inputCls}
                    value={draft.brand_id}
                    onChange={(e) =>
                      setDraft({
                        ...draft,
                        brand_id: e.target.value,
                        show_brand_only: e.target.value ? draft.show_brand_only : false,
                      })
                    }
                  >
                    <option value="">بدون ماركة</option>
                    {brandCats.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </Field>

                {draft.brand_id && (
                  <div className="sm:col-span-2">
                    <label className="flex cursor-pointer items-start gap-2.5 rounded-xl border border-primary/25 bg-primary/5 p-3 transition hover:bg-primary/10">
                      <input
                        type="checkbox"
                        checked={draft.show_brand_only}
                        onChange={(e) =>
                          setDraft({ ...draft, show_brand_only: e.target.checked })
                        }
                        className="mt-0.5 h-4 w-4 shrink-0 cursor-pointer rounded accent-primary"
                      />
                      <div className="text-xs">
                        <span className="block font-bold text-foreground">
                          عرض الماركة في بطاقة المنتج فقط (دون إدراجه في صفحة تصفح الماركة)
                        </span>
                        <span className="mt-0.5 block text-[11px] leading-relaxed text-muted-foreground">
                          يظهر اسم وشعار الماركة على تفاصيل المنتج فقط، دون ربطه كقسم ضمن تصفح
                          الماركات.
                        </span>
                      </div>
                    </label>
                  </div>
                )}
              </div>

              <Field label="أقسام إضافية (يظهر المنتج فيها أيضاً)">
                <div className="mt-1.5 flex max-h-28 flex-wrap gap-1.5 overflow-y-auto rounded-xl border border-border bg-secondary/20 p-2.5">
                  {mainCats
                    .map(({ category }) => category)
                    .filter((c) => c.id !== draft.category_id)
                    .map((c) => {
                      const on = draft.extra.includes(c.id);
                      return (
                        <button
                          key={c.id}
                          type="button"
                          onClick={() =>
                            setDraft({
                              ...draft,
                              extra: on
                                ? draft.extra.filter((x) => x !== c.id)
                                : [...draft.extra, c.id],
                            })
                          }
                          className={`rounded-lg border px-2.5 py-1 text-[11px] font-bold transition ${
                            on
                              ? "border-primary bg-primary text-primary-foreground"
                              : "border-border bg-card text-foreground hover:border-primary/40"
                          }`}
                        >
                          {c.name}
                        </button>
                      );
                    })}
                  {mainCats.filter(({ category }) => category.id !== draft.category_id).length ===
                    0 && (
                    <span className="text-[11px] text-muted-foreground">
                      لا توجد أقسام أخرى متاحة
                    </span>
                  )}
                </div>
              </Field>

              <div className="space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-bold text-foreground">وصف المنتج</span>
                  <button
                    type="button"
                    onClick={onAiWriteDescription}
                    disabled={aiCopyBusy}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-primary/30 bg-primary/10 px-3 py-1.5 text-[11px] font-bold text-primary transition hover:bg-primary/15 disabled:opacity-50"
                  >
                    {aiCopyBusy ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Sparkles className="h-3.5 w-3.5" />
                    )}
                    {aiCopyBusy ? "جاري توليد التفاصيل…" : "توليد الوصف بالذكاء الاصطناعي"}
                  </button>
                </div>
                <textarea
                  rows={4}
                  aria-label="وصف المنتج"
                  className={inputCls}
                  placeholder="اكتب وصفاً واضحاً لمميزات المنتج وفوائده…"
                  value={draft.description}
                  onChange={(e) => setDraft({ ...draft, description: e.target.value })}
                />
              </div>

              <div className="grid gap-3.5 sm:grid-cols-2">
                <Field label="المكوّنات">
                  <textarea
                    rows={3}
                    className={inputCls}
                    placeholder="اكتب مكوّنات المنتج الأساسية"
                    value={draft.ingredients}
                    onChange={(e) => setDraft({ ...draft, ingredients: e.target.value })}
                  />
                </Field>
                <Field label="طريقة الاستخدام">
                  <textarea
                    rows={3}
                    className={inputCls}
                    placeholder="اكتب خطوات الاستخدام والتنبيهات المهمة"
                    value={draft.usage_instructions}
                    onChange={(e) => setDraft({ ...draft, usage_instructions: e.target.value })}
                  />
                </Field>
              </div>
            </div>
          )}

          {/* 2. الأسعار والمخزون */}
          {modalTab === "pricing" && (
            <div className="space-y-4">
              <div className="grid gap-3.5 sm:grid-cols-2 lg:grid-cols-4">
                <Field label={`السعر الأساسي (${currencyLabel}) *`}>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    placeholder="0.00"
                    className={`${inputCls} tabular-nums`}
                    value={draft.price}
                    onChange={(e) => setDraft({ ...draft, price: e.target.value })}
                  />
                </Field>

                <Field label="سعر بعد الخصم (اختياري)">
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    placeholder="أقل من السعر الأصلي"
                    className={`${inputCls} tabular-nums ${
                      discountInvalid ? "border-destructive focus:border-destructive" : ""
                    }`}
                    value={draft.discount_price}
                    onChange={(e) => setDraft({ ...draft, discount_price: e.target.value })}
                  />
                  {discountInvalid && (
                    <span className="mt-1 block text-[11px] font-bold text-destructive">
                      يجب أن يكون أقل من السعر الأساسي
                    </span>
                  )}
                </Field>

                <Field label="سعر التكلفة (اختياري)">
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    placeholder="لحساب صافي الربح"
                    className={`${inputCls} tabular-nums`}
                    value={draft.cost_price}
                    onChange={(e) => setDraft({ ...draft, cost_price: e.target.value })}
                  />
                </Field>

                <Field label="الكمية في المخزون *">
                  <input
                    type="number"
                    min="0"
                    step="1"
                    placeholder="0"
                    className={`${inputCls} tabular-nums`}
                    value={draft.stock}
                    onChange={(e) => setDraft({ ...draft, stock: e.target.value })}
                  />
                </Field>
              </div>

              {/* المؤشر المالي الدقيق مع تنبيه الخسارة */}
              {margin && (
                <div
                  className={`flex flex-wrap items-center justify-between gap-2 rounded-xl border p-3.5 text-xs ${
                    margin.isLoss
                      ? "border-rose-500/30 bg-rose-500/10 text-rose-800 dark:text-rose-200"
                      : margin.isBreakEven
                        ? "border-amber-500/30 bg-amber-500/10 text-amber-800 dark:text-amber-200"
                        : "border-emerald-500/30 bg-emerald-500/10 text-emerald-800 dark:text-emerald-200"
                  }`}
                >
                  <div className="flex items-center gap-2">
                    {margin.isLoss && <AlertTriangle className="h-4 w-4 shrink-0" />}
                    <span className="font-extrabold">المؤشر المالي للقطعة:</span>
                    <span className="tabular-nums">
                      البيع {margin.effectivePrice} {currencyLabel} − التكلفة {margin.costPrice}{" "}
                      {currencyLabel}
                    </span>
                  </div>
                  <div className="flex items-center gap-2 tabular-nums">
                    <span className="font-extrabold">
                      {margin.isLoss ? "خسارة: " : "صافي الربح: "}
                      {margin.netProfit} {currencyLabel}
                    </span>
                    <span className="rounded-lg bg-background/70 px-2 py-0.5 font-extrabold">
                      هامش {margin.marginPercent}%
                    </span>
                  </div>
                </div>
              )}

              {/* حالة العرض والظهور */}
              <div className="rounded-xl border border-border bg-secondary/20 p-4">
                <p className="text-xs font-bold text-foreground">حالة العرض والتمييز</p>
                <div className="mt-3 flex flex-wrap gap-5 text-xs font-bold">
                  <Check
                    label="معروض في المتجر"
                    value={draft.status}
                    onChange={(v) => setDraft({ ...draft, status: v })}
                  />
                  <Check
                    label="منتج مميز في الواجهة"
                    value={draft.is_featured}
                    onChange={(v) => setDraft({ ...draft, is_featured: v })}
                  />
                  <Check
                    label="الأكثر مبيعاً"
                    value={draft.is_bestseller}
                    onChange={(v) => setDraft({ ...draft, is_bestseller: v })}
                  />
                </div>
              </div>

              {/* أسعار مخصصة للعملات الأخرى */}
              {currencies.filter((c) => !c.is_default).length > 0 && (
                <div className="rounded-xl border border-border bg-card p-4">
                  <p className="text-xs font-bold text-foreground">
                    أسعار مخصصة لكل عملة (اختياري)
                  </p>
                  <p className="mt-0.5 text-[11px] text-muted-foreground">
                    اتركها فارغة ليتم التحويل تلقائياً من السعر الأساسي حسب سعر الصرف.
                  </p>
                  <div className="mt-3 grid gap-3 sm:grid-cols-2">
                    {currencies
                      .filter((c) => !c.is_default)
                      .map((c) => {
                        const v = draft.prices[c.code] ?? { price: "", discount_price: "" };
                        const setV = (patch: Partial<typeof v>) =>
                          setDraft({
                            ...draft,
                            prices: { ...draft.prices, [c.code]: { ...v, ...patch } },
                          });
                        return (
                          <div key={c.code} className="rounded-xl border border-border bg-secondary/20 p-3">
                            <p className="text-[11px] font-bold text-foreground">
                              {c.name} ({c.symbol})
                            </p>
                            <div className="mt-2 grid grid-cols-2 gap-2">
                              <input
                                type="number"
                                min="0"
                                step="0.01"
                                placeholder="السعر"
                                className={`${inputCls} mt-0 tabular-nums`}
                                value={v.price}
                                onChange={(e) => setV({ price: e.target.value })}
                              />
                              <input
                                type="number"
                                min="0"
                                step="0.01"
                                placeholder="سعر الخصم"
                                className={`${inputCls} mt-0 tabular-nums`}
                                value={v.discount_price}
                                onChange={(e) => setV({ discount_price: e.target.value })}
                              />
                            </div>
                          </div>
                        );
                      })}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* 3. الصور العامة */}
          {modalTab === "images" && (
            <div className="space-y-4">
              <MediaDimensionGuideCard
                slot="product"
                evaluation={dimensionEval}
                namingPreview={imageNamingPreview}
              />

              <div className="rounded-2xl border border-dashed border-border bg-secondary/20 p-6 text-center">
                <ImageIcon className="mx-auto h-8 w-8 text-primary" />
                <p className="mt-2 text-xs font-bold text-foreground">
                  رفع صور المنتج العامة (حتى 5 صور — تحويل تلقائي إلى WebP 82%)
                </p>
                <p className="mt-1 text-[11px] text-muted-foreground">
                  الصورة الأولى تظهر كغلاف رئيسي للمنتج في المتجر ({draft.images.length}/5).
                  لربط صورة بخيار تلقائياً أضف اللاحقة في اسم الملف مثل{" "}
                  <span dir="ltr" className="font-mono">-red</span> أو{" "}
                  <span dir="ltr" className="font-mono">-50ml</span>.
                </p>
                <label
                  className={`mt-3 inline-flex items-center gap-2 rounded-xl gradient-gold px-4 py-2 text-xs font-bold text-primary-foreground shadow-xs transition hover:opacity-95 ${
                    draft.images.length >= 5 ? "pointer-events-none opacity-50" : "cursor-pointer"
                  }`}
                >
                  <Plus className="h-4 w-4" /> اختيار صور من الجهاز
                  <input
                    type="file"
                    accept="image/*,.heic,.bmp,.tiff"
                    multiple
                    disabled={draft.images.length >= 5}
                    onChange={(e) => onUploadImages(e.target.files)}
                    className="hidden"
                  />
                </label>
              </div>

              {uploadConfirmation && (
                <UploadConfirmationCard
                  confirmation={uploadConfirmation}
                  onDismiss={onDismissConfirmation}
                />
              )}

              {draft.images.length > 0 && (
                <div className="space-y-2.5">
                  <p className="text-[11px] text-muted-foreground">
                    يمكنك تعيين أي صورة كصورة رئيسية بالضغط على النجمة، أو تحسينها بالذكاء الاصطناعي.
                  </p>
                  <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-5">
                    {draft.images.map((img, idx) => (
                      <div
                        key={img}
                        className={`relative overflow-hidden rounded-xl border bg-secondary/20 p-1.5 ${
                          idx === 0 ? "border-primary ring-1 ring-primary/30" : "border-border"
                        }`}
                      >
                        <div className="relative aspect-square overflow-hidden rounded-lg">
                          <SmartImage
                            paths={[img]}
                            fallback={fallbackFor()}
                            alt={`صورة المنتج ${idx + 1}`}
                            className="h-full w-full object-cover"
                          />
                          {idx === 0 && (
                            <span className="absolute top-1.5 start-1.5 rounded-md bg-primary px-1.5 py-0.5 text-[10px] font-bold text-primary-foreground shadow-xs">
                              رئيسية
                            </span>
                          )}
                        </div>
                        <div className="mt-1.5 flex items-center justify-between gap-1">
                          {idx > 0 ? (
                            <button
                              type="button"
                              onClick={() =>
                                setDraft({ ...draft, images: promoteImageToCover(draft.images, idx) })
                              }
                              title="تعيين كصورة رئيسية"
                              aria-label={`تعيين الصورة ${idx + 1} كرئيسية`}
                              className="flex flex-1 items-center justify-center gap-1 rounded-lg border border-border bg-card py-1 text-[10px] font-bold text-foreground transition hover:border-primary/50 hover:text-primary"
                            >
                              <Star className="h-3 w-3" /> رئيسية
                            </button>
                          ) : (
                            <span className="flex-1 text-center text-[10px] font-bold text-primary">
                              الغلاف
                            </span>
                          )}
                          <button
                            type="button"
                            title="تحسين بالذكاء الاصطناعي"
                            aria-label={`تحسين الصورة ${idx + 1} بالذكاء الاصطناعي`}
                            disabled={enhancing !== null}
                            onClick={() => onEnhanceImage(img)}
                            className="rounded-lg border border-primary/30 bg-primary/10 p-1.5 text-primary transition hover:bg-primary/20 disabled:opacity-50"
                          >
                            <Wand2
                              className={`h-3.5 w-3.5 ${enhancing === img ? "animate-pulse" : ""}`}
                            />
                          </button>
                          <button
                            type="button"
                            title="حذف الصورة"
                            aria-label={`حذف الصورة ${idx + 1}`}
                            onClick={() =>
                              setDraft({ ...draft, images: draft.images.filter((i) => i !== img) })
                            }
                            className="rounded-lg bg-destructive/10 p-1.5 text-destructive transition hover:bg-destructive/20"
                          >
                            <X className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* 4. الألوان والمقاسات */}
          {modalTab === "options" && (
            <div>
              {draft.id ? (
                <ProductOptionsEditor productId={draft.id} productImages={draft.images} />
              ) : (
                <div className="rounded-2xl border border-dashed border-primary/40 bg-secondary/20 p-6 text-center">
                  <Palette className="mx-auto h-9 w-9 text-primary" />
                  <h4 className="mt-2 text-sm font-extrabold text-foreground">
                    إدارة درجات الألوان وصور كل لون
                  </h4>
                  <p className="mx-auto mt-1 max-w-md text-xs leading-relaxed text-muted-foreground">
                    احفظ مسودة المنتج أولاً بنقرة واحدة لتتمكن من إضافة الألوان والمقاسات وربط صور
                    لكل درجة مباشرة.
                  </p>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => onSave(true)}
                    className="mt-4 inline-flex items-center gap-2 rounded-xl gradient-gold px-5 py-2.5 text-xs font-extrabold text-primary-foreground shadow-xs transition hover:opacity-95 disabled:opacity-50"
                  >
                    <CheckIcon className="h-4 w-4" /> حفظ المسودة والمتابعة إلى الألوان
                  </button>
                </div>
              )}
            </div>
          )}
        </div>

        {/* تذييل النافذة الثابت */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border bg-secondary/20 px-4 py-3 sm:px-6">
          <button
            type="button"
            onClick={onClose}
            disabled={busy}
            className="rounded-xl border border-border bg-card px-5 py-2 text-xs font-bold text-foreground transition hover:bg-secondary disabled:opacity-50"
          >
            إلغاء
          </button>

          <button
            type="button"
            onClick={() => onSave(false)}
            disabled={busy}
            className="inline-flex items-center gap-2 rounded-xl gradient-gold px-6 py-2.5 text-xs font-extrabold text-primary-foreground shadow-xs transition hover:opacity-95 active:scale-[0.99] disabled:opacity-60"
          >
            {busy ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <CheckIcon className="h-4 w-4" />
            )}
            <span>{draft.id ? "حفظ التعديلات" : "حفظ المنتج"}</span>
          </button>
        </div>
      </div>
    </div>
  );
}

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="block">
      <span className="text-xs font-bold text-foreground">{label}</span>
      {children}
    </label>
  );
}

function Check({
  label,
  value,
  onChange,
}: {
  label: string;
  value: boolean;
  onChange: (v: boolean) => void;
}) {
  return (
    <label className="flex cursor-pointer items-center gap-2 select-none">
      <input
        type="checkbox"
        checked={value}
        onChange={(e) => onChange(e.target.checked)}
        className="h-4 w-4 rounded border-border text-primary accent-primary"
      />
      <span className="text-xs text-foreground">{label}</span>
    </label>
  );
}
