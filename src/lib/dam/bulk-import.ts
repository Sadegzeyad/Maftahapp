import { unzipSync, strFromU8 } from "fflate";
import { parseCsvRows } from "@/lib/backup-helpers";
import {
  isValidCategoryCode,
  isValidSkuCode,
  normalizeCategoryCode,
  normalizeSkuCode,
} from "./naming";
import { assertNotBase64OrTempUrl } from "./security";

export type BulkImportExistingProduct = {
  id: string;
  name: string;
  sku?: string | null;
  sku_code?: string | null;
  price?: number | null;
  discount_price?: number | null;
  stock?: number | null;
  category_id?: string | null;
  description?: string | null;
  status?: boolean | null;
};

export type BulkImportCategoryRef = {
  id: string;
  name: string;
  slug?: string | null;
  code?: string | null;
};

export type BulkImportBrandRef = {
  id: string;
  name: string;
  slug?: string | null;
};

export type DryRunRowStatus = "create" | "update" | "error";

export type DryRunValidatedRow = {
  rowNumber: number;
  status: DryRunRowStatus;
  id?: string | undefined;
  /** رمز SKU الفعلي المحفوظ (يُحفظ دون تغيير في حالة التحديث لحماية ثبات PR-XXXX) */
  skuCode: string;
  /** هل حاول الملف تغيير SKU لمنتج موجود؟ */
  skuMutationBlocked: boolean;
  name: string;
  description: string;
  price: number;
  discountPrice: number | null;
  costPrice: number;
  stock: number;
  categoryCode: string;
  categoryName: string;
  categoryId?: string | undefined;
  brandSlug?: string | undefined;
  brandId?: string | undefined;
  imageUrl?: string | undefined;
  active: boolean;
  errors: string[];
  warnings: string[];
};

export type DryRunValidationReport = {
  rows: DryRunValidatedRow[];
  summary: {
    totalRows: number;
    validCreates: number;
    validUpdates: number;
    errorRows: number;
    warningRows: number;
    duplicateSkuCount: number;
    missingCategoryCount: number;
  };
  canApply: boolean;
};

/** يزيل BOM تلقائياً لضمان سلامة الأحرف العربية عند قراءة CSV أو Excel. */
export function stripUtf8Bom(text: string): string {
  return text.replace(/^\uFEFF/, "");
}

function decodeXmlEntities(raw: string): string {
  return raw
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, num) => String.fromCharCode(Number(num)))
    .replace(/&#x([0-9a-f]+);/gi, (_, hex) => String.fromCharCode(parseInt(hex, 16)));
}

function colRefToIndex(ref: string): number {
  const letters = ref.replace(/[0-9]/g, "").toUpperCase();
  let idx = 0;
  for (let i = 0; i < letters.length; i++) {
    idx = idx * 26 + (letters.charCodeAt(i) - 64);
  }
  return Math.max(0, idx - 1);
}

/**
 * قارئ خفيف وآمن لملفات Excel (.xlsx) بالاعتماد على `fflate` فقط (بدون حزم خارجية معرّضة للثغرات).
 */
export function parseXlsxRows(bytes: Uint8Array): string[][] {
  const files = unzipSync(bytes);
  const sharedStrings: string[] = [];

  const sharedEntry = files["xl/sharedStrings.xml"];
  if (sharedEntry) {
    const xml = strFromU8(sharedEntry);
    const siMatches = xml.match(/<si\b[^>]*>[\s\S]*?<\/si>/gi) ?? [];
    for (const si of siMatches) {
      const tMatches = si.match(/<t\b[^>]*>([\s\S]*?)<\/t>/gi) ?? [];
      const combined = tMatches
        .map((t) => decodeXmlEntities(t.replace(/<t\b[^>]*>|<\/t>/gi, "")))
        .join("");
      sharedStrings.push(combined);
    }
  }

  const sheetKey =
    Object.keys(files).find((k) => /^xl\/worksheets\/sheet1\.xml$/i.test(k)) ??
    Object.keys(files).find((k) => /^xl\/worksheets\/sheet\d+\.xml$/i.test(k));
  if (!sheetKey || !files[sheetKey]) {
    throw new Error("ملف Excel غير صالح: لم يتم العثور على ورقة بيانات صالحة");
  }

  const sheetXml = strFromU8(files[sheetKey]!);
  const rowMatches = sheetXml.match(/<row\b[^>]*>[\s\S]*?<\/row>/gi) ?? [];
  const table: string[][] = [];

  for (const rowXml of rowMatches) {
    const cells: string[] = [];
    const cellMatches = rowXml.match(/<c\b[^>]*>[\s\S]*?<\/c>|<c\b[^>]*\/>/gi) ?? [];
    for (const cellXml of cellMatches) {
      const refMatch = /\br="([A-Z]+[0-9]+)"/i.exec(cellXml);
      const typeMatch = /\bt="([^"]+)"/i.exec(cellXml);
      const cellIdx = refMatch?.[1] ? colRefToIndex(refMatch[1]) : cells.length;
      const cellType = typeMatch?.[1] ?? "";

      let value = "";
      if (cellType === "inlineStr") {
        const tMatch = /<t\b[^>]*>([\s\S]*?)<\/t>/i.exec(cellXml);
        value = tMatch?.[1] ? decodeXmlEntities(tMatch[1]) : "";
      } else {
        const vMatch = /<v\b[^>]*>([\s\S]*?)<\/v>/i.exec(cellXml);
        const rawV = vMatch?.[1] ? decodeXmlEntities(vMatch[1]) : "";
        if (cellType === "s") {
          const sharedIdx = Number(rawV);
          value = Number.isFinite(sharedIdx) ? (sharedStrings[sharedIdx] ?? "") : "";
        } else {
          value = rawV;
        }
      }

      while (cells.length < cellIdx) cells.push("");
      cells[cellIdx] = value.trim();
    }
    if (cells.some((c) => c.length > 0)) {
      table.push(cells);
    }
  }

  return table;
}

/** يقرأ ملف CSV أو XLSX ويرجع مصفوفة الصفوف (مع تصحيح UTF-8 BOM تلقائياً). */
export async function parseBulkSpreadsheetFile(file: File): Promise<string[][]> {
  const name = file.name.toLowerCase();
  if (name.endsWith(".xlsx")) {
    const bytes = new Uint8Array(await file.arrayBuffer());
    return parseXlsxRows(bytes);
  }
  const raw = stripUtf8Bom(await file.text());
  return parseCsvRows(raw);
}

type ColumnMap = {
  id: number;
  sku: number;
  name: number;
  description: number;
  price: number;
  discountPrice: number;
  costPrice: number;
  stock: number;
  categoryCode: number;
  categoryName: number;
  brandSlug: number;
  imageUrl: number;
  status: number;
};

function detectColumnMap(headerRow: string[]): ColumnMap {
  const norm = headerRow.map((h) => stripUtf8Bom(h).trim().toLowerCase());
  const findCol = (patterns: RegExp[], fallbackIdx: number) => {
    const idx = norm.findIndex((h) => patterns.some((p) => p.test(h)));
    return idx >= 0 ? idx : fallbackIdx;
  };

  return {
    id: findCol([/^id$/, /المعرف/], 0),
    sku: findCol([/^sku(_code)?$/, /رمز.*sku/, /الرمز/], 1),
    name: findCol([/^name$/, /product_name/, /اسم المنتج/, /الاسم/], 2),
    description: findCol([/^description$/, /الوصف/], 3),
    price: findCol([/^price$/, /سعر البيع/, /السعر/], 4),
    discountPrice: findCol([/discount/, /سعر الخصم/], 5),
    costPrice: findCol([/cost/, /التكلفة/], 6),
    stock: findCol([/stock/, /qty/, /المخزون/, /الكمية/], 7),
    categoryCode: findCol([/category_code/, /كود القسم/, /اختصار القسم/], -1),
    categoryName: findCol([/^category$/, /category_name/, /^القسم$/], 8),
    brandSlug: findCol([/brand/, /الماركة/], -1),
    imageUrl: findCol([/image/, /الصورة/, /رابط الصورة/], 9),
    status: findCol([/status/, /الحالة/], 10),
  };
}

/**
 * محرك التحقق المسبق (`Dry-Run Validation`) للاستيراد الجماعي:
 * - يكشف تكرار SKU داخل الملف أو تعارضه
 * - يكشف اختصار القسم غير الموجود أو غير الصالح (حرفان)
 * - يحافظ على رمز `PR-XXXX` الحالي للمنتجات الموجودة ويمنع تغييره
 * - يرفض روابط Base64 أو الروابط المؤقتة
 */
export function runDryRunBulkImportValidation(params: {
  rawRows: string[][];
  existingProducts: ReadonlyArray<BulkImportExistingProduct>;
  categories: ReadonlyArray<BulkImportCategoryRef>;
  brands?: ReadonlyArray<BulkImportBrandRef>;
  existingCosts?: Record<string, { cost_price: number }>;
}): DryRunValidationReport {
  const { rawRows, existingProducts, categories, brands = [], existingCosts = {} } = params;
  if (rawRows.length <= 1) {
    return {
      rows: [],
      summary: {
        totalRows: 0,
        validCreates: 0,
        validUpdates: 0,
        errorRows: 0,
        warningRows: 0,
        duplicateSkuCount: 0,
        missingCategoryCount: 0,
      },
      canApply: false,
    };
  }

  const col = detectColumnMap(rawRows[0] ?? []);

  const byId = new Map(existingProducts.map((p) => [p.id, p]));
  const bySku = new Map<string, BulkImportExistingProduct>();
  for (const p of existingProducts) {
    const k1 = p.sku_code?.trim().toUpperCase();
    const k2 = p.sku?.trim().toUpperCase();
    if (k1) bySku.set(k1, p);
    if (k2) bySku.set(k2, p);
  }

  const catByCode = new Map<string, BulkImportCategoryRef>();
  const catByName = new Map<string, BulkImportCategoryRef>();
  for (const c of categories) {
    if (c.code) catByCode.set(c.code.trim().toLowerCase(), c);
    catByName.set(c.name.trim().toLowerCase(), c);
    if (c.slug) catByName.set(c.slug.trim().toLowerCase(), c);
  }

  const brandByKey = new Map<string, BulkImportBrandRef>();
  for (const b of brands) {
    if (b.slug) brandByKey.set(b.slug.trim().toLowerCase(), b);
    brandByKey.set(b.name.trim().toLowerCase(), b);
  }

  const seenSkusInFile = new Map<string, number>();
  const validated: DryRunValidatedRow[] = [];
  let duplicateSkuCount = 0;
  let missingCategoryCount = 0;

  for (let i = 1; i < rawRows.length; i++) {
    const parts = rawRows[i] ?? [];
    const get = (idx: number) => (idx >= 0 ? (parts[idx] ?? "").replace(/^"|"$/g, "").trim() : "");

    const idVal = get(col.id);
    const rawSkuVal = get(col.sku);
    const nameVal = get(col.name);
    const descVal = get(col.description);
    const rawPrice = get(col.price).replace(/[^\d.-]/g, "");
    const rawDiscount = get(col.discountPrice).replace(/[^\d.-]/g, "");
    const rawCost = get(col.costPrice).replace(/[^\d.-]/g, "");
    const rawStock = get(col.stock).replace(/[^\d.-]/g, "");
    const rawCatCode = get(col.categoryCode);
    const rawCatName = get(col.categoryName);
    const rawBrand = get(col.brandSlug);
    const rawImage = get(col.imageUrl);
    const rawStatus = get(col.status);

    if (!idVal && !rawSkuVal && !nameVal) continue;

    const rowNumber = i + 1;
    const errors: string[] = [];
    const warnings: string[] = [];

    const matchedById = idVal ? byId.get(idVal) : undefined;
    const matchedBySku = rawSkuVal ? bySku.get(rawSkuVal.toUpperCase()) : undefined;
    const target = matchedById ?? matchedBySku;

    // 1. التحقق من ثبات PR-XXXX ومنع التكرار
    let effectiveSku = rawSkuVal.toUpperCase();
    let skuMutationBlocked = false;

    if (target) {
      const existingSku = (target.sku_code || target.sku || "").trim().toUpperCase();
      if (existingSku && effectiveSku && effectiveSku !== existingSku) {
        skuMutationBlocked = true;
        warnings.push(
          `رمز المنتج ثابت (${existingSku}) ولا يمكن تغييره إلى (${effectiveSku}) — سيتم الحفاظ على الرمز الأصلي تلقائياً.`,
        );
        effectiveSku = existingSku;
      } else {
        effectiveSku = existingSku || effectiveSku;
      }
    } else if (effectiveSku) {
      const normalized = normalizeSkuCode(effectiveSku);
      if (!normalized && !isValidSkuCode(effectiveSku)) {
        warnings.push(
          `الرمز (${effectiveSku}) لا يتبع صيغة PR-XXXX القياسية؛ يُنصح بتركه فارغاً للتوليد التلقائي.`,
        );
      } else if (normalized) {
        effectiveSku = normalized;
      }
    }

    if (effectiveSku) {
      const firstRow = seenSkusInFile.get(effectiveSku);
      if (firstRow !== undefined) {
        duplicateSkuCount += 1;
        errors.push(`تكرار رمز SKU (${effectiveSku}) داخل الملف (تكرر مع الصف رقم ${firstRow}).`);
      } else {
        seenSkusInFile.set(effectiveSku, rowNumber);
      }
    }

    // 2. التحقق من الاسم
    const finalName = nameVal || target?.name || "";
    if (!finalName) {
      errors.push("اسم المنتج مطلوب ولا يمكن تركه فارغاً.");
    }

    // 3. التحقق من السعر والخصم والمخزون
    const price = rawPrice !== "" ? Number(rawPrice) : Number(target?.price ?? 0);
    if (!Number.isFinite(price) || price < 0) {
      errors.push("سعر البيع غير صالح (يجب أن يكون رقماً موجباً).");
    }

    const discountPrice =
      rawDiscount !== ""
        ? Number(rawDiscount)
        : target?.discount_price != null
          ? Number(target.discount_price)
          : null;
    if (discountPrice !== null) {
      if (!Number.isFinite(discountPrice) || discountPrice < 0) {
        errors.push("سعر الخصم غير صالح.");
      } else if (discountPrice > 0 && price > 0 && discountPrice >= price) {
        errors.push("سعر الخصم يجب أن يكون أقل من السعر الأساسي.");
      }
    }

    const costPrice =
      rawCost !== ""
        ? Number(rawCost)
        : target && existingCosts[target.id]?.cost_price !== undefined
          ? existingCosts[target.id]!.cost_price
          : Math.round(Math.max(0, price) * 0.65);

    const stock = rawStock !== "" ? Math.floor(Number(rawStock)) : Number(target?.stock ?? 0);
    if (!Number.isFinite(stock) || stock < 0) {
      errors.push("الكمية في المخزون يجب أن تكون رقماً صحيحاً غير سالب.");
    }

    // 4. التحقق من كود القسم أو اسمه (كشف اختصارات الأقسام غير الموجودة)
    let matchedCategory: BulkImportCategoryRef | undefined;
    let resolvedCategoryCode = "";

    if (rawCatCode) {
      const cleanCode = normalizeCategoryCode(rawCatCode);
      if (!cleanCode || !isValidCategoryCode(cleanCode)) {
        missingCategoryCount += 1;
        errors.push(`اختصار القسم (${rawCatCode}) غير صالح — يجب أن يكون حرفين إنجليزيين مثل sk.`);
      } else {
        resolvedCategoryCode = cleanCode;
        matchedCategory = catByCode.get(cleanCode);
        if (!matchedCategory) {
          missingCategoryCount += 1;
          errors.push(`اختصار القسم (${cleanCode}) غير موجود في أقسام المتجر الحالية.`);
        }
      }
    } else if (rawCatName) {
      // قد يضع المستخدم كوداً من حرفين مباشرة في عمود القسم
      const maybeCode = normalizeCategoryCode(rawCatName);
      matchedCategory =
        (maybeCode ? catByCode.get(maybeCode) : undefined) ?? catByName.get(rawCatName.toLowerCase());
      if (!matchedCategory) {
        missingCategoryCount += 1;
        errors.push(`القسم «${rawCatName}» غير موجود في قائمة أقسام المتجر.`);
      } else {
        resolvedCategoryCode = matchedCategory.code?.toLowerCase() ?? "";
      }
    } else if (target?.category_id) {
      matchedCategory = categories.find((c) => c.id === target.category_id);
      resolvedCategoryCode = matchedCategory?.code?.toLowerCase() ?? "";
    }

    // 5. التحقق من الماركة (اختياري)
    const matchedBrand = rawBrand ? brandByKey.get(rawBrand.toLowerCase()) : undefined;
    if (rawBrand && !matchedBrand) {
      warnings.push(`الماركة «${rawBrand}» غير مسجلة حالياً — سيتم تخطي ربط الماركة لهذا الصف.`);
    }

    // 6. رفض Base64 أو الروابط المؤقتة للصور
    if (rawImage) {
      try {
        assertNotBase64OrTempUrl(rawImage, "رابط الصورة");
      } catch (e) {
        errors.push(e instanceof Error ? e.message : "رابط الصورة غير صالح.");
      }
    }

    const active = rawStatus
      ? !["معطل", "لا", "0", "false", "inactive"].includes(rawStatus.toLowerCase())
      : target
        ? Boolean(target.status ?? true)
        : true;

    const status: DryRunRowStatus =
      errors.length > 0 ? "error" : target ? "update" : "create";

    validated.push({
      rowNumber,
      status,
      id: target?.id,
      skuCode: effectiveSku,
      skuMutationBlocked,
      name: finalName || `صف #${rowNumber}`,
      description: descVal || target?.description || "",
      price: Number.isFinite(price) ? Math.max(0, price) : 0,
      discountPrice: discountPrice !== null && Number.isFinite(discountPrice) ? discountPrice : null,
      costPrice: Number.isFinite(costPrice) ? Math.max(0, costPrice) : 0,
      stock: Number.isFinite(stock) ? Math.max(0, stock) : 0,
      categoryCode: resolvedCategoryCode || rawCatCode.toLowerCase(),
      categoryName: matchedCategory?.name ?? rawCatName,
      categoryId: matchedCategory?.id ?? target?.category_id ?? undefined,
      brandSlug: matchedBrand?.slug ?? (rawBrand || undefined),
      brandId: matchedBrand?.id,
      imageUrl: rawImage || undefined,
      active,
      errors,
      warnings,
    });
  }

  const validCreates = validated.filter((r) => r.status === "create").length;
  const validUpdates = validated.filter((r) => r.status === "update").length;
  const errorRows = validated.filter((r) => r.status === "error").length;
  const warningRows = validated.filter((r) => r.warnings.length > 0).length;

  return {
    rows: validated,
    summary: {
      totalRows: validated.length,
      validCreates,
      validUpdates,
      errorRows,
      warningRows,
      duplicateSkuCount,
      missingCategoryCount,
    },
    canApply: validCreates + validUpdates > 0,
  };
}
