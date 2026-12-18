import { useCallback, useEffect, useMemo, useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { fetchMediaAudit } from "@/lib/admin/media-audit.functions";
import {
  AlertTriangle,
  ArrowUpDown,
  ChevronLeft,
  ChevronRight,
  Copy,
  Download,
  ExternalLink,
  Image as ImageIcon,
  LayoutGrid,
  List,
  Minus,
  Package,
  Palette,
  Pencil,
  Plus,
  RotateCcw,
  Search,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { useServerFn } from "@tanstack/react-start";
import { supabase } from "@/integrations/supabase/client";
import { EmptyState, LoadingRows } from "@/components/admin/ui/AdminUI";
import { enhanceProductImage } from "@/lib/ai-image.functions";
import { generateProductCopy } from "@/lib/product-copy.functions";
import { SmartImage } from "@/components/SmartImage";
import { uploadImage, useAdminCategories, useAllProducts, useAdminCurrency } from "@/lib/admin";
import { fallbackFor } from "@/lib/images";
import {
  flattenCategories,
  formatMoney,
  useProductLinks,
  type Product,
} from "@/lib/store";
import { useCurrencies } from "@/lib/currency";
import { webpifyStoredImage } from "@/lib/image-optimize";
import { useProductsWithOptions } from "@/lib/options";
import { useProductCosts } from "@/lib/suppliers";
import { useAdmin } from "@/hooks/useAdmin";
import { ProductImportModal } from "@/components/admin/ProductImportModal";
import {
  ProductEditorModal,
  emptyProductDraft,
  type ProductDraft,
  type ProductModalTab,
} from "@/components/admin/ProductEditorModal";
import { ConfirmDialog } from "@/components/admin/ConfirmDialog";
import { Button } from "@/components/ui/button";
import { needsProductImages } from "@/lib/image-pipeline";
import { csvSafe } from "@/lib/csv-safe";
import {
  ensureUniqueSlug,
  filterAndSortAdminProducts,
  validateProductDraft,
  type AdminProductSort,
  type AdminStockFilter,
} from "@/lib/admin/catalog-management-helpers";
import {
  evaluateImageDimensions,
  measureBrowserImageFile,
  type DimensionEvaluation,
} from "@/lib/dam/dimensions";
import { previewNextSkuCode, suggestCategoryCode } from "@/lib/dam/naming";
import { uploadDamMediaFile } from "@/lib/dam/client";
import type { DamUploadConfirmation } from "@/lib/dam/processor.server";

export const Route = createFileRoute("/admin/products")({
  head: () => ({
    meta: [
      { title: "إدارة المنتجات والصور | مفتاح الجمال" },
      { name: "description", content: "إدارة منتجات مفتاح الجمال وصورها ومخزونها." },
      { property: "og:title", content: "إدارة المنتجات والصور | مفتاح الجمال" },
      { property: "og:description", content: "إدارة منتجات مفتاح الجمال وصورها ومخزونها." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: AdminProducts,
});

/** Keeps the many-to-many product↔category links in sync with the draft and surfaces DB errors. */
async function saveLinks(productId: string, mainId: string, extra: string[]) {
  const ids = Array.from(new Set([mainId, ...extra].filter(Boolean)));
  const { error: delError } = await supabase
    .from("product_categories")
    .delete()
    .eq("product_id", productId);
  if (delError) throw new Error(`تعذر تحديث تصنيفات المنتج: ${delError.message}`);
  if (ids.length > 0) {
    const { error: insError } = await supabase
      .from("product_categories")
      .insert(ids.map((category_id) => ({ product_id: productId, category_id })));
    if (insError) throw new Error(`تعذر ربط التصنيفات بالمنتج: ${insError.message}`);
  }
}

async function saveOverrides(productId: string, draft: ProductDraft) {
  const entries = Object.entries(draft.prices);
  for (const [code, v] of entries) {
    const price = v.price.trim() === "" ? null : Number(v.price);
    const discount = v.discount_price.trim() === "" ? null : Number(v.discount_price);
    if (price != null && (!Number.isFinite(price) || price < 0)) {
      throw new Error(`سعر العملة (${code}) غير صالح`);
    }
    if (discount != null && (!Number.isFinite(discount) || discount < 0)) {
      throw new Error(`سعر الخصم للعملة (${code}) غير صالح`);
    }
    if (price == null && discount == null) {
      const { error } = await supabase
        .from("product_prices")
        .delete()
        .eq("product_id", productId)
        .eq("currency_code", code);
      if (error) throw new Error(`تعذر حذف سعر العملة (${code}): ${error.message}`);
      continue;
    }
    const { error } = await supabase
      .from("product_prices")
      .upsert(
        { product_id: productId, currency_code: code, price, discount_price: discount },
        { onConflict: "product_id,currency_code" },
      );
    if (error) throw new Error(`تعذر حفظ سعر العملة (${code}): ${error.message}`);
  }
}

type BrandRow = { id: string; slug: string; name: string };

type MetaSyncReason = "product_saved" | "status_toggled" | "stock_updated" | "bulk_restock";

function triggerMetaSyncNonBlocking(productIds: string[], reason: MetaSyncReason) {
  if (productIds.length === 0) return;
  void import("@/lib/meta/catalog.functions")
    .then(({ triggerMetaEventAutoSync }) =>
      triggerMetaEventAutoSync({
        data: { productIds, reason },
      }),
    )
    .catch(() => {
      /* non-blocking */
    });
}

function AdminProducts() {
  const qc = useQueryClient();
  const { data: products = [], isLoading } = useAllProducts();
  const { data: categories = [] } = useAdminCategories();
  const { data: productLinks = [] } = useProductLinks();
  const { data: currencies = [] } = useCurrencies();
  const { label } = useAdminCurrency();
  const { data: productsWithOptions } = useProductsWithOptions();
  const { costs, saveProductCosts } = useProductCosts();
  const { can, isViewer, isAddOnly } = useAdmin();

  const canAdd = can("add_products") && !isViewer;
  const canEdit = can("edit_products") && !isViewer && !isAddOnly;
  const canDelete = can("delete_products") && !isViewer && !isAddOnly;
  const canManage = canEdit;
  const canBulkAct = canManage || canDelete;

  const { data: brands = [] } = useQuery<BrandRow[]>({
    queryKey: ["brands"],
    staleTime: 60_000,
    queryFn: async () => {
      const { data } = await supabase.from("brands").select("id, slug, name");
      return (data as BrandRow[] | null) ?? [];
    },
  });

  const mediaAudit = useQuery({
    queryKey: ["media-audit-broken"],
    queryFn: () => fetchMediaAudit(),
    staleTime: 5 * 60_000,
    refetchOnWindowFocus: false,
  });

  const brokenIds = useMemo(
    () => new Set(mediaAudit.data?.brokenProductIds ?? []),
    [mediaAudit.data?.brokenProductIds],
  );
  const lacksImages = useCallback(
    (p: { id: string; images: unknown }) => needsProductImages(p.images) || brokenIds.has(p.id),
    [brokenIds],
  );

  const [draft, setDraft] = useState<ProductDraft | null>(null);
  const [modalTab, setModalTab] = useState<ProductModalTab>("basic");
  const [openingEditId, setOpeningEditId] = useState<string | null>(null);
  const [stockBusyId, setStockBusyId] = useState<string | null>(null);
  const [productToDelete, setProductToDelete] = useState<Product | null>(null);

  const [busy, setBusy] = useState(false);
  const [q, setQ] = useState("");
  const [cat, setCat] = useState("");
  const [stockFilter, setStockFilter] = useState<AdminStockFilter>("all");
  const [withoutImages, setWithoutImages] = useState(false);
  const [viewMode, setViewMode] = useState<"table" | "cards">("table");
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [sortBy, setSortBy] = useState<AdminProductSort>("newest");
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(50);
  const [bulkBusy, setBulkBusy] = useState(false);
  const [showBulkDeleteConfirm, setShowBulkDeleteConfirm] = useState(false);
  const [isImportOpen, setIsImportOpen] = useState(false);
  const [enhancing, setEnhancing] = useState<string | null>(null);
  const [aiCopyBusy, setAiCopyBusy] = useState(false);
  const [dimensionEval, setDimensionEval] = useState<DimensionEvaluation | null>(null);
  const [uploadConfirmation, setUploadConfirmation] = useState<DamUploadConfirmation | null>(null);

  const generateCopy = useServerFn(generateProductCopy);
  const enhance = useServerFn(enhanceProductImage);

  const categoryById = useMemo(
    () => new Map(categories.map((c) => [c.id, c])),
    [categories],
  );

  const brandCats = useMemo(
    () =>
      categories
        .filter((c) => c.kind === "brand")
        .sort((a, b) => a.sort_order - b.sort_order),
    [categories],
  );

  const brandIds = useMemo(() => new Set(brandCats.map((c) => c.id)), [brandCats]);

  const mainCats = useMemo(
    () => flattenCategories(categories).filter(({ category }) => !brandIds.has(category.id)),
    [categories, brandIds],
  );

  const hasActiveFilters = Boolean(
    q.trim() || cat || stockFilter !== "all" || withoutImages || sortBy !== "newest",
  );

  const clearFilters = () => {
    setQ("");
    setCat("");
    setStockFilter("all");
    setWithoutImages(false);
    setSortBy("newest");
    setPage(1);
    setSelectedIds(new Set());
  };

  // Clear stale selection whenever filters or page change
  useEffect(() => {
    setSelectedIds(new Set());
  }, [q, cat, stockFilter, withoutImages, sortBy, page, pageSize]);

  const refresh = async () => {
    await Promise.all([
      qc.invalidateQueries({ queryKey: ["admin", "products"] }),
      qc.invalidateQueries({ queryKey: ["products"] }),
      qc.invalidateQueries({ queryKey: ["product-prices"] }),
      qc.invalidateQueries({ queryKey: ["products-with-options"] }),
      qc.invalidateQueries({ queryKey: ["product-categories"] }),
      qc.invalidateQueries({ queryKey: ["product-category-links"] }),
      qc.invalidateQueries({ queryKey: ["brands"] }),
    ]);
  };

  const filteredList = useMemo(() => {
    const base = filterAndSortAdminProducts(products, {
      query: q,
      categoryId: cat,
      categories,
      links: productLinks,
      stockFilter,
      withoutImages: false,
      lacksImages: false,
      sortBy,
    });
    if (!withoutImages) return base;
    return base.filter((p) => lacksImages(p));
  }, [products, q, cat, categories, productLinks, stockFilter, withoutImages, sortBy, lacksImages]);

  const totalPages = Math.max(1, Math.ceil(filteredList.length / pageSize));
  const currentPage = Math.min(page, totalPages);
  const paginatedList = useMemo(() => {
    const start = (currentPage - 1) * pageSize;
    return filteredList.slice(start, start + pageSize);
  }, [filteredList, currentPage, pageSize]);

  /** توليد وصف المنتج بالذكاء الاصطناعي من اسمه وصورته وتعبئته في خانة الوصف. */
  const aiWriteDescription = async () => {
    if (!draft) return;
    if (!draft.name.trim() && draft.images.length === 0) {
      toast.error("اكتب اسم المنتج أو أضف صورته أولاً");
      return;
    }
    setAiCopyBusy(true);
    try {
      let imageDataUrl: string | undefined;
      const firstImage = draft.images[0];
      if (firstImage) {
        try {
          if (firstImage.startsWith("data:image/")) {
            imageDataUrl = firstImage;
          } else {
            const blob = await (await fetch(firstImage)).blob();
            if (blob.size <= 4 * 1024 * 1024 && blob.type.startsWith("image/")) {
              imageDataUrl = await new Promise<string>((resolve, reject) => {
                const reader = new FileReader();
                reader.onload = () => resolve(String(reader.result));
                reader.onerror = () => reject(new Error("read failed"));
                reader.readAsDataURL(blob);
              });
            }
          }
        } catch {
          /* نكمل بدون الصورة */
        }
      }
      const info = [
        `اسم المنتج: ${draft.name || "غير محدد"}`,
        draft.price ? `السعر: ${draft.price}` : "",
        draft.discount_price ? `سعر الخصم: ${draft.discount_price}` : "",
        draft.description ? `الوصف الحالي: ${draft.description}` : "",
      ]
        .filter(Boolean)
        .join("\n");
      const out = await generateCopy({
        data: { info, ...(imageDataUrl ? { imageDataUrl } : {}) },
      });
      const descriptionMatch = out.text.match(/## وصف تسويقي[^\n]*\n([\s\S]*?)(?=\n## |$)/);
      const ingredientsMatch = out.text.match(/## المكونات[^\n]*\n([\s\S]*?)(?=\n## |$)/);
      const usageMatch = out.text.match(/## طريقة الاستخدام[^\n]*\n([\s\S]*?)(?=\n## |$)/);
      const description = (descriptionMatch?.[1] ?? out.text).trim();
      setDraft((prev) =>
        prev
          ? {
              ...prev,
              description,
              ingredients: ingredientsMatch?.[1]?.trim() ?? prev.ingredients,
              usage_instructions: usageMatch?.[1]?.trim() ?? prev.usage_instructions,
            }
          : prev,
      );
      toast.success("تم إنشاء تفاصيل المنتج وتعبئتها");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "تعذّر إنشاء الوصف");
    } finally {
      setAiCopyBusy(false);
    }
  };

  const exportProductsCsv = () => {
    try {
      const targetList = hasActiveFilters ? filteredList : products;
      const headers = [
        "المعرف",
        "رمز SKU",
        "اسم المنتج",
        "الوصف",
        "سعر البيع",
        "سعر الخصم",
        "سعر التكلفة",
        "الكمية في المخزون",
        "القسم",
        "الصور",
        "الحالة",
      ];
      const cell = (val: unknown) => {
        const safe = csvSafe(val).replace(/\r?\n/g, " ");
        return `"${safe.replace(/"/g, '""')}"`;
      };
      const rows = targetList.map((p) => {
        const productWithCost = p as Product & { cost_price?: number | null };
        const costVal =
          productWithCost.cost_price != null
            ? productWithCost.cost_price
            : "";
        const catName = p.category_id ? categoryById.get(p.category_id)?.name ?? "" : "";
        const imagesSafe = (p.images ?? []).join(" | ");

        return [
          cell(p.id),
          cell(p.sku ?? ""),
          cell(p.name),
          cell(p.description ?? ""),
          p.price ?? 0,
          p.discount_price ?? "",
          costVal,
          p.stock ?? 0,
          cell(catName),
          cell(imagesSafe),
          cell(p.status ? "نشط" : "مخفي"),
        ].join(",");
      });

      const csvContent = "\uFEFF" + [headers.map(cell).join(","), ...rows].join("\n");
      const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `miftah-products-${hasActiveFilters ? "filtered-" : ""}${new Date()
        .toISOString()
        .slice(0, 10)}.csv`;
      a.click();
      URL.revokeObjectURL(url);
      toast.success(
        `تم تصدير ${targetList.length} منتج${hasActiveFilters ? " (حسب التصفية الحالية)" : ""} بصيغة CSV آمنة`,
      );
    } catch {
      toast.error("تعذر تصدير ملف المنتجات");
    }
  };

  const onEnhance = async (path: string) => {
    if (!draft) return;
    setEnhancing(path);
    try {
      const res = await enhance({ data: { path } });
      const optimized = await webpifyStoredImage(res.path, "products");
      setDraft((prev) =>
        prev ? { ...prev, images: prev.images.map((i) => (i === path ? optimized : i)) } : prev,
      );
      toast.success("تم تحسين الصورة بالذكاء الاصطناعي");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "تعذر تحسين الصورة");
    } finally {
      setEnhancing(null);
    }
  };

  const openNew = () => {
    if (!canAdd) return;
    setDraft({ ...emptyProductDraft });
    setModalTab("basic");
  };

  const duplicateProduct = (p: Product) => {
    if (!canAdd) return;
    const productWithCost = p as Product & { cost_price?: number | null };
    setDraft({
      ...emptyProductDraft,
      name: `${p.name} (نسخة)`,
      sku: "",
      description: p.description ?? "",
      ingredients: p.ingredients ?? "",
      usage_instructions: p.usage_instructions ?? "",
      price: String(p.price),
      discount_price: p.discount_price != null ? String(p.discount_price) : "",
      cost_price: productWithCost.cost_price != null ? String(productWithCost.cost_price) : "",
      category_id: p.category_id ?? "",
      stock: String(p.stock),
      status: false,
      is_featured: false,
      is_bestseller: false,
      images: (p.images ?? []).slice(0, 5),
    });
    setModalTab("basic");
    toast.info("تم نسخ بيانات المنتج — راجع التفاصيل ثم اضغط حفظ");
  };

  const openEdit = async (p: Product, tab: ProductModalTab = "basic") => {
    if (!canManage || openingEditId) return;
    setOpeningEditId(p.id);
    try {
      const [pricesRes, linksRes] = await Promise.all([
        supabase
          .from("product_prices")
          .select("currency_code, price, discount_price")
          .eq("product_id", p.id),
        supabase.from("product_categories").select("category_id").eq("product_id", p.id),
      ]);

      if (pricesRes.error) throw pricesRes.error;
      if (linksRes.error) throw linksRes.error;

      const prices: ProductDraft["prices"] = {};
      (pricesRes.data ?? []).forEach((r) => {
        prices[r.currency_code] = {
          price: r.price != null ? String(r.price) : "",
          discount_price: r.discount_price != null ? String(r.discount_price) : "",
        };
      });

      const linkedIds = (linksRes.data ?? []).map((r) => r.category_id);
      const linkedBrandId = linkedIds.find((id) => brandIds.has(id));

      let detectedBrandId = linkedBrandId ?? "";
      if (!detectedBrandId && p.brand_id) {
        // Resolve brand_id (from brands table) back to matching category of kind="brand"
        const brandRow = brands.find((b) => b.id === p.brand_id);
        const match = brandCats.find(
          (c) =>
            c.id === p.brand_id ||
            (brandRow &&
              (c.slug === brandRow.slug ||
                c.name.trim().toLowerCase() === brandRow.name.trim().toLowerCase())),
        );
        if (match) detectedBrandId = match.id;
      }

      // Accurately preserve show_brand_only: true when brand is set on product but NOT linked in product_categories
      const showBrandOnly = Boolean(detectedBrandId && !linkedBrandId);
      const productWithCost = p as Product & { cost_price?: number | null };

      setDraft({
        id: p.id,
        slug: p.slug,
        name: p.name,
        sku: p.sku ?? "",
        description: p.description ?? "",
        ingredients: p.ingredients ?? "",
        usage_instructions: p.usage_instructions ?? "",
        price: String(p.price),
        discount_price: p.discount_price != null ? String(p.discount_price) : "",
        cost_price: productWithCost.cost_price != null ? String(productWithCost.cost_price) : "",
        category_id: p.category_id ?? "",
        brand_id: detectedBrandId,
        show_brand_only: showBrandOnly,
        stock: String(p.stock),
        status: p.status,
        is_featured: p.is_featured,
        is_bestseller: p.is_bestseller,
        images: (p.images ?? []).slice(0, 5),
        prices,
        extra: linkedIds.filter((id) => id !== p.category_id && !brandIds.has(id)),
      });
      setModalTab(tab);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "تعذر تحميل بيانات المنتج");
    } finally {
      setOpeningEditId(null);
    }
  };

  const save = async (continueToOptions = false) => {
    if (!draft) return;
    if (draft.id && !canManage) {
      toast.error("لا تملك صلاحية تعديل المنتجات");
      return;
    }
    if (!draft.id && !canAdd) {
      toast.error("لا تملك صلاحية إضافة منتجات");
      return;
    }

    const validation = validateProductDraft({
      name: draft.name,
      price: draft.price,
      discount_price: draft.discount_price,
      cost_price: draft.cost_price,
      stock: draft.stock,
    });
    if (!validation.ok) {
      toast.error(validation.error);
      setModalTab(validation.tab);
      return;
    }

    setBusy(true);
    let createdId: string | null = null;
    try {
      // مزامنة الماركة مع جدول الماركات المستقل
      let brandRowId: string | null = null;
      const brandCat = brandCats.find((c) => c.id === draft.brand_id);
      if (brandCat) {
        const { data: brandRow } = await supabase
          .from("brands")
          .select("id")
          .eq("slug", brandCat.slug)
          .maybeSingle();
        if (brandRow?.id) {
          brandRowId = brandRow.id;
        } else {
          const { data: newBrand, error: brandErr } = await supabase
            .from("brands")
            .insert({ name: brandCat.name, slug: brandCat.slug, image: brandCat.image })
            .select("id")
            .single();
          if (brandErr) throw brandErr;
          brandRowId = newBrand?.id ?? null;
        }
      }

      const otherSlugs = products.filter((p) => p.id !== draft.id).map((p) => p.slug);
      const uniqueSlug = ensureUniqueSlug(
        validation.values.name,
        otherSlugs,
        draft.id ? draft.slug : undefined,
        "product",
      );

      const existingProduct = draft.id ? products.find((p) => p.id === draft.id) : null;
      const lockedSku =
        draft.id && existingProduct?.sku
          ? existingProduct.sku
          : draft.sku.trim().toUpperCase() || previewNextSkuCode(products.map((p) => p.sku));

      const payload = {
        brand_id: brandRowId,
        name: validation.values.name,
        sku: lockedSku,
        slug: uniqueSlug,
        description: draft.description.trim() || null,
        ingredients: draft.ingredients.trim() || null,
        usage_instructions: draft.usage_instructions.trim() || null,
        price: validation.values.price,
        discount_price: validation.values.discount_price,
        category_id: draft.category_id || null,
        stock: validation.values.stock,
        status: draft.status,
        is_featured: draft.is_featured,
        is_bestseller: draft.is_bestseller,
        images: draft.images.slice(0, 5),
        cost_price: validation.values.cost_price,
      };

      const brandCatToLink = !draft.show_brand_only && draft.brand_id ? [draft.brand_id] : [];

      if (draft.id) {
        // الحفاظ الصارم على ثبات SKU بعد الإنشاء (عدم إرساله في جملة التحديث إن كان معيناً مسبقاً)
        const { sku: _immutableSku, ...updatePayload } = payload;
        const safeUpdate = existingProduct?.sku ? updatePayload : payload;
        const { error } = await supabase.from("products").update(safeUpdate).eq("id", draft.id);
        if (error) throw error;
        await saveOverrides(draft.id, draft);
        await saveLinks(draft.id, draft.category_id, [...draft.extra, ...brandCatToLink]);
      } else {
        const { data: created, error } = await supabase
          .from("products")
          .insert(payload)
          .select("id")
          .single();
        if (error) throw error;
        createdId = created?.id ?? null;
        if (created?.id) {
          await saveOverrides(created.id, draft);
          await saveLinks(created.id, draft.category_id, [...draft.extra, ...brandCatToLink]);
        }
      }

      toast.success("تم حفظ بيانات المنتج بنجاح");
      await refresh();

      const savedProductId = createdId || draft.id;
      if (savedProductId) {
        triggerMetaSyncNonBlocking([savedProductId], "product_saved");
      }

      if (!draft.id && createdId) {
        setDraft({ ...draft, id: createdId, slug: uniqueSlug });
        setModalTab("options");
        if (continueToOptions) {
          toast.info("تم حفظ المسودة! يمكنك الآن إضافة وتخصيص الألوان فوراً");
        }
      } else if (!continueToOptions) {
        setDraft(null);
      }
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "تعذر الحفظ");
    } finally {
      setBusy(false);
    }
  };

  const confirmDeleteProduct = async () => {
    if (!productToDelete || !canDelete) return;
    const { error } = await supabase.from("products").delete().eq("id", productToDelete.id);
    if (error) {
      toast.error(error.message);
      return;
    }
    toast.success(`تم حذف المنتج «${productToDelete.name}» بنجاح`);
    setProductToDelete(null);
    await refresh();
  };

  const toggleStatus = async (p: Product) => {
    if (!canManage) {
      toast.error("لا تملك صلاحية تغيير حالة عرض المنتج");
      return;
    }
    const { error } = await supabase.from("products").update({ status: !p.status }).eq("id", p.id);
    if (error) {
      toast.error(error.message);
      return;
    }
    toast.success(p.status ? "تم إخفاء المنتج من المتجر" : "تم عرض المنتج في المتجر");
    await refresh();
    triggerMetaSyncNonBlocking([p.id], "status_toggled");
  };

  const quickAdjustStock = async (p: Product, delta: number) => {
    if (!canManage || stockBusyId) return;
    const nextStock = Math.max(0, Number(p.stock) + delta);
    if (nextStock === Number(p.stock)) return;
    setStockBusyId(p.id);
    try {
      const { error } = await supabase
        .from("products")
        .update({ stock: nextStock })
        .eq("id", p.id);
      if (error) throw error;
      await refresh();
      if (nextStock === 0 || Number(p.stock) === 0) {
        triggerMetaSyncNonBlocking([p.id], "stock_updated");
      }
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "تعذر تحديث المخزون");
    } finally {
      setStockBusyId(null);
    }
  };

  const resolveDraftCategoryCodes = (categoryId: string) => {
    const selectedCat = categoryById.get(categoryId);
    if (!selectedCat) return { categoryCode: "gn", subcategoryCode: null as string | null };
    const selectedWithCode = selectedCat as typeof selectedCat & { code?: string | null };
    if (selectedCat.parent_id) {
      const parentCat = categoryById.get(selectedCat.parent_id) as
        | (typeof selectedCat & { code?: string | null })
        | undefined;
      const catCode = parentCat?.code || suggestCategoryCode(parentCat?.name || parentCat?.slug || "gn");
      const subCode =
        selectedWithCode.code || suggestCategoryCode(selectedCat.name || selectedCat.slug, new Set([catCode]));
      return { categoryCode: catCode, subcategoryCode: subCode };
    }
    return {
      categoryCode: selectedWithCode.code || suggestCategoryCode(selectedCat.name || selectedCat.slug),
      subcategoryCode: null as string | null,
    };
  };

  const onUpload = async (files: FileList | null) => {
    if (!files?.length || !draft) return;
    const remaining = Math.max(0, 5 - draft.images.length);
    if (remaining === 0) {
      toast.error("الحد الأقصى خمس صور لكل منتج");
      return;
    }
    const selected = Array.from(files).slice(0, remaining);
    if (files.length > remaining) {
      toast.info(`تم اختيار أول ${remaining} صور فقط — الحد الأقصى خمس صور`);
    }

    const firstMeasured = selected[0] ? await measureBrowserImageFile(selected[0]) : null;
    if (firstMeasured && selected[0]) {
      setDimensionEval(
        evaluateImageDimensions("product", firstMeasured.width, firstMeasured.height, selected[0].size),
      );
    }

    setBusy(true);
    try {
      const { categoryCode, subcategoryCode } = resolveDraftCategoryCodes(draft.category_id);
      const effectiveSku =
        draft.sku.trim().toUpperCase() || previewNextSkuCode(products.map((p) => p.sku));
      const entityId = draft.id || crypto.randomUUID();
      const baseIndex = draft.images.length;
      const paths: string[] = [];
      let latestConfirmation: DamUploadConfirmation | null = null;

      for (let i = 0; i < selected.length; i++) {
        const file = selected[i]!;
        try {
          const conf = await uploadDamMediaFile(file, {
            entityType: "product",
            entityId,
            dimensionSlot: "product",
            skuCode: effectiveSku,
            categoryCode,
            subcategoryCode,
            sequenceIndex: baseIndex + i + 1,
            isMain: baseIndex + i === 0,
            altText: draft.name || effectiveSku,
          });
          paths.push(conf.storagePath);
          latestConfirmation = conf;
          setDimensionEval(conf.dimensionEvaluation);
        } catch {
          paths.push(await uploadImage(file));
        }
      }

      if (latestConfirmation) setUploadConfirmation(latestConfirmation);
      setDraft((prev) => (prev ? { ...prev, images: [...prev.images, ...paths].slice(0, 5) } : prev));
      toast.success(
        latestConfirmation
          ? `تم رفع وفهرسة ${paths.length} صورة بنجاح (${latestConfirmation.fileName})`
          : "تم رفع الصور بنجاح",
      );
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "تعذر رفع الصورة");
    } finally {
      setBusy(false);
    }
  };

  const toggleSelectAll = () => {
    if (!canBulkAct) return;
    if (selectedIds.size === paginatedList.length && paginatedList.length > 0) {
      setSelectedIds(new Set());
    } else {
      setSelectedIds(new Set(paginatedList.map((p) => p.id)));
    }
  };

  const toggleSelectOne = (id: string) => {
    if (!canBulkAct) return;
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const bulkSetStatus = async (status: boolean) => {
    if (!canManage || selectedIds.size === 0) return;
    setBulkBusy(true);
    try {
      const ids = Array.from(selectedIds);
      const { error } = await supabase.from("products").update({ status }).in("id", ids);
      if (error) throw error;
      toast.success(status ? "تم عرض المنتجات المحددة في المتجر" : "تم إخفاء المنتجات المحددة");
      setSelectedIds(new Set());
      await refresh();
      triggerMetaSyncNonBlocking(ids, "status_toggled");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "فشل الإجراء الجماعي");
    } finally {
      setBulkBusy(false);
    }
  };

  const executeBulkDelete = async () => {
    if (!canDelete || selectedIds.size === 0) return;
    setBulkBusy(true);
    try {
      const ids = Array.from(selectedIds);
      const { error } = await supabase.from("products").delete().in("id", ids);
      if (error) throw error;
      toast.success(`تم حذف ${ids.length} منتج بنجاح`);
      setSelectedIds(new Set());
      setShowBulkDeleteConfirm(false);
      await refresh();
    } catch {
      toast.error("تعذر حذف المنتجات المحددة. حاول مرة أخرى.");
    } finally {
      setBulkBusy(false);
    }
  };

  const stats = useMemo(
    () => [
      {
        id: "all" as AdminStockFilter,
        label: "إجمالي المنتجات",
        value: products.length,
        accent: "text-foreground",
        dot: "bg-primary",
      },
      {
        id: "in" as AdminStockFilter,
        label: "متوفر ونشط",
        value: products.filter((p) => p.status && p.stock > 3).length,
        accent: "text-emerald-700 dark:text-emerald-300",
        dot: "bg-emerald-500",
      },
      {
        id: "low" as AdminStockFilter,
        label: "مخزون منخفض (1–3)",
        value: products.filter((p) => p.stock > 0 && p.stock <= 3).length,
        accent: "text-amber-700 dark:text-amber-300",
        dot: "bg-amber-500",
      },
      {
        id: "out" as AdminStockFilter,
        label: "نفد المخزون",
        value: products.filter((p) => p.stock === 0).length,
        accent: "text-rose-700 dark:text-rose-300",
        dot: "bg-rose-500",
      },
    ],
    [products],
  );

  const missingImagesCount = useMemo(
    () => products.filter((p) => lacksImages(p)).length,
    [products, lacksImages],
  );

  const stockBadgeTone = (stock: number) =>
    stock === 0
      ? "bg-rose-500/12 text-rose-700 dark:text-rose-300"
      : stock <= 3
        ? "bg-amber-500/12 text-amber-700 dark:text-amber-300"
        : "bg-emerald-500/12 text-emerald-700 dark:text-emerald-300";

  return (
    <div className="space-y-5">
      {/* الترويسة */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <h1 className="font-display text-xl font-extrabold text-foreground sm:text-2xl">
            إدارة المنتجات والمخزون
          </h1>
          <p className="mt-0.5 text-xs text-muted-foreground">
            تحكم سريع في الأسعار والمخزون وحالة الظهور ودرجات الألوان والصور.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={exportProductsCsv}
            className="inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-border bg-card px-3.5 text-xs font-bold text-foreground transition hover:border-primary/50 hover:bg-secondary"
            title={hasActiveFilters ? "تصدير المنتجات المطابقة للتصفية الحالية" : "تصدير جميع المنتجات"}
          >
            <Download className="h-4 w-4 text-primary" />
            <span>{hasActiveFilters ? "تصدير المصفّى" : "تصدير CSV"}</span>
          </button>

          {canAdd && (
            <button
              type="button"
              onClick={() => setIsImportOpen(true)}
              className="inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-border bg-card px-3.5 text-xs font-bold text-foreground transition hover:border-primary/50 hover:bg-secondary"
            >
              <Upload className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
              <span>استيراد</span>
            </button>
          )}

          {canAdd && (
            <button
              type="button"
              onClick={openNew}
              className="inline-flex min-h-10 items-center gap-2 rounded-xl gradient-gold px-4 text-xs font-extrabold text-primary-foreground shadow-xs transition hover:opacity-95 active:scale-[0.99]"
            >
              <Plus className="h-4 w-4" />
              <span>إضافة منتج</span>
            </button>
          )}
        </div>
      </div>

      {/* بطاقات KPI التفاعلية */}
      <div className="grid grid-cols-2 gap-2.5 lg:grid-cols-4">
        {stats.map((s) => {
          const active = stockFilter === s.id && !withoutImages;
          return (
            <button
              key={s.id}
              type="button"
              onClick={() => {
                setStockFilter(active && s.id !== "all" ? "all" : s.id);
                setWithoutImages(false);
                setPage(1);
              }}
              className={`rounded-2xl border p-3.5 text-start transition ${
                active
                  ? "border-primary bg-primary/5 ring-1 ring-primary/30"
                  : "border-border bg-card hover:border-primary/40"
              }`}
            >
              <div className="flex items-center gap-2">
                <span className={`h-2 w-2 rounded-full ${s.dot}`} />
                <span className="truncate text-[11px] font-bold text-muted-foreground">
                  {s.label}
                </span>
              </div>
              <p className={`mt-2 text-2xl font-extrabold tabular-nums ${s.accent}`}>
                {s.value.toLocaleString("ar-EG")}
              </p>
            </button>
          );
        })}
      </div>

      {/* شريط الإجراءات الجماعية */}
      {canBulkAct && selectedIds.size > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-primary/35 bg-primary/5 px-4 py-3">
          <div className="flex items-center gap-2.5">
            <span className="flex h-7 min-w-7 items-center justify-center rounded-lg bg-primary px-2 text-xs font-black text-primary-foreground tabular-nums">
              {selectedIds.size}
            </span>
            <span className="text-xs font-bold text-foreground">
              منتج محدد في هذه الصفحة
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {canManage && (
              <>
                <button
                  type="button"
                  disabled={bulkBusy}
                  onClick={() => bulkSetStatus(true)}
                  className="rounded-xl bg-emerald-600 px-3 py-1.5 text-xs font-bold text-white transition hover:bg-emerald-700 disabled:opacity-50"
                >
                  عرض في المتجر
                </button>
                <button
                  type="button"
                  disabled={bulkBusy}
                  onClick={() => bulkSetStatus(false)}
                  className="rounded-xl border border-border bg-card px-3 py-1.5 text-xs font-bold text-foreground transition hover:bg-secondary disabled:opacity-50"
                >
                  إخفاء من المتجر
                </button>
              </>
            )}
            {canDelete && (
              <button
                type="button"
                disabled={bulkBusy}
                onClick={() => setShowBulkDeleteConfirm(true)}
                className="inline-flex items-center gap-1.5 rounded-xl bg-destructive/12 px-3 py-1.5 text-xs font-bold text-destructive transition hover:bg-destructive/20 disabled:opacity-50"
              >
                <Trash2 className="h-3.5 w-3.5" /> حذف المحدد
              </button>
            )}
            <button
              type="button"
              onClick={() => setSelectedIds(new Set())}
              className="rounded-xl border border-border bg-card px-2.5 py-1.5 text-xs font-bold text-muted-foreground transition hover:text-foreground"
            >
              إلغاء التحديد
            </button>
          </div>
        </div>
      )}

      {/* شريط البحث والفلترة والترتيب */}
      <div className="flex flex-col gap-2.5 rounded-2xl border border-border bg-card p-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="grid flex-1 grid-cols-2 gap-2 sm:flex sm:flex-wrap sm:items-center">
          <div className="relative col-span-2 min-w-[220px] flex-1">
            <Search className="pointer-events-none absolute inset-y-0 start-3 my-auto h-4 w-4 text-muted-foreground" />
            <input
              value={q}
              onChange={(e) => {
                setQ(e.target.value);
                setPage(1);
              }}
              placeholder="بحث بالاسم أو SKU أو التصنيف…"
              aria-label="بحث في المنتجات"
              className="w-full rounded-xl border border-border bg-background py-2 pe-8 ps-9 text-xs outline-none transition focus:border-primary focus:ring-2 focus:ring-primary/15"
            />
            {q && (
              <button
                type="button"
                onClick={() => {
                  setQ("");
                  setPage(1);
                }}
                aria-label="مسح البحث"
                className="absolute inset-y-0 end-2 my-auto flex h-6 w-6 items-center justify-center rounded-lg text-muted-foreground hover:bg-secondary hover:text-foreground"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>

          <select
            value={cat}
            aria-label="تصفية حسب التصنيف"
            onChange={(e) => {
              setCat(e.target.value);
              setPage(1);
            }}
            className="w-full truncate rounded-xl border border-border bg-background px-3 py-2 text-xs font-bold outline-none focus:border-primary sm:w-auto sm:max-w-[180px]"
          >
            <option value="">كل التصنيفات</option>
            <option value="uncategorized">بدون تصنيف</option>
            {mainCats.map(({ category: c, depth }) => (
              <option key={c.id} value={c.id}>
                {`${"— ".repeat(depth)}${c.name}`}
              </option>
            ))}
            {brandCats.length > 0 && (
              <optgroup label="الماركات التجارية">
                {brandCats.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </optgroup>
            )}
          </select>

          <select
            value={stockFilter}
            aria-label="تصفية حسب حالة المخزون"
            onChange={(e) => {
              setStockFilter(e.target.value as AdminStockFilter);
              setPage(1);
            }}
            className="w-full rounded-xl border border-border bg-background px-3 py-2 text-xs font-bold outline-none focus:border-primary sm:w-auto"
          >
            <option value="all">كل الحالات</option>
            <option value="in">متوفر (&gt; 3)</option>
            <option value="low">مخزون منخفض (1 - 3)</option>
            <option value="out">نفد المخزون (0)</option>
            <option value="discount">عليه خصم</option>
            <option value="hidden">
              مخفي ({products.filter((p) => !p.status).length})
            </option>
          </select>

          <Button
            type="button"
            size="sm"
            variant={withoutImages ? "default" : "outline"}
            aria-pressed={withoutImages}
            className="w-full justify-center sm:w-auto"
            onClick={() => {
              setWithoutImages((v) => !v);
              setPage(1);
            }}
          >
            <ImageIcon className="h-3.5 w-3.5" /> بدون صور ({missingImagesCount})
          </Button>

          <div className="flex items-center gap-1">
            <ArrowUpDown className="hidden h-3.5 w-3.5 shrink-0 text-muted-foreground sm:block" />
            <select
              value={sortBy}
              aria-label="ترتيب المنتجات"
              onChange={(e) => setSortBy(e.target.value as AdminProductSort)}
              className="w-full rounded-xl border border-border bg-background px-3 py-2 text-xs font-bold outline-none focus:border-primary sm:w-auto"
            >
              <option value="newest">الأحدث أولاً</option>
              <option value="oldest">الأقدم أولاً</option>
              <option value="price-desc">السعر: الأعلى للأقل</option>
              <option value="price-asc">السعر: الأقل للأعلى</option>
              <option value="stock-desc">المخزون: الأعلى للأقل</option>
              <option value="stock-asc">المخزون: الأقل للأعلى</option>
              <option value="name">الاسم: أ - ي</option>
            </select>
          </div>

          {hasActiveFilters && (
            <button
              type="button"
              onClick={clearFilters}
              className="col-span-2 inline-flex items-center justify-center gap-1 rounded-xl border border-border bg-secondary/40 px-2.5 py-2 text-xs font-bold text-muted-foreground transition hover:text-foreground sm:col-span-1"
            >
              <RotateCcw className="h-3.5 w-3.5" /> إعادة ضبط
            </button>
          )}
        </div>

        {/* تبديل نمط العرض */}
        <div className="flex items-center gap-1 self-end rounded-xl border border-border bg-secondary/30 p-1 sm:self-auto">
          <button
            type="button"
            onClick={() => setViewMode("table")}
            aria-pressed={viewMode === "table"}
            className={`flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-bold transition ${
              viewMode === "table"
                ? "bg-card text-foreground shadow-xs"
                : "text-muted-foreground hover:text-foreground"
            }`}
          >
            <List className="h-3.5 w-3.5" /> جدول
          </button>
          <button
            type="button"
            onClick={() => setViewMode("cards")}
            aria-pressed={viewMode === "cards"}
            className={`flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-bold transition ${
              viewMode === "cards"
                ? "bg-card text-foreground shadow-xs"
                : "text-muted-foreground hover:text-foreground"
            }`}
          >
            <LayoutGrid className="h-3.5 w-3.5" /> بطاقات
          </button>
        </div>
      </div>

      {/* المحتوى: حالة التحميل / الجدول / البطاقات / فارغ */}
      {isLoading ? (
        <LoadingRows rows={6} />
      ) : paginatedList.length === 0 ? (
        <div className="rounded-2xl border border-border bg-card p-6">
          <EmptyState
            icon={hasActiveFilters ? Search : Package}
            title={hasActiveFilters ? "لا توجد منتجات مطابقة للتصفية" : "لا توجد منتجات مضافة بعد"}
            hint={
              hasActiveFilters
                ? "جرّب تعديل كلمات البحث أو إعادة ضبط الفلاتر."
                : "ابدأ بإضافة أول منتج إلى كتالوج المتجر."
            }
            action={
              hasActiveFilters ? (
                <button
                  type="button"
                  onClick={clearFilters}
                  className="mt-2 rounded-xl border border-border bg-background px-4 py-2 text-xs font-bold text-foreground hover:bg-secondary"
                >
                  مسح كل الفلاتر
                </button>
              ) : canAdd ? (
                <button
                  type="button"
                  onClick={openNew}
                  className="mt-2 inline-flex items-center gap-1.5 rounded-xl gradient-gold px-4 py-2 text-xs font-bold text-primary-foreground"
                >
                  <Plus className="h-4 w-4" /> إضافة منتج جديد
                </button>
              ) : undefined
            }
          />
        </div>
      ) : viewMode === "table" ? (
        <div className="overflow-hidden rounded-2xl border border-border bg-card">
          <div className="overflow-x-auto">
            <table className="w-full text-start text-xs">
              <thead className="border-b border-border bg-secondary/35 text-muted-foreground">
                <tr>
                  {canBulkAct && (
                    <th className="w-10 px-3 py-3 text-center">
                      <input
                        type="checkbox"
                        aria-label="تحديد كل المنتجات في هذه الصفحة"
                        checked={
                          paginatedList.length > 0 && selectedIds.size === paginatedList.length
                        }
                        onChange={toggleSelectAll}
                        className="h-4 w-4 cursor-pointer rounded accent-primary"
                      />
                    </th>
                  )}
                  <th className="px-3 py-3 text-start font-bold">المنتج</th>
                  <th className="px-3 py-3 text-start font-bold">التصنيف</th>
                  <th className="px-3 py-3 text-start font-bold">السعر</th>
                  <th className="px-3 py-3 text-start font-bold">المخزون</th>
                  <th className="px-3 py-3 text-start font-bold">الحالة</th>
                  <th className="px-3 py-3 text-start font-bold">تاريخ الإضافة</th>
                  <th className="px-3 py-3 text-end font-bold">الإجراءات</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/60">
                {paginatedList.map((p) => {
                  const category = p.category_id ? categoryById.get(p.category_id) : undefined;
                  const hasOptions = productsWithOptions?.has(p.id);
                  const isSelected = selectedIds.has(p.id);
                  const hasValidDiscount =
                    p.discount_price != null &&
                    Number(p.discount_price) > 0 &&
                    Number(p.discount_price) < Number(p.price);

                  const formattedDate = p.created_at
                    ? new Date(p.created_at).toLocaleDateString("ar-EG", {
                        day: "numeric",
                        month: "short",
                        year: "numeric",
                      })
                    : "—";

                  return (
                    <tr
                      key={p.id}
                      className={`transition hover:bg-secondary/20 ${
                        isSelected ? "bg-primary/5" : ""
                      }`}
                    >
                      {canBulkAct && (
                        <td className="px-3 py-3 text-center">
                          <input
                            type="checkbox"
                            aria-label={`تحديد ${p.name}`}
                            checked={isSelected}
                            onChange={() => toggleSelectOne(p.id)}
                            className="h-4 w-4 cursor-pointer rounded accent-primary"
                          />
                        </td>
                      )}

                      <td className="px-3 py-3">
                        <div className="flex items-center gap-3">
                          <div className="relative h-11 w-11 shrink-0">
                            <SmartImage
                              paths={p.images}
                              thumbnail
                              fallback={fallbackFor(category?.slug)}
                              alt={p.name}
                              className="h-11 w-11 rounded-xl border border-border/60 object-cover"
                            />
                            {hasOptions && (
                              <span
                                className="absolute -bottom-1 -start-1 flex h-4 w-4 items-center justify-center rounded-full bg-primary text-[9px] text-primary-foreground shadow-xs"
                                title="له خيارات ألوان ومقاسات"
                              >
                                <Palette className="h-2.5 w-2.5" />
                              </span>
                            )}
                          </div>
                          <div className="min-w-0 max-w-[230px]">
                            <p className="truncate font-bold text-foreground">{p.name}</p>
                            <p className="mt-0.5 flex items-center gap-1.5 text-[11px] text-muted-foreground">
                              <span dir="ltr" className="tabular-nums">
                                {p.sku ? `SKU: ${p.sku}` : "بدون SKU"}
                              </span>
                              {hasOptions && (
                                <>
                                  <span>·</span>
                                  <span className="font-semibold text-primary">متعدد الخيارات</span>
                                </>
                              )}
                            </p>
                          </div>
                        </div>
                      </td>

                      <td className="px-3 py-3 text-foreground/85">
                        <span className="font-semibold">{category?.name ?? "بدون تصنيف"}</span>
                      </td>

                      <td className="px-3 py-3 tabular-nums">
                        <div className="font-extrabold text-primary">
                          {formatMoney(
                            Number(hasValidDiscount ? p.discount_price : p.price),
                            label,
                          )}
                        </div>
                        {hasValidDiscount && (
                          <div className="text-[10px] text-muted-foreground line-through">
                            {formatMoney(Number(p.price), label)}
                          </div>
                        )}
                      </td>

                      <td className="px-3 py-3">
                        <div className="inline-flex items-center gap-1">
                          {canManage && (
                            <button
                              type="button"
                              disabled={stockBusyId === p.id || p.stock <= 0}
                              onClick={() => void quickAdjustStock(p, -1)}
                              aria-label={`إنقاص مخزون ${p.name}`}
                              className="flex h-6 w-6 items-center justify-center rounded-lg border border-border bg-background text-muted-foreground transition hover:border-primary/50 hover:text-foreground disabled:opacity-40"
                            >
                              <Minus className="h-3 w-3" />
                            </button>
                          )}
                          <span
                            className={`min-w-10 rounded-lg px-2 py-0.5 text-center text-[11px] font-bold tabular-nums ${stockBadgeTone(
                              p.stock,
                            )}`}
                          >
                            {p.stock === 0 ? "نفد" : p.stock}
                          </span>
                          {canManage && (
                            <button
                              type="button"
                              disabled={stockBusyId === p.id}
                              onClick={() => void quickAdjustStock(p, 1)}
                              aria-label={`زيادة مخزون ${p.name}`}
                              className="flex h-6 w-6 items-center justify-center rounded-lg border border-border bg-background text-muted-foreground transition hover:border-primary/50 hover:text-foreground disabled:opacity-40"
                            >
                              <Plus className="h-3 w-3" />
                            </button>
                          )}
                        </div>
                      </td>

                      <td className="px-3 py-3">
                        {canManage ? (
                          <button
                            type="button"
                            onClick={() => void toggleStatus(p)}
                            aria-label={`${p.status ? "إخفاء" : "إظهار"} ${p.name}`}
                            className={`inline-flex items-center rounded-lg px-2.5 py-1 text-[11px] font-bold transition ${
                              p.status
                                ? "bg-emerald-500/12 text-emerald-700 hover:bg-emerald-500/20 dark:text-emerald-300"
                                : "bg-secondary text-muted-foreground hover:bg-secondary/80"
                            }`}
                          >
                            {p.status ? "معروض" : "مخفي"}
                          </button>
                        ) : (
                          <span
                            className={`inline-flex items-center rounded-lg px-2.5 py-1 text-[11px] font-bold ${
                              p.status
                                ? "bg-emerald-500/12 text-emerald-700 dark:text-emerald-300"
                                : "bg-secondary text-muted-foreground"
                            }`}
                          >
                            {p.status ? "معروض" : "مخفي"}
                          </span>
                        )}
                      </td>

                      <td className="px-3 py-3 text-[11px] text-muted-foreground tabular-nums">
                        {formattedDate}
                      </td>

                      <td className="px-3 py-3 text-end">
                        <div className="flex items-center justify-end gap-1">
                          <Link
                            to="/product/$slug"
                            params={{ slug: p.slug }}
                            target="_blank"
                            title="عرض المنتج في المتجر"
                            aria-label={`معاينة ${p.name} في المتجر`}
                            className="rounded-lg p-1.5 text-muted-foreground transition hover:bg-secondary hover:text-primary"
                          >
                            <ExternalLink className="h-4 w-4" />
                          </Link>

                          {canAdd && (
                            <button
                              type="button"
                              onClick={() => duplicateProduct(p)}
                              title="نسخ المنتج"
                              aria-label={`نسخ ${p.name}`}
                              className="rounded-lg p-1.5 text-muted-foreground transition hover:bg-secondary hover:text-foreground"
                            >
                              <Copy className="h-4 w-4" />
                            </button>
                          )}

                          {canManage && (
                            <>
                              {withoutImages && (
                                <button
                                  type="button"
                                  onClick={() => void openEdit(p, "images")}
                                  title="رفع صور المنتج"
                                  aria-label={`رفع صور ${p.name}`}
                                  className="rounded-lg border border-primary/30 bg-primary/10 p-1.5 text-primary transition hover:bg-primary/20"
                                >
                                  <Upload className="h-4 w-4" />
                                </button>
                              )}
                              <button
                                type="button"
                                disabled={openingEditId === p.id}
                                onClick={() => void openEdit(p, "options")}
                                title="إدارة الألوان والمقاسات"
                                aria-label={`ألوان ومقاسات ${p.name}`}
                                className="rounded-lg p-1.5 text-primary transition hover:bg-primary/10 disabled:opacity-50"
                              >
                                <Palette className="h-4 w-4" />
                              </button>
                              <button
                                type="button"
                                disabled={openingEditId === p.id}
                                onClick={() => void openEdit(p, "basic")}
                                title="تعديل المنتج"
                                aria-label={`تعديل ${p.name}`}
                                className="rounded-lg p-1.5 text-muted-foreground transition hover:bg-secondary hover:text-foreground disabled:opacity-50"
                              >
                                <Pencil className="h-4 w-4" />
                              </button>
                            </>
                          )}

                          {canDelete && (
                            <button
                              type="button"
                              onClick={() => setProductToDelete(p)}
                              title="حذف المنتج"
                              aria-label={`حذف ${p.name}`}
                              className="rounded-lg p-1.5 text-destructive transition hover:bg-destructive/10"
                            >
                              <Trash2 className="h-4 w-4" />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        /* عرض البطاقات */
        <div className="grid gap-3 md:grid-cols-2 2xl:grid-cols-3">
          {paginatedList.map((p) => {
            const category = p.category_id ? categoryById.get(p.category_id) : undefined;
            const hasOptions = productsWithOptions?.has(p.id);
            const isSelected = selectedIds.has(p.id);
            const hasValidDiscount =
              p.discount_price != null &&
              Number(p.discount_price) > 0 &&
              Number(p.discount_price) < Number(p.price);

            return (
              <div
                key={p.id}
                className={`flex flex-col justify-between rounded-2xl border bg-card p-3.5 transition hover:border-primary/40 ${
                  isSelected ? "border-primary ring-1 ring-primary/40" : "border-border"
                }`}
              >
                <div className="flex items-start gap-3">
                  {canBulkAct && (
                    <div className="pt-1">
                      <input
                        type="checkbox"
                        aria-label={`تحديد ${p.name}`}
                        checked={isSelected}
                        onChange={() => toggleSelectOne(p.id)}
                        className="h-4 w-4 cursor-pointer rounded accent-primary"
                      />
                    </div>
                  )}

                  <div className="relative shrink-0">
                    <SmartImage
                      paths={p.images}
                      thumbnail
                      fallback={fallbackFor(category?.slug)}
                      alt={p.name}
                      className="h-20 w-20 rounded-xl border border-border/60 object-cover"
                    />
                    {hasOptions && (
                      <span
                        className="absolute -bottom-1 -start-1 flex h-5 w-5 items-center justify-center rounded-full bg-primary text-primary-foreground shadow-xs"
                        title="له خيارات ألوان ومقاسات"
                      >
                        <Palette className="h-3 w-3" />
                      </span>
                    )}
                  </div>

                  <div className="min-w-0 flex-1">
                    <div className="flex items-start justify-between gap-2">
                      <p className="line-clamp-1 text-sm font-extrabold text-foreground">
                        {p.name}
                      </p>
                      <Link
                        to="/product/$slug"
                        params={{ slug: p.slug }}
                        target="_blank"
                        aria-label={`معاينة ${p.name}`}
                        className="shrink-0 text-muted-foreground hover:text-primary"
                      >
                        <ExternalLink className="h-3.5 w-3.5" />
                      </Link>
                    </div>

                    <p className="mt-0.5 truncate text-[11px] text-muted-foreground">
                      <span>{category?.name ?? "بدون تصنيف"}</span>
                      <span> · </span>
                      <span dir="ltr" className="tabular-nums">
                        {p.sku ? `SKU: ${p.sku}` : "بدون SKU"}
                      </span>
                      {p.is_featured && (
                        <>
                          <span> · </span>
                          <span className="font-bold text-primary">مميز</span>
                        </>
                      )}
                    </p>

                    <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
                      <p className="text-sm font-extrabold text-primary tabular-nums">
                        {formatMoney(
                          Number(hasValidDiscount ? p.discount_price : p.price),
                          label,
                        )}
                        {hasValidDiscount && (
                          <span className="ms-1.5 text-[11px] font-semibold text-muted-foreground line-through">
                            {formatMoney(Number(p.price), label)}
                          </span>
                        )}
                      </p>

                      <div className="inline-flex items-center gap-1">
                        {canManage && (
                          <button
                            type="button"
                            disabled={stockBusyId === p.id || p.stock <= 0}
                            onClick={() => void quickAdjustStock(p, -1)}
                            aria-label={`إنقاص مخزون ${p.name}`}
                            className="flex h-6 w-6 items-center justify-center rounded-lg border border-border bg-background text-muted-foreground hover:text-foreground disabled:opacity-40"
                          >
                            <Minus className="h-3 w-3" />
                          </button>
                        )}
                        <span
                          className={`rounded-lg px-2 py-0.5 text-[10px] font-bold tabular-nums ${stockBadgeTone(
                            p.stock,
                          )}`}
                        >
                          {p.stock === 0 ? "نفد" : `مخزون: ${p.stock}`}
                        </span>
                        {canManage && (
                          <button
                            type="button"
                            disabled={stockBusyId === p.id}
                            onClick={() => void quickAdjustStock(p, 1)}
                            aria-label={`زيادة مخزون ${p.name}`}
                            className="flex h-6 w-6 items-center justify-center rounded-lg border border-border bg-background text-muted-foreground hover:text-foreground disabled:opacity-40"
                          >
                            <Plus className="h-3 w-3" />
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                </div>

                {/* شريط الإجراءات */}
                <div className="mt-3 flex flex-wrap items-center gap-1.5 border-t border-border/60 pt-3">
                  {canManage ? (
                    <button
                      type="button"
                      onClick={() => void toggleStatus(p)}
                      className={`flex-1 rounded-xl px-2.5 py-2 text-[11px] font-bold transition ${
                        p.status
                          ? "bg-emerald-500/12 text-emerald-700 hover:bg-emerald-500/20 dark:text-emerald-300"
                          : "bg-secondary text-muted-foreground hover:bg-secondary/80"
                      }`}
                    >
                      {p.status ? "معروض" : "مخفي"}
                    </button>
                  ) : (
                    <span
                      className={`flex-1 rounded-xl px-2.5 py-2 text-center text-[11px] font-bold ${
                        p.status
                          ? "bg-emerald-500/12 text-emerald-700 dark:text-emerald-300"
                          : "bg-secondary text-muted-foreground"
                      }`}
                    >
                      {p.status ? "معروض" : "مخفي"}
                    </span>
                  )}

                  {canManage && (
                    <>
                      <button
                        type="button"
                        disabled={openingEditId === p.id}
                        onClick={() => void openEdit(p, "options")}
                        className="inline-flex flex-1 items-center justify-center gap-1 rounded-xl bg-primary/10 px-2.5 py-2 text-[11px] font-bold text-primary transition hover:bg-primary/20"
                      >
                        <Palette className="h-3.5 w-3.5" /> الألوان
                      </button>
                      <button
                        type="button"
                        disabled={openingEditId === p.id}
                        onClick={() => void openEdit(p, "basic")}
                        className="inline-flex flex-1 items-center justify-center gap-1 rounded-xl bg-secondary px-2.5 py-2 text-[11px] font-bold text-foreground transition hover:bg-secondary/80"
                      >
                        <Pencil className="h-3.5 w-3.5 text-muted-foreground" /> تعديل
                      </button>
                    </>
                  )}

                  {canAdd && (
                    <button
                      type="button"
                      onClick={() => duplicateProduct(p)}
                      aria-label={`نسخ ${p.name}`}
                      title="نسخ المنتج"
                      className="rounded-xl border border-border bg-background p-2 text-muted-foreground transition hover:bg-secondary hover:text-foreground"
                    >
                      <Copy className="h-3.5 w-3.5" />
                    </button>
                  )}

                  {canDelete && (
                    <button
                      type="button"
                      onClick={() => setProductToDelete(p)}
                      aria-label={`حذف ${p.name}`}
                      title="حذف المنتج"
                      className="rounded-xl bg-destructive/10 p-2 text-destructive transition hover:bg-destructive/20"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* شريط الصفحات */}
      {filteredList.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-border bg-card px-4 py-3">
          <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground tabular-nums">
            <span>
              عرض {Math.min((currentPage - 1) * pageSize + 1, filteredList.length)} إلى{" "}
              {Math.min(currentPage * pageSize, filteredList.length)} من أصل {filteredList.length}{" "}
              منتج
            </span>
            <span className="text-border">|</span>
            <div className="flex items-center gap-1.5">
              <span>لكل صفحة:</span>
              <select
                value={pageSize}
                aria-label="عدد المنتجات في الصفحة"
                onChange={(e) => {
                  setPageSize(Number(e.target.value));
                  setPage(1);
                }}
                className="rounded-lg border border-border bg-background px-2 py-1 text-xs font-bold outline-none"
              >
                <option value={10}>10</option>
                <option value={20}>20</option>
                <option value={50}>50</option>
              </select>
            </div>
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              disabled={currentPage <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              className="flex items-center gap-1 rounded-xl border border-border bg-background px-3 py-1.5 text-xs font-bold text-foreground transition hover:bg-secondary disabled:opacity-40"
            >
              <ChevronRight className="h-4 w-4" /> السابق
            </button>

            <span className="px-2 text-xs font-bold text-muted-foreground tabular-nums">
              {currentPage} / {totalPages}
            </span>

            <button
              type="button"
              disabled={currentPage >= totalPages}
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              className="flex items-center gap-1 rounded-xl border border-border bg-background px-3 py-1.5 text-xs font-bold text-foreground transition hover:bg-secondary disabled:opacity-40"
            >
              التالي <ChevronLeft className="h-4 w-4" />
            </button>
          </div>
        </div>
      )}

      {/* نافذة إضافة / تعديل المنتج */}
      {draft && (() => {
        const nextSku = previewNextSkuCode(products.map((p) => p.sku));
        const { categoryCode, subcategoryCode } = resolveDraftCategoryCodes(draft.category_id);
        const skuDigits = (draft.sku.trim().toUpperCase() || nextSku).replace(/^PR-/i, "");
        const seq = String(draft.images.length + 1).padStart(2, "0");
        const previewFile = subcategoryCode
          ? `${categoryCode}-${subcategoryCode}-pr-${skuDigits}-${seq}-${draft.images.length === 0 ? "main" : "gallery"}.webp`
          : `${categoryCode}-pr-${skuDigits}-${seq}-${draft.images.length === 0 ? "main" : "gallery"}.webp`;

        return (
          <ProductEditorModal
            draft={draft}
            setDraft={setDraft}
            modalTab={modalTab}
            setModalTab={setModalTab}
            busy={busy}
            aiCopyBusy={aiCopyBusy}
            enhancing={enhancing}
            mainCats={mainCats}
            brandCats={brandCats}
            currencies={currencies}
            currencyLabel={label}
            nextSkuPreview={nextSku}
            imageNamingPreview={previewFile}
            dimensionEval={dimensionEval}
            uploadConfirmation={uploadConfirmation}
            onDismissConfirmation={() => setUploadConfirmation(null)}
            onClose={() => {
              setDraft(null);
              setDimensionEval(null);
              setUploadConfirmation(null);
            }}
            onSave={(continueToOptions) => void save(continueToOptions)}
            onAiWriteDescription={() => void aiWriteDescription()}
            onUploadImages={(files) => void onUpload(files)}
            onEnhanceImage={(path) => void onEnhance(path)}
          />
        );
      })()}

      {/* نافذة تأكيد حذف منتج واحد */}
      {productToDelete && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-[100] flex items-center justify-center bg-black/55 p-4 backdrop-blur-[2px]"
          onClick={(e) => {
            if (e.target === e.currentTarget) setProductToDelete(null);
          }}
        >
          <div className="w-full max-w-md rounded-2xl border border-border bg-card p-5 shadow-2xl">
            <div className="flex items-center gap-3">
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-destructive/10 text-destructive">
                <AlertTriangle className="h-6 w-6" />
              </div>
              <div>
                <h3 className="text-sm font-extrabold text-foreground">تأكيد حذف المنتج نهائياً</h3>
                <p className="text-[11px] text-muted-foreground">
                  هذا الإجراء لا يمكن التراجع عنه.
                </p>
              </div>
            </div>

            <div className="mt-4 flex items-center gap-3 rounded-xl border border-border bg-secondary/25 p-3">
              <SmartImage
                paths={productToDelete.images}
                thumbnail
                fallback={fallbackFor()}
                alt={productToDelete.name}
                className="h-14 w-14 rounded-xl object-cover"
              />
              <div className="min-w-0 flex-1">
                <p className="truncate text-xs font-bold text-foreground">
                  {productToDelete.name}
                </p>
                <p dir="ltr" className="text-start text-[10px] text-muted-foreground tabular-nums">
                  SKU: {productToDelete.sku ?? "—"}
                </p>
                <p className="text-[11px] font-extrabold text-primary tabular-nums">
                  {formatMoney(Number(productToDelete.price), label)}
                </p>
              </div>
            </div>

            <p className="mt-3 text-xs leading-relaxed text-muted-foreground">
              هل أنت متأكد من حذف هذا المنتج؟ سيتم حذف جميع الصور والبيانات وخيارات الألوان والمقاسات
              التابعة له فوراً.
            </p>

            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setProductToDelete(null)}
                className="rounded-xl border border-border bg-background px-4 py-2 text-xs font-bold text-foreground transition hover:bg-secondary"
              >
                تراجع
              </button>
              <button
                type="button"
                onClick={() => void confirmDeleteProduct()}
                className="inline-flex items-center gap-1.5 rounded-xl bg-destructive px-5 py-2 text-xs font-bold text-white transition hover:bg-destructive/90"
              >
                <Trash2 className="h-4 w-4" /> نعم، احذف المنتج
              </button>
            </div>
          </div>
        </div>
      )}

      {/* نافذة الاستيراد الجماعي */}
      <ProductImportModal
        isOpen={isImportOpen}
        onClose={() => setIsImportOpen(false)}
        products={products}
        categories={categories}
        costs={costs}
        saveProductCosts={saveProductCosts}
        onSuccess={async () => {
          await refresh();
        }}
      />

      <ConfirmDialog
        open={showBulkDeleteConfirm}
        onOpenChange={setShowBulkDeleteConfirm}
        title="تأكيد الحذف الجماعي"
        description={`هل أنت متأكد من رغبتك في حذف ${selectedIds.size} منتج محدد نهائياً؟ لا يمكن التراجع عن هذا الإجراء.`}
        confirmLabel={`حذف ${selectedIds.size} منتج`}
        cancelLabel="إلغاء"
        isLoading={bulkBusy}
        onConfirm={executeBulkDelete}
      />
    </div>
  );
}
