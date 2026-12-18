import { useMemo, useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useQueryClient } from "@tanstack/react-query";
import { showConfirm } from "@/components/admin/ConfirmModal";
import {
  ArrowDown,
  ArrowUp,
  ChevronDown,
  ChevronLeft,
  ChevronsDownUp,
  ChevronsUpDown,
  Copy,
  ExternalLink,
  Eye,
  EyeOff,
  FolderTree,
  GripVertical,
  ImagePlus,
  Pencil,
  Plus,
  RotateCcw,
  Search,
  Sparkles,
  Tag,
  Trash2,
  Wand2,
  X,
} from "lucide-react";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { generateCategoryImage } from "@/lib/category-image.functions";
import { supabase } from "@/integrations/supabase/client";
import { SmartImage } from "@/components/SmartImage";
import { EmptyState, LoadingRows } from "@/components/admin/ui/AdminUI";
import {
  CategoryEditorModal,
  CATEGORY_KIND_LABELS,
  SMART_RULE_LABELS,
  type CategoryEditForm,
} from "@/components/admin/CategoryEditorModal";
import { uploadImage, useAdminCategories, useAllProducts } from "@/lib/admin";
import {
  evaluateImageDimensions,
  measureBrowserImageFile,
  type DimensionEvaluation,
} from "@/lib/dam/dimensions";
import { normalizeBrandSlug, suggestCategoryCode } from "@/lib/dam/naming";
import { uploadDamMediaFile } from "@/lib/dam/client";
import type { DamUploadConfirmation } from "@/lib/dam/processor.server";
import { useAdmin } from "@/hooks/useAdmin";
import { fallbackFor } from "@/lib/images";
import {
  childrenOf,
  descendantIds,
  rootCategories,
  useProductLinks,
  type Category,
  type CategoryKind,
  type SmartRule,
} from "@/lib/store";
import {
  computeCategoryProductCounts,
  ensureUniqueSlug,
  filterCategoryTree,
  reorderCategorySiblings,
  validateSmartCategoryRule,
  type CategoryVisibilityFilter,
} from "@/lib/admin/catalog-management-helpers";

export const Route = createFileRoute("/admin/categories")({
  head: () => ({
    meta: [{ title: "إدارة الأقسام والماركات | لوحة التحكم" }, { name: "robots", content: "noindex" }],
  }),
  component: AdminCategories,
});

const inputCls =
  "w-full rounded-xl border border-border bg-background px-3.5 py-2 text-xs font-medium outline-none transition placeholder:text-muted-foreground/70 focus:border-primary focus:ring-2 focus:ring-primary/15";

type CategoryTab = "categories" | "brands" | "smart";

type CategoryRowProps = {
  category: Category;
  depth: number;
  siblingIndex: number;
  siblingCount: number;
  allCategories: Category[];
  visibleIds: Set<string>;
  autoExpandedIds: Set<string>;
  directMatchIds: Set<string>;
  hasActiveSearch: boolean;
  collapsed: Record<string, boolean>;
  onToggleCollapse: (id: string, currentlyOpen: boolean) => void;
  productCounts: { direct: Map<string, number>; totalWithChildren: Map<string, number> };
  canManage: boolean;
  dragId: string | null;
  dragOverId: string | null;
  onDragStart: (id: string) => void;
  onDragEnter: (id: string) => void;
  onDragEnd: () => void;
  onDropOnCategory: (target: Category, inside: boolean) => void;
  onMoveSibling: (c: Category, direction: -1 | 1) => void;
  onToggleActive: (c: Category) => void;
  onOpenEdit: (c: Category) => void;
  onRemove: (c: Category) => void;
  onChangeImage: (c: Category, file: File | undefined) => void;
  onAiImage: (c: Category) => void;
  aiFor: string | null;
  subFor: string | null;
  subName: string;
  setSubFor: (id: string | null) => void;
  setSubName: (val: string) => void;
  onCreateSub: (parentId: string) => void;
  busy: boolean;
};

/** Extracted outside parent render so expanding/typing never remounts sibling DOM trees. */
function CategoryRow({
  category: c,
  depth,
  siblingIndex,
  siblingCount,
  allCategories,
  visibleIds,
  autoExpandedIds,
  directMatchIds,
  hasActiveSearch,
  collapsed,
  onToggleCollapse,
  productCounts,
  canManage,
  dragId,
  dragOverId,
  onDragStart,
  onDragEnter,
  onDragEnd,
  onDropOnCategory,
  onMoveSibling,
  onToggleActive,
  onOpenEdit,
  onRemove,
  onChangeImage,
  onAiImage,
  aiFor,
  subFor,
  subName,
  setSubFor,
  setSubName,
  onCreateSub,
  busy,
}: CategoryRowProps) {
  const allKids = childrenOf(allCategories, c.id);
  const visibleKids = allKids.filter((k) => visibleIds.has(k.id));
  const isOpen = autoExpandedIds.has(c.id) || !collapsed[c.id];
  const isDirectMatch = hasActiveSearch && directMatchIds.has(c.id);
  const isDragging = dragId === c.id;
  const isDropTarget = dragOverId === c.id && dragId !== null && dragId !== c.id;

  const directCount = productCounts.direct.get(c.id) ?? 0;
  const totalCount = productCounts.totalWithChildren.get(c.id) ?? 0;
  const isActive = c.is_active !== false;

  return (
    <div>
      <div
        draggable={canManage}
        onDragStart={() => {
          if (canManage) onDragStart(c.id);
        }}
        onDragEnter={(e) => {
          e.preventDefault();
          if (canManage) onDragEnter(c.id);
        }}
        onDragOver={(e) => {
          if (canManage) e.preventDefault();
        }}
        onDragEnd={onDragEnd}
        onDrop={(e) => {
          e.stopPropagation();
          if (canManage) onDropOnCategory(c, e.shiftKey);
        }}
        className={`flex flex-wrap items-center gap-2.5 rounded-2xl border bg-card p-3 transition ${
          isDropTarget
            ? "border-primary bg-primary/5 ring-2 ring-primary/25"
            : isDirectMatch
              ? "border-primary/50 bg-primary/[0.03]"
              : "border-border hover:border-primary/35"
        } ${isDragging ? "opacity-50" : ""} ${!isActive ? "opacity-75" : ""}`}
      >
        {/* مقبض السحب + أسهم الترتيب */}
        {canManage && (
          <div className="flex items-center gap-0.5">
            <span
              className="cursor-grab p-1 text-muted-foreground hover:text-foreground"
              title="اسحب للترتيب (اضغط Shift أثناء الإفلات لجعله فرعياً)"
            >
              <GripVertical className="h-4 w-4" />
            </span>
            <div className="flex flex-col">
              <button
                type="button"
                disabled={siblingIndex === 0}
                onClick={() => onMoveSibling(c, -1)}
                aria-label={`تحريك ${c.name} لأعلى`}
                className="rounded p-0.5 text-muted-foreground transition hover:bg-secondary hover:text-foreground disabled:opacity-25"
              >
                <ArrowUp className="h-3 w-3" />
              </button>
              <button
                type="button"
                disabled={siblingIndex >= siblingCount - 1}
                onClick={() => onMoveSibling(c, 1)}
                aria-label={`تحريك ${c.name} لأسفل`}
                className="rounded p-0.5 text-muted-foreground transition hover:bg-secondary hover:text-foreground disabled:opacity-25"
              >
                <ArrowDown className="h-3 w-3" />
              </button>
            </div>
          </div>
        )}

        {/* زر الطي والتوسيع */}
        {allKids.length > 0 ? (
          <button
            type="button"
            onClick={() => onToggleCollapse(c.id, isOpen)}
            aria-expanded={isOpen}
            aria-label={isOpen ? `طي فروع ${c.name}` : `توسيع فروع ${c.name}`}
            className="rounded-lg p-1.5 text-muted-foreground transition hover:bg-secondary hover:text-foreground"
          >
            {isOpen ? <ChevronDown className="h-4 w-4" /> : <ChevronLeft className="h-4 w-4" />}
          </button>
        ) : (
          <span className="w-7 shrink-0" />
        )}

        {/* صورة القسم */}
        <div className="relative h-11 w-11 shrink-0">
          <SmartImage
            paths={c.image ? [c.image] : c.cover_image ? [c.cover_image] : []}
            fallback={fallbackFor(c.slug)}
            alt={c.name}
            size="card"
            className="h-11 w-11 rounded-xl border border-border/60 object-cover"
          />
          {!c.image && (
            <span
              className="absolute -top-1 -end-1 h-2.5 w-2.5 rounded-full bg-amber-500 ring-2 ring-card"
              title="بدون صورة مصغرة"
            />
          )}
        </div>

        {/* الاسم والبيانات الموحدة بدون زحمة شارات */}
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            {c.color && (
              <span
                className="h-2.5 w-2.5 shrink-0 rounded-full border border-black/10"
                style={{ backgroundColor: c.color }}
                aria-hidden="true"
              />
            )}
            <p className="truncate font-display text-sm font-extrabold text-foreground">
              {c.icon ? `${c.icon} ` : ""}
              {c.name}
            </p>
            {!isActive && (
              <span className="shrink-0 rounded-md bg-secondary px-1.5 py-0.5 text-[10px] font-bold text-muted-foreground">
                مخفي
              </span>
            )}
          </div>

          <p className="mt-0.5 truncate text-[11px] text-muted-foreground tabular-nums">
            <span className="font-semibold text-foreground/80">
              {CATEGORY_KIND_LABELS[(c.kind ?? "standard") as CategoryKind]}
            </span>
            {c.kind === "smart" && c.smart_rule?.type
              ? ` · ${SMART_RULE_LABELS[c.smart_rule.type] ?? c.smart_rule.type}`
              : ""}
            {` · ${totalCount} منتج`}
            {allKids.length > 0 && totalCount !== directCount ? ` (${directCount} مباشر)` : ""}
            {allKids.length > 0 ? ` · ${allKids.length} فرعي` : ""}
            {` · ترتيب ${c.sort_order}`}
          </p>
        </div>

        {/* أزرار الإجراءات */}
        <div className="flex flex-wrap items-center gap-1">
          <Link
            to="/products"
            search={{ category: c.slug } as never}
            target="_blank"
            title="عرض منتجات القسم في المتجر"
            aria-label={`عرض منتجات ${c.name} في المتجر`}
            className="rounded-lg border border-border bg-background p-2 text-muted-foreground transition hover:border-primary/40 hover:text-primary"
          >
            <ExternalLink className="h-3.5 w-3.5" />
          </Link>

          <button
            type="button"
            onClick={() => {
              const url = `${window.location.origin}/products?category=${encodeURIComponent(c.slug)}`;
              void navigator.clipboard.writeText(url);
              toast.success(`تم نسخ رابط «${c.name}»`);
            }}
            title="نسخ رابط القسم المباشر"
            aria-label={`نسخ رابط ${c.name}`}
            className="rounded-lg border border-border bg-background p-2 text-muted-foreground transition hover:border-primary/40 hover:text-primary"
          >
            <Copy className="h-3.5 w-3.5" />
          </button>

          {canManage && (
            <>
              <button
                type="button"
                onClick={() => onToggleActive(c)}
                title={isActive ? "إخفاء القسم من المتجر" : "إظهار القسم في المتجر"}
                aria-label={`${isActive ? "إخفاء" : "إظهار"} ${c.name}`}
                className="rounded-lg border border-border bg-background p-2 text-foreground transition hover:bg-secondary"
              >
                {isActive ? (
                  <Eye className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                ) : (
                  <EyeOff className="h-3.5 w-3.5 text-muted-foreground" />
                )}
              </button>

              <label
                title="تغيير صورة القسم"
                aria-label={`تغيير صورة ${c.name}`}
                className="cursor-pointer rounded-lg border border-border bg-background p-2 text-foreground transition hover:bg-secondary"
              >
                <ImagePlus className="h-3.5 w-3.5" />
                <input
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={(e) => onChangeImage(c, e.target.files?.[0])}
                />
              </label>

              <button
                type="button"
                onClick={() => onAiImage(c)}
                disabled={aiFor === c.id + "image"}
                title="توليد صورة بالذكاء الاصطناعي"
                aria-label={`توليد صورة بالذكاء الاصطناعي لقسم ${c.name}`}
                className="rounded-lg border border-border bg-background p-2 text-primary transition hover:bg-primary/10 disabled:opacity-50"
              >
                <Wand2 className={`h-3.5 w-3.5 ${aiFor === c.id + "image" ? "animate-pulse" : ""}`} />
              </button>

              {c.kind !== "smart" && c.kind !== "brand" && (
                <button
                  type="button"
                  onClick={() => {
                    setSubFor(c.id);
                    setSubName("");
                  }}
                  title="إضافة قسم فرعي"
                  aria-label={`إضافة قسم فرعي تحت ${c.name}`}
                  className="rounded-lg border border-border bg-background p-2 text-primary transition hover:bg-primary/10"
                >
                  <Plus className="h-3.5 w-3.5" />
                </button>
              )}

              <button
                type="button"
                onClick={() => onOpenEdit(c)}
                title="تعديل القسم"
                aria-label={`تعديل ${c.name}`}
                className="rounded-lg border border-border bg-background p-2 text-foreground transition hover:bg-secondary"
              >
                <Pencil className="h-3.5 w-3.5" />
              </button>

              <button
                type="button"
                onClick={() => onRemove(c)}
                title="حذف القسم"
                aria-label={`حذف ${c.name}`}
                className="rounded-lg bg-destructive/10 p-2 text-destructive transition hover:bg-destructive/20"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            </>
          )}
        </div>
      </div>

      {/* نموذج إضافة قسم فرعي سريع */}
      {canManage && subFor === c.id && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            onCreateSub(c.id);
          }}
          className="mt-2 flex flex-wrap gap-2"
          style={{ marginInlineStart: 20 }}
        >
          <input
            autoFocus
            value={subName}
            onChange={(e) => setSubName(e.target.value)}
            placeholder={`قسم فرعي جديد تحت: ${c.name}`}
            className={`min-w-44 flex-1 ${inputCls}`}
          />
          <button
            type="submit"
            disabled={busy}
            className="rounded-xl gradient-gold px-4 py-2 text-xs font-extrabold text-primary-foreground shadow-xs transition hover:opacity-95 disabled:opacity-50"
          >
            إضافة فرعي
          </button>
          <button
            type="button"
            onClick={() => setSubFor(null)}
            className="rounded-xl border border-border bg-card px-3.5 py-2 text-xs font-bold text-foreground hover:bg-secondary"
          >
            إلغاء
          </button>
        </form>
      )}

      {/* الفروع */}
      {isOpen && visibleKids.length > 0 && (
        <div className="mt-2 space-y-2 border-s border-border ps-3">
          {visibleKids.map((k, idx) => (
            <CategoryRow
              key={k.id}
              category={k}
              depth={depth + 1}
              siblingIndex={idx}
              siblingCount={visibleKids.length}
              allCategories={allCategories}
              visibleIds={visibleIds}
              autoExpandedIds={autoExpandedIds}
              directMatchIds={directMatchIds}
              hasActiveSearch={hasActiveSearch}
              collapsed={collapsed}
              onToggleCollapse={onToggleCollapse}
              productCounts={productCounts}
              canManage={canManage}
              dragId={dragId}
              dragOverId={dragOverId}
              onDragStart={onDragStart}
              onDragEnter={onDragEnter}
              onDragEnd={onDragEnd}
              onDropOnCategory={onDropOnCategory}
              onMoveSibling={onMoveSibling}
              onToggleActive={onToggleActive}
              onOpenEdit={onOpenEdit}
              onRemove={onRemove}
              onChangeImage={onChangeImage}
              onAiImage={onAiImage}
              aiFor={aiFor}
              subFor={subFor}
              subName={subName}
              setSubFor={setSubFor}
              setSubName={setSubName}
              onCreateSub={onCreateSub}
              busy={busy}
            />
          ))}
        </div>
      )}
    </div>
  );
}

function AdminCategories() {
  const qc = useQueryClient();
  const { data: categories = [], isLoading } = useAdminCategories();
  const { data: products = [] } = useAllProducts();
  const { data: productLinks = [] } = useProductLinks();
  const { can, isViewer, isAddOnly } = useAdmin();
  const canManage = can("manage_categories") && !isViewer && !isAddOnly;

  const [name, setName] = useState("");
  const [tab, setTab] = useState<CategoryTab>("categories");
  const [q, setQ] = useState("");
  const [visibility, setVisibility] = useState<CategoryVisibilityFilter>("all");
  const [busy, setBusy] = useState(false);

  const [subFor, setSubFor] = useState<string | null>(null);
  const [subName, setSubName] = useState("");
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>({});
  const [dragId, setDragId] = useState<string | null>(null);
  const [dragOverId, setDragOverId] = useState<string | null>(null);
  const [editing, setEditing] = useState<Category | null>(null);
  const [savingEdit, setSavingEdit] = useState(false);
  const [aiFor, setAiFor] = useState<string | null>(null);
  const [dimensionEval, setDimensionEval] = useState<DimensionEvaluation | null>(null);
  const [uploadConfirmation, setUploadConfirmation] = useState<DamUploadConfirmation | null>(null);
  const genImage = useServerFn(generateCategoryImage);

  const [form, setForm] = useState<CategoryEditForm>({
    name: "",
    slug: "",
    parent: "",
    order: "0",
    desc: "",
    icon: "",
    color: "",
    kind: "standard",
    smartType: "new",
    smartMin: "",
    smartMax: "",
    active: true,
    seoTitle: "",
    seoDesc: "",
    seoKeys: "",
  });

  const refresh = async () => {
    await Promise.all([
      qc.invalidateQueries({ queryKey: ["admin", "categories"] }),
      qc.invalidateQueries({ queryKey: ["categories"] }),
      qc.invalidateQueries({ queryKey: ["brands"] }),
    ]);
  };

  const productCounts = useMemo(
    () => computeCategoryProductCounts(categories, products, productLinks),
    [categories, products, productLinks],
  );

  const syncBrandTable = async (
    oldSlug: string | null,
    next: { name: string; slug: string; image?: string | null },
  ) => {
    try {
      if (oldSlug) {
        const { data: existing } = await supabase
          .from("brands")
          .select("id")
          .eq("slug", oldSlug)
          .maybeSingle();
        if (existing?.id) {
          await supabase
            .from("brands")
            .update({
              name: next.name,
              slug: next.slug,
              ...(next.image !== undefined ? { image: next.image } : {}),
            })
            .eq("id", existing.id);
          return;
        }
      }
      const { data: byNewSlug } = await supabase
        .from("brands")
        .select("id")
        .eq("slug", next.slug)
        .maybeSingle();
      if (byNewSlug?.id) {
        await supabase
          .from("brands")
          .update({
            name: next.name,
            ...(next.image !== undefined ? { image: next.image } : {}),
          })
          .eq("id", byNewSlug.id);
      } else {
        await supabase
          .from("brands")
          .insert({ name: next.name, slug: next.slug, image: next.image ?? null });
      }
    } catch {
      /* non-fatal brand table sync */
    }
  };

  const create = async (value: string, parent: string | null) => {
    if (!canManage) {
      toast.error("لا تملك صلاحية إضافة أقسام");
      return false;
    }
    const trimmed = value.trim();
    if (!trimmed) {
      toast.error("اسم التصنيف مطلوب");
      return false;
    }
    setBusy(true);
    try {
      const kind: CategoryKind = parent
        ? "standard"
        : tab === "brands"
          ? "brand"
          : tab === "smart"
            ? "smart"
            : "standard";

      const uniqueSlug = ensureUniqueSlug(
        trimmed,
        categories.map((c) => c.slug),
        undefined,
        "category",
      );

      const siblings = categories.filter((c) => (c.parent_id ?? null) === parent);
      const nextSortOrder =
        siblings.reduce((max, s) => Math.max(max, Number(s.sort_order || 0)), 0) + 1;

      const { error } = await supabase.from("categories").insert({
        name: trimmed,
        slug: uniqueSlug,
        sort_order: nextSortOrder,
        parent_id: parent,
        kind,
        smart_rule: kind === "smart" ? { type: "new" } : null,
        seo_title: `${trimmed} | مفتاح الجمال`,
        seo_description: `تسوق أفضل منتجات ${trimmed} الأصلية بأسعار مناسبة مع توصيل لكل محافظات اليمن.`,
        seo_keywords: `${trimmed}, مفتاح الجمال, العناية والتجميل, اليمن`,
      });

      if (error) throw error;

      if (kind === "brand") {
        await syncBrandTable(null, { name: trimmed, slug: uniqueSlug, image: null });
      }

      toast.success("تمت الإضافة بنجاح");
      await refresh();
      return true;
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "تعذرت الإضافة");
      return false;
    } finally {
      setBusy(false);
    }
  };

  const update = async (c: Category, patch: Record<string, unknown>) => {
    if (!canManage) {
      toast.error("لا تملك صلاحية تعديل الأقسام");
      return false;
    }
    const { error } = await supabase
      .from("categories")
      .update(patch as never)
      .eq("id", c.id);
    if (error) {
      toast.error(error.message);
      return false;
    }
    await refresh();
    return true;
  };

  const remove = async (c: Category) => {
    if (!canManage) return;
    if (childrenOf(categories, c.id).length > 0) {
      toast.error("احذف الأقسام الفرعية التابعة أولاً");
      return;
    }
    const linkedProducts = productCounts.direct.get(c.id) ?? 0;
    const warning =
      linkedProducts > 0
        ? `يوجد ${linkedProducts} منتج مرتبط بهذا القسم، وستبقى المنتجات في المتجر بدون هذا التصنيف بعد الحذف.`
        : "سيتم حذف القسم نهائياً ولا يمكن التراجع.";

    const ok = await showConfirm({
      title: `حذف «${c.name}»`,
      message: warning,
      confirmText: "نعم، احذف",
      isDanger: true,
    });
    if (!ok) return;
    const { error } = await supabase.from("categories").delete().eq("id", c.id);
    if (error) {
      toast.error(error.message);
      return;
    }
    toast.success(`تم حذف «${c.name}»`);
    await refresh();
  };

  const changeImage = async (
    c: Category,
    file: File | undefined,
    field: "image" | "cover_image" = "image",
  ) => {
    if (!canManage || !file) return;
    const isBrand = c.kind === "brand";
    const slot = isBrand
      ? field === "cover_image"
        ? "brand_cover"
        : "brand_logo"
      : field === "cover_image"
        ? "category_cover"
        : "category_icon";

    const measured = await measureBrowserImageFile(file);
    if (measured) {
      setDimensionEval(evaluateImageDimensions(slot, measured.width, measured.height, file.size));
    }

    try {
      let path: string;
      let confirmation: DamUploadConfirmation | null = null;
      try {
        const parentCat = c.parent_id ? categories.find((x) => x.id === c.parent_id) : null;
        const catCode = parentCat
          ? suggestCategoryCode(parentCat.name || parentCat.slug)
          : suggestCategoryCode(c.name || c.slug);
        const subCode = parentCat
          ? suggestCategoryCode(c.name || c.slug, new Set([catCode]))
          : null;

        confirmation = await uploadDamMediaFile(file, {
          entityType: isBrand ? "brand" : "category",
          entityId: c.id,
          dimensionSlot: slot,
          categoryCode: isBrand ? null : catCode,
          subcategoryCode: isBrand ? null : subCode,
          brandSlug: isBrand ? normalizeBrandSlug(c.slug || c.name) : null,
          altText: c.name,
        });
        path = confirmation.storagePath;
        setDimensionEval(confirmation.dimensionEvaluation);
        setUploadConfirmation(confirmation);
      } catch {
        const folder = isBrand ? "brands" : "categories";
        path = await uploadImage(file, folder);
      }

      const ok = await update(c, { [field]: path });
      if (ok && isBrand && field === "image") {
        await syncBrandTable(c.slug, { name: c.name, slug: c.slug, image: path });
        await qc.invalidateQueries({ queryKey: ["brands"] });
      }
      if (ok) {
        toast.success(
          confirmation
            ? `تم تحديث الصورة المفهرسة (${confirmation.fileName}) بنجاح`
            : "تم تحديث الصورة بنجاح",
        );
      }
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "تعذر رفع الصورة");
    }
  };

  const aiImage = async (c: Category, field: "image" | "cover_image" = "image") => {
    if (!canManage) return;
    setAiFor(c.id + field);
    try {
      const res = await genImage({
        data: { id: c.id, kind: field === "cover_image" ? "cover" : "icon" },
      });
      await refresh();
      toast.success(res.skipped ? "الصورة موجودة مسبقاً" : "تم توليد الصورة بنجاح");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "تعذر التوليد");
    } finally {
      setAiFor(null);
    }
  };

  const generateMissing = async () => {
    if (!canManage) return;
    const targets = categories.filter((c) => !c.image);
    if (targets.length === 0) {
      toast.info("كل الأقسام لديها صور حالياً");
      return;
    }
    setAiFor("bulk");
    let done = 0;
    let failed = 0;
    for (const c of targets) {
      let okOne = false;
      for (let attempt = 0; attempt < 3 && !okOne; attempt += 1) {
        try {
          await genImage({ data: { id: c.id, kind: "icon" } });
          okOne = true;
        } catch (e) {
          const msg = e instanceof Error ? e.message : "";
          if (attempt === 2) {
            failed += 1;
            toast.error(`${c.name}: ${msg || "تعذر التوليد"}`);
          } else {
            await new Promise((r) => setTimeout(r, 2500 * (attempt + 1)));
          }
        }
      }
      if (okOne) done += 1;
    }
    setAiFor(null);
    await refresh();
    if (done) toast.success(`تم توليد ${done} صورة${failed ? ` (تعذّر ${failed})` : ""}`);
  };

  const openEdit = (c: Category) => {
    if (!canManage) return;
    setEditing(c);
    setForm({
      name: c.name,
      slug: c.slug,
      parent: c.parent_id ?? "",
      order: String(c.sort_order),
      desc: c.description ?? "",
      icon: c.icon ?? "",
      color: c.color ?? "",
      kind: (c.kind ?? "standard") as CategoryKind,
      smartType: c.smart_rule?.type ?? "new",
      smartMin: c.smart_rule?.min != null ? String(c.smart_rule.min) : "",
      smartMax: c.smart_rule?.max != null ? String(c.smart_rule.max) : "",
      active: c.is_active !== false,
      seoTitle: c.seo_title ?? `${c.name} | مفتاح الجمال`,
      seoDesc:
        c.seo_description ?? `تسوق أفضل منتجات ${c.name} الأصلية مع توصيل لكل محافظات اليمن.`,
      seoKeys: c.seo_keywords ?? `${c.name}, مفتاح الجمال, العناية والتجميل, اليمن`,
    });
  };

  const saveEdit = async () => {
    if (!editing || !canManage) return;
    const trimmedName = form.name.trim();
    if (!trimmedName) {
      toast.error("اسم التصنيف مطلوب");
      return;
    }

    let rule: SmartRule | null = null;
    if (form.kind === "smart") {
      const check = validateSmartCategoryRule(form.smartType, form.smartMin, form.smartMax);
      if (!check.ok) {
        toast.error(check.error);
        return;
      }
      rule = {
        type: form.smartType as NonNullable<SmartRule["type"]>,
        min: check.min,
        max: check.max,
      };
    }

    setSavingEdit(true);
    try {
      const otherSlugs = categories.filter((c) => c.id !== editing.id).map((c) => c.slug);
      const uniqueSlug = ensureUniqueSlug(
        trimmedName,
        otherSlugs,
        form.slug.trim() || editing.slug,
        "category",
      );

      const ok = await update(editing, {
        name: trimmedName,
        slug: uniqueSlug,
        parent_id: form.parent || null,
        sort_order: Math.max(0, Number(form.order || 0)),
        description: form.desc.trim() || null,
        icon: form.icon.trim() || null,
        color: form.color.trim() || null,
        kind: form.kind,
        smart_rule: rule,
        is_active: form.active,
        seo_title: form.seoTitle.trim() || null,
        seo_description: form.seoDesc.trim() || null,
        seo_keywords: form.seoKeys.trim() || null,
      });

      if (ok) {
        if (form.kind === "brand") {
          await syncBrandTable(editing.slug, {
            name: trimmedName,
            slug: uniqueSlug,
            image: editing.image,
          });
        }
        toast.success("تم حفظ التعديلات بنجاح");
        setEditing(null);
      }
    } finally {
      setSavingEdit(false);
    }
  };

  const persistSiblingOrder = async (updates: { id: string; sort_order: number }[]) => {
    if (updates.length === 0) return;
    await Promise.all(
      updates.map((u) =>
        supabase.from("categories").update({ sort_order: u.sort_order }).eq("id", u.id),
      ),
    );
    await refresh();
  };

  const onMoveSibling = async (c: Category, direction: -1 | 1) => {
    if (!canManage) return;
    const sameTabSiblings = categories
      .filter((x) => (x.parent_id ?? null) === (c.parent_id ?? null))
      .filter((x) => {
        if (tab === "brands") return x.kind === "brand";
        if (tab === "smart") return x.kind === "smart";
        return x.kind !== "brand" && x.kind !== "smart";
      })
      .sort((a, b) => a.sort_order - b.sort_order);

    const idx = sameTabSiblings.findIndex((x) => x.id === c.id);
    if (idx < 0) return;
    const targetIdx = idx + direction;
    if (targetIdx < 0 || targetIdx >= sameTabSiblings.length) return;

    const updates = reorderCategorySiblings(sameTabSiblings, c.id, targetIdx);
    await persistSiblingOrder(updates);
    toast.success("تم تحديث الترتيب");
  };

  /** Drag & drop: deterministic sibling reordering OR nest inside target when holding Shift. */
  const onDropOnCategory = async (target: Category, inside: boolean) => {
    const source = categories.find((c) => c.id === dragId);
    setDragId(null);
    setDragOverId(null);
    if (!canManage || !source || source.id === target.id) return;

    if (descendantIds(categories, source.id).includes(target.id)) {
      toast.error("لا يمكن نقل القسم داخل أحد فروعه");
      return;
    }

    if (inside) {
      if (target.kind === "smart" || target.kind === "brand") {
        toast.error("لا يمكن إضافة أقسام فرعية داخل ماركة أو قسم ذكي");
        return;
      }
      const kids = childrenOf(categories, target.id);
      await update(source, {
        parent_id: target.id,
        sort_order: kids.length + 1,
      });
      toast.success(`تم نقل «${source.name}» تحت «${target.name}»`);
      return;
    }

    // Move to target's parent and reorder siblings cleanly without duplicate sort_order
    const targetParentId = target.parent_id ?? null;
    if ((source.parent_id ?? null) !== targetParentId) {
      const { error } = await supabase
        .from("categories")
        .update({ parent_id: targetParentId })
        .eq("id", source.id);
      if (error) {
        toast.error(error.message);
        return;
      }
    }

    const siblings = categories
      .filter((x) => (x.parent_id ?? null) === targetParentId || x.id === source.id)
      .filter((x) => {
        if (tab === "brands") return x.kind === "brand";
        if (tab === "smart") return x.kind === "smart";
        return x.kind !== "brand" && x.kind !== "smart";
      })
      .sort((a, b) => a.sort_order - b.sort_order);

    const targetIndex = siblings.findIndex((x) => x.id === target.id);
    const updates = reorderCategorySiblings(siblings, source.id, Math.max(0, targetIndex));
    await persistSiblingOrder(updates);
    toast.success("تم تغيير الترتيب بنجاح");
  };

  const parentOptions = useMemo(() => {
    if (!editing) return categories;
    const blocked = new Set(descendantIds(categories, editing.id));
    return categories.filter((c) => !blocked.has(c.id) && c.kind !== "smart" && c.kind !== "brand");
  }, [categories, editing]);

  const { visibleIds, autoExpandedIds, directMatchIds } = useMemo(
    () => filterCategoryTree(categories, { tab, query: q, visibility }),
    [categories, tab, q, visibility],
  );

  const visibleRoots = useMemo(
    () => rootCategories(categories).filter((c) => visibleIds.has(c.id)),
    [categories, visibleIds],
  );

  const hasExpandableNodes = useMemo(
    () => categories.some((c) => visibleIds.has(c.id) && childrenOf(categories, c.id).length > 0),
    [categories, visibleIds],
  );

  const expandAll = () => setCollapsed({});
  const collapseAll = () => {
    const next: Record<string, boolean> = {};
    for (const c of categories) {
      if (childrenOf(categories, c.id).length > 0) next[c.id] = true;
    }
    setCollapsed(next);
  };

  const stats = useMemo(() => {
    const standardCount = categories.filter((c) => c.kind !== "brand" && c.kind !== "smart").length;
    const brandCount = categories.filter((c) => c.kind === "brand").length;
    const smartCount = categories.filter((c) => c.kind === "smart").length;
    const missingImgCount = categories.filter((c) => !c.image || !c.image.trim()).length;
    return { standardCount, brandCount, smartCount, missingImgCount };
  }, [categories]);

  const hasActiveFilter = Boolean(q.trim() || visibility !== "all");

  const TABS: { key: CategoryTab; label: string; count: number }[] = [
    { key: "categories", label: "الأقسام والفروع", count: stats.standardCount },
    { key: "brands", label: "الماركات التجارية", count: stats.brandCount },
    { key: "smart", label: "الأقسام الذكية", count: stats.smartCount },
  ];

  return (
    <div className="space-y-5">
      {/* الترويسة */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <h1 className="font-display text-xl font-extrabold text-foreground sm:text-2xl">
            إدارة الأقسام والماركات
          </h1>
          <p className="mt-0.5 text-xs text-muted-foreground">
            تنظيم شجرة الأقسام والماركات والأقسام الذكية مع ترتيب سلس وعدادات منتجات مباشرة.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {canManage && stats.missingImgCount > 0 && (
            <button
              type="button"
              onClick={() => void generateMissing()}
              disabled={aiFor === "bulk"}
              className="inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-border bg-card px-3.5 text-xs font-bold text-primary transition hover:border-primary/50 hover:bg-secondary disabled:opacity-50"
            >
              <Wand2 className={`h-4 w-4 ${aiFor === "bulk" ? "animate-pulse" : ""}`} />
              <span>توليد الصور الناقصة ({stats.missingImgCount})</span>
            </button>
          )}

          <Link
            to="/categories"
            target="_blank"
            className="inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-primary/35 bg-primary/10 px-3.5 text-xs font-bold text-primary transition hover:bg-primary hover:text-primary-foreground"
          >
            <ExternalLink className="h-4 w-4" />
            <span>عرض بالمتجر</span>
          </Link>
        </div>
      </div>

      {/* بطاقات ملخص تفاعلية */}
      <div className="grid grid-cols-2 gap-2.5 lg:grid-cols-4">
        <button
          type="button"
          onClick={() => {
            setTab("categories");
            setVisibility("all");
          }}
          className={`rounded-2xl border p-3.5 text-start transition ${
            tab === "categories" && visibility === "all"
              ? "border-primary bg-primary/5 ring-1 ring-primary/30"
              : "border-border bg-card hover:border-primary/40"
          }`}
        >
          <div className="flex items-center gap-2 text-[11px] font-bold text-muted-foreground">
            <FolderTree className="h-3.5 w-3.5 text-primary" />
            <span>الأقسام والفروع</span>
          </div>
          <p className="mt-2 text-2xl font-extrabold tabular-nums text-foreground">
            {stats.standardCount.toLocaleString("ar-EG")}
          </p>
        </button>

        <button
          type="button"
          onClick={() => {
            setTab("brands");
            setVisibility("all");
          }}
          className={`rounded-2xl border p-3.5 text-start transition ${
            tab === "brands" && visibility === "all"
              ? "border-primary bg-primary/5 ring-1 ring-primary/30"
              : "border-border bg-card hover:border-primary/40"
          }`}
        >
          <div className="flex items-center gap-2 text-[11px] font-bold text-muted-foreground">
            <Tag className="h-3.5 w-3.5 text-primary" />
            <span>الماركات التجارية</span>
          </div>
          <p className="mt-2 text-2xl font-extrabold tabular-nums text-foreground">
            {stats.brandCount.toLocaleString("ar-EG")}
          </p>
        </button>

        <button
          type="button"
          onClick={() => {
            setTab("smart");
            setVisibility("all");
          }}
          className={`rounded-2xl border p-3.5 text-start transition ${
            tab === "smart" && visibility === "all"
              ? "border-primary bg-primary/5 ring-1 ring-primary/30"
              : "border-border bg-card hover:border-primary/40"
          }`}
        >
          <div className="flex items-center gap-2 text-[11px] font-bold text-muted-foreground">
            <Sparkles className="h-3.5 w-3.5 text-primary" />
            <span>الأقسام الذكية</span>
          </div>
          <p className="mt-2 text-2xl font-extrabold tabular-nums text-foreground">
            {stats.smartCount.toLocaleString("ar-EG")}
          </p>
        </button>

        <button
          type="button"
          onClick={() =>
            setVisibility((v) => (v === "missing-image" ? "all" : "missing-image"))
          }
          className={`rounded-2xl border p-3.5 text-start transition ${
            visibility === "missing-image"
              ? "border-amber-500/60 bg-amber-500/10 ring-1 ring-amber-500/30"
              : "border-border bg-card hover:border-amber-500/40"
          }`}
        >
          <div className="flex items-center gap-2 text-[11px] font-bold text-muted-foreground">
            <ImagePlus className="h-3.5 w-3.5 text-amber-600 dark:text-amber-400" />
            <span>تحتاج إلى صورة</span>
          </div>
          <p className="mt-2 text-2xl font-extrabold tabular-nums text-amber-700 dark:text-amber-300">
            {stats.missingImgCount.toLocaleString("ar-EG")}
          </p>
        </button>
      </div>

      {/* التبويبات */}
      <div className="flex gap-1.5 rounded-2xl border border-border bg-card p-1.5" role="tablist">
        {TABS.map((t) => (
          <button
            key={t.key}
            type="button"
            role="tab"
            aria-selected={tab === t.key}
            onClick={() => setTab(t.key)}
            className={`flex flex-1 items-center justify-center gap-1.5 rounded-xl px-3 py-2.5 text-xs font-extrabold transition ${
              tab === t.key
                ? "gradient-gold text-primary-foreground shadow-xs"
                : "text-muted-foreground hover:bg-secondary/60 hover:text-foreground"
            }`}
          >
            <span>{t.label}</span>
            <span
              className={`rounded-md px-1.5 py-0.5 text-[10px] tabular-nums ${
                tab === t.key
                  ? "bg-black/15 text-primary-foreground"
                  : "bg-secondary text-muted-foreground"
              }`}
            >
              {t.count}
            </span>
          </button>
        ))}
      </div>

      {/* شريط البحث والإنشاء السريع */}
      <div className="space-y-3 rounded-2xl border border-border bg-card p-3.5">
        <div className="flex flex-wrap items-center gap-2.5">
          {/* بحث ذكي يشمل الفروع */}
          <div className="relative min-w-[200px] flex-1">
            <Search className="pointer-events-none absolute inset-y-0 start-3 my-auto h-4 w-4 text-muted-foreground" />
            <input
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="بحث في الأقسام الرئيسية والفرعية…"
              aria-label="بحث في الأقسام"
              className="w-full rounded-xl border border-border bg-background py-2 pe-8 ps-9 text-xs outline-none transition focus:border-primary focus:ring-2 focus:ring-primary/15"
            />
            {q && (
              <button
                type="button"
                onClick={() => setQ("")}
                aria-label="مسح البحث"
                className="absolute inset-y-0 end-2 my-auto flex h-6 w-6 items-center justify-center rounded-lg text-muted-foreground hover:bg-secondary hover:text-foreground"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>

          {/* إضافة سريعة */}
          {canManage && (
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                if (await create(name, null)) setName("");
              }}
              className="flex min-w-[240px] flex-1 gap-2"
            >
              <input
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder={
                  tab === "brands"
                    ? "اسم ماركة جديدة…"
                    : tab === "smart"
                      ? "اسم قسم ذكي جديد…"
                      : "اسم قسم رئيسي جديد…"
                }
                className={inputCls}
              />
              <button
                type="submit"
                disabled={busy}
                className="inline-flex shrink-0 items-center gap-1.5 rounded-xl gradient-gold px-4 py-2 text-xs font-extrabold text-primary-foreground shadow-xs transition hover:opacity-95 disabled:opacity-50"
              >
                <Plus className="h-4 w-4" />
                <span>
                  {tab === "brands" ? "إضافة ماركة" : tab === "smart" ? "إضافة ذكي" : "إضافة قسم"}
                </span>
              </button>
            </form>
          )}
        </div>

        {/* صف الفلاتر والتحكم بالشجرة */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border/60 pt-2.5">
          <div className="flex flex-wrap items-center gap-1.5">
            {(
              [
                { id: "all", label: "الكل" },
                { id: "active", label: "مفعّل" },
                { id: "hidden", label: "مخفي" },
                { id: "missing-image", label: "بدون صورة" },
              ] as const
            ).map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => setVisibility(f.id)}
                className={`rounded-lg px-2.5 py-1 text-[11px] font-bold transition ${
                  visibility === f.id
                    ? "bg-primary text-primary-foreground"
                    : "bg-secondary/60 text-muted-foreground hover:text-foreground"
                }`}
              >
                {f.label}
              </button>
            ))}

            {hasActiveFilter && (
              <button
                type="button"
                onClick={() => {
                  setQ("");
                  setVisibility("all");
                }}
                className="inline-flex items-center gap-1 rounded-lg border border-border bg-background px-2.5 py-1 text-[11px] font-bold text-muted-foreground hover:text-foreground"
              >
                <RotateCcw className="h-3 w-3" /> إعادة ضبط
              </button>
            )}
          </div>

          {hasExpandableNodes && (
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={expandAll}
                className="inline-flex items-center gap-1 rounded-lg border border-border bg-background px-2.5 py-1 text-[11px] font-bold text-muted-foreground transition hover:text-foreground"
              >
                <ChevronsUpDown className="h-3.5 w-3.5" /> توسيع الكل
              </button>
              <button
                type="button"
                onClick={collapseAll}
                className="inline-flex items-center gap-1 rounded-lg border border-border bg-background px-2.5 py-1 text-[11px] font-bold text-muted-foreground transition hover:text-foreground"
              >
                <ChevronsDownUp className="h-3.5 w-3.5" /> طي الكل
              </button>
            </div>
          )}
        </div>
      </div>

      {/* شجرة الأقسام */}
      {isLoading ? (
        <LoadingRows rows={5} />
      ) : visibleRoots.length === 0 ? (
        <div className="rounded-2xl border border-border bg-card p-6">
          <EmptyState
            icon={hasActiveFilter ? Search : FolderTree}
            title={
              hasActiveFilter
                ? "لا توجد أقسام مطابقة للبحث أو التصفية"
                : "لا توجد أقسام مسجلة في هذا التبويب"
            }
            hint={
              hasActiveFilter
                ? "جرّب تعديل كلمة البحث أو مسح الفلاتر."
                : "أضف أول قسم باستخدام شريط الإضافة السريعة أعلاه."
            }
            action={
              hasActiveFilter ? (
                <button
                  type="button"
                  onClick={() => {
                    setQ("");
                    setVisibility("all");
                  }}
                  className="mt-2 rounded-xl border border-border bg-background px-4 py-2 text-xs font-bold text-foreground hover:bg-secondary"
                >
                  مسح الفلاتر
                </button>
              ) : undefined
            }
          />
        </div>
      ) : (
        <div className="space-y-2.5">
          {visibleRoots.map((c, idx) => (
            <CategoryRow
              key={c.id}
              category={c}
              depth={0}
              siblingIndex={idx}
              siblingCount={visibleRoots.length}
              allCategories={categories}
              visibleIds={visibleIds}
              autoExpandedIds={autoExpandedIds}
              directMatchIds={directMatchIds}
              hasActiveSearch={hasActiveFilter}
              collapsed={collapsed}
              onToggleCollapse={(id, currentlyOpen) =>
                setCollapsed((prev) => ({ ...prev, [id]: currentlyOpen }))
              }
              productCounts={productCounts}
              canManage={canManage}
              dragId={dragId}
              dragOverId={dragOverId}
              onDragStart={(id) => setDragId(id)}
              onDragEnter={(id) => setDragOverId(id)}
              onDragEnd={() => {
                setDragId(null);
                setDragOverId(null);
              }}
              onDropOnCategory={(target, inside) => void onDropOnCategory(target, inside)}
              onMoveSibling={(catItem, dir) => void onMoveSibling(catItem, dir)}
              onToggleActive={(catItem) =>
                void update(catItem, { is_active: !(catItem.is_active !== false) })
              }
              onOpenEdit={openEdit}
              onRemove={(catItem) => void remove(catItem)}
              onChangeImage={(catItem, file) => void changeImage(catItem, file)}
              onAiImage={(catItem) => void aiImage(catItem)}
              aiFor={aiFor}
              subFor={subFor}
              subName={subName}
              setSubFor={setSubFor}
              setSubName={setSubName}
              onCreateSub={async (parentId) => {
                if (await create(subName, parentId)) {
                  setSubName("");
                  setSubFor(null);
                }
              }}
              busy={busy}
            />
          ))}
        </div>
      )}

      {/* نافذة تعديل القسم */}
      {editing && (
        <CategoryEditorModal
          editing={editing}
          form={form}
          setForm={setForm}
          parentOptions={parentOptions}
          saving={savingEdit}
          aiBusy={aiFor === editing.id + "cover_image"}
          dimensionEval={dimensionEval}
          uploadConfirmation={uploadConfirmation}
          onDismissConfirmation={() => setUploadConfirmation(null)}
          onClose={() => {
            setEditing(null);
            setDimensionEval(null);
            setUploadConfirmation(null);
          }}
          onSave={() => void saveEdit()}
          onUploadCover={(file) => void changeImage(editing, file, "cover_image")}
          onGenerateCover={() => void aiImage(editing, "cover_image")}
        />
      )}
    </div>
  );
}
