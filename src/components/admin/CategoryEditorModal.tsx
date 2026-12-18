import { useEffect } from "react";
import { Check, ImagePlus, Loader2, Wand2, X } from "lucide-react";
import type { Category, CategoryKind } from "@/lib/store";
import { validateSmartCategoryRule } from "@/lib/admin/catalog-management-helpers";
import { MediaDimensionGuideCard } from "@/components/admin/dam/MediaDimensionGuideCard";
import { UploadConfirmationCard } from "@/components/admin/dam/UploadConfirmationCard";
import type { DimensionEvaluation } from "@/lib/dam/dimensions";
import type { DamUploadConfirmation } from "@/lib/dam/processor.server";
import { normalizeBrandSlug, suggestCategoryCode } from "@/lib/dam/naming";

export type CategoryEditForm = {
  name: string;
  slug: string;
  parent: string;
  order: string;
  desc: string;
  icon: string;
  color: string;
  kind: CategoryKind;
  smartType: string;
  smartMin: string;
  smartMax: string;
  active: boolean;
  seoTitle: string;
  seoDesc: string;
  seoKeys: string;
};

export const CATEGORY_KIND_LABELS: Record<CategoryKind, string> = {
  standard: "قسم عادي",
  group: "مجموعة منتجات",
  smart: "قسم ذكي",
  brand: "علامة تجارية",
};

export const SMART_RULE_LABELS: Record<string, string> = {
  bestseller: "الأكثر مبيعاً",
  featured: "المنتجات المميزة",
  "top-rated": "الأعلى تقييماً",
  new: "المنتجات الجديدة",
  deals: "العروض والتخفيضات",
  price: "حسب نطاق السعر",
};

const QUICK_ICONS = ["🏷️", "🔥", "💸", "🎁", "✨", "💄", "🧴", "🌸", "💇‍♀️", "🔌"];

const inputCls =
  "mt-1.5 w-full rounded-xl border border-border bg-background px-3 py-2 text-xs text-foreground outline-none transition placeholder:text-muted-foreground/70 focus:border-primary focus:ring-2 focus:ring-primary/15";

type CategoryEditorModalProps = {
  editing: Category;
  form: CategoryEditForm;
  setForm: (next: CategoryEditForm) => void;
  parentOptions: Category[];
  saving: boolean;
  aiBusy: boolean;
  onClose: () => void;
  onSave: () => void;
  onUploadCover: (file: File | undefined) => void;
  onGenerateCover: () => void;
  dimensionEval?: DimensionEvaluation | null;
  uploadConfirmation?: DamUploadConfirmation | null;
  onDismissConfirmation?: () => void;
};

export function CategoryEditorModal({
  editing,
  form,
  setForm,
  parentOptions,
  saving,
  aiBusy,
  onClose,
  onSave,
  onUploadCover,
  onGenerateCover,
  dimensionEval,
  uploadConfirmation,
  onDismissConfirmation,
}: CategoryEditorModalProps) {
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !saving) onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [saving, onClose]);

  const smartValidation =
    form.kind === "smart"
      ? validateSmartCategoryRule(form.smartType, form.smartMin, form.smartMax)
      : { ok: true as const, min: null, max: null };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="category-editor-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-3 backdrop-blur-[2px] sm:p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget && !saving) onClose();
      }}
    >
      <div className="flex max-h-[92vh] w-full max-w-xl flex-col overflow-hidden rounded-2xl border border-border bg-card shadow-2xl">
        {/* رأس النافذة */}
        <div className="flex items-center justify-between gap-3 border-b border-border px-5 py-3.5">
          <div className="min-w-0">
            <h2
              id="category-editor-title"
              className="truncate font-display text-base font-extrabold text-foreground sm:text-lg"
            >
              تعديل: {editing.name}
            </h2>
            <p className="mt-0.5 text-[11px] text-muted-foreground">
              تحرير البيانات الأساسية والمظهر وقواعد العرض وتحسين محركات البحث (SEO).
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={saving}
            aria-label="إغلاق نافذة تعديل القسم"
            className="rounded-xl p-2 text-muted-foreground transition hover:bg-secondary hover:text-foreground disabled:opacity-50"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* المحتوى القابل للتمرير */}
        <div className="flex-1 space-y-4 overflow-y-auto px-5 py-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="block">
              <span className="text-xs font-bold text-foreground">اسم القسم *</span>
              <input
                className={inputCls}
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
              />
            </label>

            <label className="block">
              <span className="text-xs font-bold text-foreground">الرابط (Slug)</span>
              <input
                dir="ltr"
                className={inputCls}
                value={form.slug}
                onChange={(e) => setForm({ ...form, slug: e.target.value })}
              />
            </label>

            <label className="block">
              <span className="text-xs font-bold text-foreground">يتبع لـ</span>
              <select
                className={inputCls}
                value={form.parent}
                onChange={(e) => setForm({ ...form, parent: e.target.value })}
              >
                <option value="">قسم رئيسي</option>
                {parentOptions.map((r) => (
                  <option key={r.id} value={r.id}>
                    تحت: {r.name}
                  </option>
                ))}
              </select>
            </label>

            <label className="block">
              <span className="text-xs font-bold text-foreground">نوع القسم</span>
              <select
                className={inputCls}
                value={form.kind}
                onChange={(e) => setForm({ ...form, kind: e.target.value as CategoryKind })}
              >
                {Object.entries(CATEGORY_KIND_LABELS).map(([k, v]) => (
                  <option key={k} value={k}>
                    {v}
                  </option>
                ))}
              </select>
            </label>
          </div>

          {form.kind === "smart" && (
            <div className="space-y-3 rounded-xl border border-primary/25 bg-primary/5 p-3.5">
              <label className="block">
                <span className="text-xs font-bold text-foreground">شرط القسم الذكي</span>
                <select
                  className={inputCls}
                  value={form.smartType}
                  onChange={(e) => setForm({ ...form, smartType: e.target.value })}
                >
                  {Object.entries(SMART_RULE_LABELS).map(([k, v]) => (
                    <option key={k} value={k}>
                      {v}
                    </option>
                  ))}
                </select>
              </label>
              {form.smartType === "price" && (
                <div className="space-y-1.5">
                  <div className="grid grid-cols-2 gap-2.5">
                    <input
                      type="number"
                      min="0"
                      className={`${inputCls} mt-0 tabular-nums`}
                      placeholder="الحد الأدنى للسعر"
                      value={form.smartMin}
                      onChange={(e) => setForm({ ...form, smartMin: e.target.value })}
                    />
                    <input
                      type="number"
                      min="0"
                      className={`${inputCls} mt-0 tabular-nums`}
                      placeholder="الحد الأعلى للسعر"
                      value={form.smartMax}
                      onChange={(e) => setForm({ ...form, smartMax: e.target.value })}
                    />
                  </div>
                  {!smartValidation.ok && (
                    <p className="text-[11px] font-bold text-destructive">
                      {smartValidation.error}
                    </p>
                  )}
                </div>
              )}
            </div>
          )}

          <label className="block">
            <span className="text-xs font-bold text-foreground">الوصف</span>
            <textarea
              rows={2}
              className={inputCls}
              placeholder="وصف مختصر يظهر أعلى صفحة القسم في المتجر…"
              value={form.desc}
              onChange={(e) => setForm({ ...form, desc: e.target.value })}
            />
          </label>

          {/* الهوية البصرية */}
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="block">
                <span className="text-xs font-bold text-foreground">أيقونة (رمز اختياري)</span>
                <input
                  className={inputCls}
                  placeholder="مثال: ✨"
                  value={form.icon}
                  onChange={(e) => setForm({ ...form, icon: e.target.value })}
                />
              </label>
              <div className="mt-2 flex flex-wrap gap-1">
                {QUICK_ICONS.map((ic) => (
                  <button
                    key={ic}
                    type="button"
                    onClick={() => setForm({ ...form, icon: form.icon === ic ? "" : ic })}
                    aria-label={`اختيار الأيقونة ${ic}`}
                    className={`rounded-lg border px-2 py-1 text-sm transition ${
                      form.icon === ic
                        ? "border-primary bg-primary/10"
                        : "border-border bg-background hover:bg-secondary"
                    }`}
                  >
                    {ic}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-3">
              <label className="block">
                <span className="text-xs font-bold text-foreground">لون مميز للقسم</span>
                <div className="mt-1.5 flex items-center gap-2">
                  <input
                    type="color"
                    aria-label="اختيار لون القسم"
                    className="h-9 w-11 shrink-0 cursor-pointer rounded-xl border border-border bg-background p-0.5"
                    value={form.color || "#D4AF37"}
                    onChange={(e) => setForm({ ...form, color: e.target.value })}
                  />
                  <input
                    dir="ltr"
                    className={`${inputCls} mt-0`}
                    placeholder="#D4AF37"
                    value={form.color}
                    onChange={(e) => setForm({ ...form, color: e.target.value })}
                  />
                  {form.color && (
                    <button
                      type="button"
                      onClick={() => setForm({ ...form, color: "" })}
                      aria-label="إزالة اللون"
                      className="rounded-lg border border-border px-2 py-2 text-[11px] text-muted-foreground hover:text-foreground"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
              </label>

              <label className="block">
                <span className="text-xs font-bold text-foreground">الترتيب</span>
                <input
                  type="number"
                  min="0"
                  className={`${inputCls} tabular-nums`}
                  value={form.order}
                  onChange={(e) => setForm({ ...form, order: e.target.value })}
                />
              </label>
            </div>
          </div>

          <label className="flex cursor-pointer items-center gap-2.5 rounded-xl border border-border bg-secondary/25 p-3">
            <input
              type="checkbox"
              checked={form.active}
              onChange={(e) => setForm({ ...form, active: e.target.checked })}
              className="h-4 w-4 rounded accent-primary"
            />
            <span className="text-xs font-bold text-foreground">
              القسم مفعّل ويظهر للعملاء في المتجر
            </span>
          </label>

          {/* صورة الغلاف مع إرشادات المقاس وتأكيد الفهرسة */}
          <div className="space-y-3">
            <MediaDimensionGuideCard
              slot={form.kind === "brand" ? "brand_cover" : "category_cover"}
              evaluation={dimensionEval}
              namingPreview={
                form.kind === "brand"
                  ? `br-${normalizeBrandSlug(form.slug || form.name)}-cover.webp`
                  : `cat-${suggestCategoryCode(form.name || form.slug)}-cover.webp`
              }
            />
            <div className="flex items-center gap-2">
              <label className="flex flex-1 cursor-pointer items-center justify-between rounded-xl border border-dashed border-border bg-secondary/20 px-3.5 py-2.5 text-xs font-bold text-primary transition hover:border-primary/50">
                <span>رفع صورة الغلاف (Cover) — تحويل تلقائي WebP 82%</span>
                <ImagePlus className="h-4 w-4" />
                <input
                  type="file"
                  accept="image/*,.heic,.bmp,.tiff"
                  className="hidden"
                  onChange={(e) => onUploadCover(e.target.files?.[0])}
                />
              </label>
              <button
                type="button"
                onClick={onGenerateCover}
                disabled={aiBusy}
                title="توليد غلاف بالذكاء الاصطناعي"
                aria-label="توليد صورة غلاف بالذكاء الاصطناعي"
                className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-border bg-background px-3 text-xs font-bold text-primary transition hover:bg-secondary disabled:opacity-50"
              >
                <Wand2 className={`h-4 w-4 ${aiBusy ? "animate-pulse" : ""}`} />
                <span className="hidden sm:inline">توليد غلاف</span>
              </button>
            </div>
            {uploadConfirmation && (
              <UploadConfirmationCard
                confirmation={uploadConfirmation}
                onDismiss={onDismissConfirmation}
              />
            )}
          </div>

          {/* تحسين الظهور SEO */}
          <div className="space-y-2.5 rounded-xl border border-border bg-secondary/20 p-3.5">
            <p className="text-xs font-extrabold text-foreground">تحسين محركات البحث (SEO)</p>
            <input
              className={`${inputCls} mt-0`}
              placeholder="عنوان الصفحة (SEO Title)"
              value={form.seoTitle}
              onChange={(e) => setForm({ ...form, seoTitle: e.target.value })}
            />
            <textarea
              rows={2}
              className={`${inputCls} mt-0`}
              placeholder="وصف الصفحة (Meta Description)"
              value={form.seoDesc}
              onChange={(e) => setForm({ ...form, seoDesc: e.target.value })}
            />
            <input
              className={`${inputCls} mt-0`}
              placeholder="الكلمات المفتاحية مفصولة بفاصلة"
              value={form.seoKeys}
              onChange={(e) => setForm({ ...form, seoKeys: e.target.value })}
            />
          </div>
        </div>

        {/* التذييل */}
        <div className="flex items-center justify-between gap-2 border-t border-border bg-secondary/20 px-5 py-3">
          <button
            type="button"
            onClick={onClose}
            disabled={saving}
            className="rounded-xl border border-border bg-card px-5 py-2 text-xs font-bold text-foreground transition hover:bg-secondary disabled:opacity-50"
          >
            إلغاء
          </button>
          <button
            type="button"
            onClick={onSave}
            disabled={saving || !smartValidation.ok}
            className="inline-flex items-center gap-2 rounded-xl gradient-gold px-6 py-2.5 text-xs font-extrabold text-primary-foreground shadow-xs transition hover:opacity-95 disabled:opacity-50"
          >
            {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Check className="h-4 w-4" />}
            <span>حفظ التعديلات</span>
          </button>
        </div>
      </div>
    </div>
  );
}
