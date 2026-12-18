import sharp from "sharp";
import {
  MEDIA_DIMENSION_GUIDES,
  evaluateImageDimensions,
  type DimensionEvaluation,
  type MediaDimensionSlot,
} from "./dimensions";
import {
  buildBannerMediaNaming,
  buildBrandMediaNaming,
  buildCategoryMediaNaming,
  buildProductMediaNaming,
  extractVariantHintFromOriginalFilename,
  matchVariantOptionValue,
  type BuiltMediaNaming,
  type MediaOutputExtension,
  type OptionValueMatchCandidate,
} from "./naming";
import type { MediaAssetRecord, MediaEntityType } from "./schema";
import {
  MAX_DAM_UPLOAD_BYTES,
  assertNotBase64OrTempUrl,
  assertSafeStoreMediaPath,
  detectMediaFormatFromBytes,
  extractOriginalExtension,
  sanitizeAuditFilename,
  sanitizeSvgMarkup,
  type DetectedMediaFormat,
} from "./security";

export const DAM_WEBP_QUALITY = 82;
export const UNIFIED_MEDIA_BUCKET = "store-media";

export type ProcessedMediaOutput = {
  bytes: Uint8Array;
  ext: MediaOutputExtension;
  mimeType: string;
  widthPx: number;
  heightPx: number;
  originalSizeBytes: number;
  fileSizeBytes: number;
  savingsPercent: number;
  detectedFormat: DetectedMediaFormat;
  originalFilename: string;
  originalExtension: string;
  convertedToWebp: boolean;
  dimensionEvaluation: DimensionEvaluation;
};

/**
 * طبقة المعالجة المركزية (Smart Media Pipeline) باستخدام Sharp:
 * - تفحص البصمة الحقيقية (Magic Bytes) والحد الأقصى للحجم
 * - تحوّل وتضغط جميع الصور النقطية (.jpg/.jpeg/.png/.heic/.bmp/.tiff/.webp/.avif) إلى .webp بجودة 82%
 * - تستثني .svg (مع تعقيم أمني صارم) و .gif (للبانرات المتحركة)
 * - تستخرج الأبعاد الحقيقية (width_px × height_px) وتقيّم توافقها مع إرشادات المقاس
 */
export async function processMediaBufferWithSharp(params: {
  bytes: Uint8Array;
  originalFilename: string;
  slot: MediaDimensionSlot;
}): Promise<ProcessedMediaOutput> {
  const { bytes, slot } = params;
  const spec = MEDIA_DIMENSION_GUIDES[slot];
  const originalFilename = sanitizeAuditFilename(params.originalFilename);

  if (!bytes || bytes.length === 0) {
    throw new Error("ملف الصورة فارغ ولا يمكن معالجته");
  }
  const effectiveMax = Math.min(MAX_DAM_UPLOAD_BYTES, spec.maxFileSizeBytes);
  if (bytes.length > effectiveMax) {
    const maxMb = (effectiveMax / (1024 * 1024)).toFixed(0);
    throw new Error(`حجم الصورة يتجاوز الحد الأقصى المسموح (${maxMb} MB)`);
  }

  const detectedFormat = detectMediaFormatFromBytes(bytes);
  if (!detectedFormat) {
    throw new Error(
      "بصمة الملف غير معروفة أو غير مدعومة (يُسمح فقط بـ JPG وPNG وWebP وHEIC وBMP وTIFF وGIF وSVG)",
    );
  }

  const originalExtension = extractOriginalExtension(originalFilename, detectedFormat);
  const originalSizeBytes = bytes.length;

  // استثناء ذكي 1: SVG للشعارات المتجهة بعد التعقيم الأمني الصارم
  if (detectedFormat === "svg") {
    if (!spec.allowSvg) {
      throw new Error("ملفات SVG مسموحة لشعارات الماركات والهوية فقط");
    }
    const rawText = new TextDecoder("utf-8", { fatal: false }).decode(bytes);
    const { sanitized, widthPx, heightPx } = sanitizeSvgMarkup(rawText);
    const outputBytes = new TextEncoder().encode(sanitized);
    const savingsPercent =
      originalSizeBytes > 0
        ? Math.max(0, Math.round(((originalSizeBytes - outputBytes.length) / originalSizeBytes) * 100))
        : 0;

    return {
      bytes: outputBytes,
      ext: "svg",
      mimeType: "image/svg+xml",
      widthPx,
      heightPx,
      originalSizeBytes,
      fileSizeBytes: outputBytes.length,
      savingsPercent,
      detectedFormat,
      originalFilename,
      originalExtension,
      convertedToWebp: false,
      dimensionEvaluation: evaluateImageDimensions(slot, widthPx, heightPx, outputBytes.length),
    };
  }

  // استثناء ذكي 2: GIF للبانرات المتحركة
  if (detectedFormat === "gif") {
    if (!spec.allowGif) {
      throw new Error("ملفات GIF المتحركة مسموحة في البانرات الترويجية فقط");
    }
    const meta = await sharp(Buffer.from(bytes), { animated: true }).metadata();
    const widthPx = Math.max(1, meta.width ?? spec.recommendedWidth);
    const heightPx = Math.max(1, meta.pageHeight ?? meta.height ?? spec.recommendedHeight);

    return {
      bytes,
      ext: "gif",
      mimeType: "image/gif",
      widthPx,
      heightPx,
      originalSizeBytes,
      fileSizeBytes: bytes.length,
      savingsPercent: 0,
      detectedFormat,
      originalFilename,
      originalExtension,
      convertedToWebp: false,
      dimensionEvaluation: evaluateImageDimensions(slot, widthPx, heightPx, bytes.length),
    };
  }

  // جميع الصور النقطية الأخرى -> تحويل وضغط ذكي إلى WebP بجودة 82% مع إزالة EXIF الزائد وتصحيح الدوران
  const { data: webpBuffer, info } = await sharp(Buffer.from(bytes), { failOn: "error" })
    .rotate()
    .webp({ quality: DAM_WEBP_QUALITY, effort: 4, smartSubsample: true })
    .toBuffer({ resolveWithObject: true });

  const outputBytes = new Uint8Array(webpBuffer.buffer, webpBuffer.byteOffset, webpBuffer.byteLength);
  const widthPx = Math.max(1, info.width);
  const heightPx = Math.max(1, info.height);
  const fileSizeBytes = outputBytes.length;
  const savingsPercent =
    originalSizeBytes > 0
      ? Math.round(((originalSizeBytes - fileSizeBytes) / originalSizeBytes) * 100)
      : 0;

  return {
    bytes: outputBytes,
    ext: "webp",
    mimeType: "image/webp",
    widthPx,
    heightPx,
    originalSizeBytes,
    fileSizeBytes,
    savingsPercent,
    detectedFormat,
    originalFilename,
    originalExtension,
    convertedToWebp: true,
    dimensionEvaluation: evaluateImageDimensions(slot, widthPx, heightPx, fileSizeBytes),
  };
}

export type AtomicUploadRequest = {
  bytes: Uint8Array;
  originalFilename: string;
  entityType: MediaEntityType;
  entityId: string;
  dimensionSlot: MediaDimensionSlot;
  altText?: string | undefined;
  // خصائص التسمية حسب نوع الكيان
  skuCode?: string | null | undefined;
  categoryCode?: string | null | undefined;
  subcategoryCode?: string | null | undefined;
  brandSlug?: string | null | undefined;
  bannerSlot?: string | null | undefined;
  bannerViewport?: "desktop" | "mobile" | null | undefined;
  sequenceIndex?: number | undefined;
  isMain?: boolean | undefined;
  variantType?: "color" | "size" | "option" | null | undefined;
  variantValue?: string | null | undefined;
  upsert?: boolean | undefined;
};

export type DamUploadConfirmation = {
  mediaAssetId: string | null;
  mediaAssetVerified: boolean;
  schemaStatus: "verified_in_db" | "pending_schema_migration";
  entityType: MediaEntityType;
  entityId: string;
  skuCode: string | null;
  fileName: string;
  storagePath: string;
  publicUrl: string;
  originalFilename: string;
  originalExtension: string;
  mimeType: string;
  originalSizeBytes: number;
  fileSizeBytes: number;
  savingsPercent: number;
  widthPx: number;
  heightPx: number;
  convertedToWebp: boolean;
  variantType: string | null;
  variantValue: string | null;
  variantLinkedOptionId: string | null;
  variantLinkedOptionName: string | null;
  dimensionEvaluation: DimensionEvaluation;
  createdAt: string;
};

export type AtomicDamStorageAdapter = {
  uploadToStoreMedia: (
    storagePath: string,
    bytes: Uint8Array,
    contentType: string,
    upsert: boolean,
  ) => Promise<string>;
  removeFromStoreMedia: (storagePath: string) => Promise<void>;
  insertMediaAsset: (
    record: Omit<MediaAssetRecord, "id" | "created_at">,
  ) => Promise<{ id: string; created_at: string; schemaPending?: boolean }>;
  findProductOptionValues?: (productId: string) => Promise<OptionValueMatchCandidate[]>;
  linkVariantOptionImage?: (optionValueId: string, publicUrl: string, storagePath: string) => Promise<void>;
};

function resolveNamingForRequest(
  req: AtomicUploadRequest,
  ext: MediaOutputExtension,
): BuiltMediaNaming {
  if (req.entityType === "product") {
    const inferred = !req.variantValue
      ? extractVariantHintFromOriginalFilename(req.originalFilename)
      : null;
    return buildProductMediaNaming({
      categoryCode: req.categoryCode || "gn",
      subcategoryCode: req.subcategoryCode || null,
      skuCode: req.skuCode || "",
      sequenceIndex: req.sequenceIndex ?? 1,
      isMain: req.isMain ?? (req.sequenceIndex ?? 1) === 1,
      variantType: req.variantType ?? inferred?.variantType ?? null,
      variantValue: req.variantValue ?? inferred?.variantValue ?? null,
      ext,
    });
  }

  if (req.entityType === "category") {
    const slot = req.dimensionSlot === "category_cover" ? "cover" : "main";
    return buildCategoryMediaNaming({
      categoryCode: req.categoryCode || "gn",
      subcategoryCode: req.subcategoryCode || null,
      slot,
      ext,
    });
  }

  if (req.entityType === "brand") {
    const slot = req.dimensionSlot === "brand_cover" ? "cover" : "logo";
    return buildBrandMediaNaming({
      brandSlug: req.brandSlug || "brand",
      slot,
      ext,
    });
  }

  return buildBannerMediaNaming({
    slot: req.bannerSlot || "home-hero",
    sequenceIndex: req.sequenceIndex ?? 1,
    viewport:
      req.bannerViewport ??
      (req.dimensionSlot === "banner_mobile"
        ? "mobile"
        : req.dimensionSlot === "banner_desktop"
          ? "desktop"
          : null),
    ext,
  });
}

/**
 * العملية الذرية الكاملة (`Atomic Upload + DB Registry + Auto-Rollback + Variant Auto-Linking`):
 * 1. معالجة وضغط الصورة عبر Sharp إلى WebP (82%) أو استثناء SVG/GIF
 * 2. توليد الاسم المفهرس الموحد (lowercase + hyphens)
 * 3. الرفع إلى حاوية `store-media`
 * 4. التسجيل في `media_assets` — وعند أي فشل حقيقي يتم تنفيذ Rollback فوري بحذف الملف المرفوع!
 * 5. الربط التلقائي للخيار المطابق (`-red`, `-50ml`) إذا كانت الصورة تخص منتجاً
 */
export async function executeAtomicDamUpload(
  adapter: AtomicDamStorageAdapter,
  req: AtomicUploadRequest,
): Promise<DamUploadConfirmation> {
  const processed = await processMediaBufferWithSharp({
    bytes: req.bytes,
    originalFilename: req.originalFilename,
    slot: req.dimensionSlot,
  });

  const naming = resolveNamingForRequest(req, processed.ext);
  const safePath = assertSafeStoreMediaPath(naming.storagePath);

  // الخطوة 1: الرفع إلى حاوية التخزين السحابي الواحدة store-media
  const publicUrl = await adapter.uploadToStoreMedia(
    safePath,
    processed.bytes,
    processed.mimeType,
    Boolean(req.upsert),
  );
  assertNotBase64OrTempUrl(publicUrl, "الرابط العام للصورة");

  const dbPayload: Omit<MediaAssetRecord, "id" | "created_at"> = {
    entity_type: naming.entityType,
    entity_id: req.entityId,
    sku_code: naming.skuCode,
    file_name: naming.fileName,
    storage_path: safePath,
    public_url: publicUrl,
    original_filename: processed.originalFilename,
    original_extension: processed.originalExtension,
    mime_type: processed.mimeType,
    file_size_bytes: processed.fileSizeBytes,
    width_px: processed.widthPx,
    height_px: processed.heightPx,
    alt_text: (req.altText ?? "").trim().slice(0, 255),
    variant_type: naming.variantType,
    variant_value: naming.variantValue,
    sort_order: naming.sortOrder,
    is_main: naming.isMain,
    is_verified: true,
  };

  // الخطوة 2: تسجيل السجل في media_assets مع تراجع فوري (Rollback) عند الفشل
  let inserted: { id: string; created_at: string; schemaPending?: boolean };
  try {
    inserted = await adapter.insertMediaAsset(dbPayload);
  } catch (dbErr) {
    await adapter.removeFromStoreMedia(safePath).catch(() => undefined);
    throw new Error(
      `فشل تسجيل الأصل في media_assets وتم تنفيذ تراجع فوري (Rollback) لحذف الملف من التخزين: ${
        dbErr instanceof Error ? dbErr.message : String(dbErr)
      }`,
    );
  }

  // الخطوة 3: الربط التلقائي للخيارات (Variant Auto-Linking) عبر لاحقة الاسم (-red / -50ml)
  let variantLinkedOptionId: string | null = null;
  let variantLinkedOptionName: string | null = null;
  if (
    naming.entityType === "product" &&
    naming.variantValue &&
    adapter.findProductOptionValues &&
    adapter.linkVariantOptionImage
  ) {
    try {
      const optionValues = await adapter.findProductOptionValues(req.entityId);
      const matched = matchVariantOptionValue(naming.variantValue, optionValues);
      if (matched) {
        await adapter.linkVariantOptionImage(matched.id, publicUrl, safePath);
        variantLinkedOptionId = matched.id;
        variantLinkedOptionName = matched.name;
      }
    } catch {
      // عدم إفشال الرفع الموثق إذا لم توجد خيارات بعد
    }
  }

  return {
    mediaAssetId: inserted.schemaPending ? null : inserted.id,
    mediaAssetVerified: !inserted.schemaPending,
    schemaStatus: inserted.schemaPending ? "pending_schema_migration" : "verified_in_db",
    entityType: naming.entityType,
    entityId: req.entityId,
    skuCode: naming.skuCode,
    fileName: naming.fileName,
    storagePath: safePath,
    publicUrl,
    originalFilename: processed.originalFilename,
    originalExtension: processed.originalExtension,
    mimeType: processed.mimeType,
    originalSizeBytes: processed.originalSizeBytes,
    fileSizeBytes: processed.fileSizeBytes,
    savingsPercent: processed.savingsPercent,
    widthPx: processed.widthPx,
    heightPx: processed.heightPx,
    convertedToWebp: processed.convertedToWebp,
    variantType: naming.variantType,
    variantValue: naming.variantValue,
    variantLinkedOptionId,
    variantLinkedOptionName,
    dimensionEvaluation: processed.dimensionEvaluation,
    createdAt: inserted.created_at,
  };
}
