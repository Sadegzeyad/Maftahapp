import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { resolvePublicMediaUrl } from "@/lib/media-url";
import {
  SQL_TOPOLOGICAL_TABLE_ORDER,
  generateFullDatabaseSqlDump,
  generateMediaManifestCsv,
} from "./sql-dump";
import type { MediaAssetRecord } from "./schema";
import type { DamUploadConfirmation } from "./processor.server";

const EDIT_ROLES = new Set(["super_admin", "admin", "editor", "editor_add_only"]);
const ADMIN_ONLY_ROLES = new Set(["super_admin", "admin"]);
const UNIFIED_BUCKET = "store-media";

async function assertRole(
  context: {
    supabase: {
      from: (t: "user_roles") => {
        select: (c: string) => {
          eq: (k: string, v: string) => Promise<{ data: Array<{ role: string }> | null; error: unknown }>;
        };
      };
    };
    userId: string;
  },
  allowed: Set<string>,
  errorMsg: string,
) {
  const { data: roles, error } = await context.supabase
    .from("user_roles")
    .select("role")
    .eq("user_id", context.userId);
  const ok = !error && (roles ?? []).some((r) => allowed.has(r.role));
  if (!ok) throw new Error(errorMsg);
}

const uploadDamAssetSchema = z.object({
  base64Payload: z.string().min(8).max(15_000_000),
  originalFilename: z.string().min(1).max(255),
  entityType: z.enum(["product", "category", "brand", "banner"]),
  entityId: z.string().uuid(),
  dimensionSlot: z.enum([
    "product",
    "category_icon",
    "category_cover",
    "brand_logo",
    "brand_cover",
    "banner_desktop",
    "banner_mobile",
  ]),
  altText: z.string().max(255).optional(),
  skuCode: z.string().max(32).nullable().optional(),
  categoryCode: z.string().max(16).nullable().optional(),
  subcategoryCode: z.string().max(16).nullable().optional(),
  brandSlug: z.string().max(120).nullable().optional(),
  bannerSlot: z.string().max(64).nullable().optional(),
  bannerViewport: z.enum(["desktop", "mobile"]).nullable().optional(),
  sequenceIndex: z.number().int().min(1).max(999).optional(),
  isMain: z.boolean().optional(),
  variantType: z.enum(["color", "size", "option"]).nullable().optional(),
  variantValue: z.string().max(64).nullable().optional(),
  upsert: z.boolean().optional(),
});

function decodeBase64ToUint8Array(b64: string): Uint8Array {
  const clean = b64.includes(",") ? b64.slice(b64.indexOf(",") + 1) : b64;
  const buf = Buffer.from(clean.replace(/\s+/g, ""), "base64");
  return new Uint8Array(buf.buffer, buf.byteOffset, buf.byteLength);
}

function isUndefinedTableError(err: { code?: string; message?: string } | null | undefined): boolean {
  if (!err) return false;
  return (
    err.code === "42P01" ||
    err.code === "PGRST205" ||
    /relation\s+"?public\.media_assets"?\s+does not exist/i.test(err.message ?? "") ||
    /could not find the table\s+'public\.media_assets'/i.test(err.message ?? "")
  );
}

/**
 * نقطة الرفع الذري المركزية للوسائط:
 * - تحويل تلقائي عبر Sharp إلى WebP بجودة 82% (مع استثناء SVG المعقّم وGIF)
 * - تسمية معيارية موحدة (lowercase + hyphens)
 * - رفع إلى حاوية `store-media` + تسجيل ذري في `media_assets` مع Rollback فوري عند الفشل
 * - ربط تلقائي لقيم الخيارات (-red, -50ml)
 */
export const uploadDamAsset = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => uploadDamAssetSchema.parse(input))
  .handler(async ({ data, context }): Promise<DamUploadConfirmation> => {
    await assertRole(context as never, EDIT_ROLES, "غير مصرح برفع وإدارة وسائط المتجر");

    const [
      { getStoreSupabaseAdmin, getSupabaseServerUrl },
      { executeAtomicDamUpload },
      { recordAdminAudit },
    ] = await Promise.all([
      import("@/lib/store-admin.server"),
      import("./processor.server"),
      import("@/lib/admin/audit.server"),
    ]);

    const supabaseAdmin = getStoreSupabaseAdmin();
    const supabaseUrl = getSupabaseServerUrl();
    const bytes = decodeBase64ToUint8Array(data.base64Payload);

    const confirmation = await executeAtomicDamUpload(
      {
        uploadToStoreMedia: async (storagePath, fileBytes, contentType, upsert) => {
          const { error } = await supabaseAdmin.storage
            .from(UNIFIED_BUCKET)
            .upload(storagePath, fileBytes, {
              contentType,
              upsert,
              cacheControl: "31536000",
            });
          if (error) {
            throw new Error(error.message || "تعذر رفع الملف إلى حاوية store-media");
          }
          const url = resolvePublicMediaUrl(storagePath, {
            supabaseUrl,
            bucket: UNIFIED_BUCKET,
          });
          if (!url) {
            throw new Error("تعذر توليد الرابط العام المستقل للملف المرفوع");
          }
          return url;
        },
        removeFromStoreMedia: async (storagePath) => {
          await supabaseAdmin.storage.from(UNIFIED_BUCKET).remove([storagePath]);
        },
        insertMediaAsset: async (record) => {
          const res = await (supabaseAdmin.from("media_assets" as never) as unknown as {
            upsert: (
              row: unknown,
              opts: { onConflict: string },
            ) => {
              select: (cols: string) => {
                single: () => Promise<{
                  data: { id: string; created_at: string } | null;
                  error: { code?: string; message?: string } | null;
                }>;
              };
            };
          })
            .upsert(record, { onConflict: "storage_path" })
            .select("id,created_at")
            .single();

          if (res.error) {
            if (isUndefinedTableError(res.error)) {
              return {
                id: crypto.randomUUID(),
                created_at: new Date().toISOString(),
                schemaPending: true,
              };
            }
            throw new Error(res.error.message || "تعذر إدراج السجل في media_assets");
          }
          return {
            id: res.data?.id ?? crypto.randomUUID(),
            created_at: res.data?.created_at ?? new Date().toISOString(),
          };
        },
        findProductOptionValues: async (productId) => {
          const { data: rows } = await supabaseAdmin
            .from("product_option_values")
            .select("id,name,sku,code")
            .eq("product_id", productId);
          return (rows ?? []) as Array<{ id: string; name: string; sku?: string | null; code?: string | null }>;
        },
        linkVariantOptionImage: async (optionValueId, _publicUrl, storagePath) => {
          const { data: current } = await supabaseAdmin
            .from("product_option_values")
            .select("images")
            .eq("id", optionValueId)
            .maybeSingle();
          const prev = Array.isArray(current?.images)
            ? (current.images as string[]).filter((x) => typeof x === "string" && x.trim())
            : [];
          const next = prev.includes(storagePath) ? prev : [storagePath, ...prev];
          await supabaseAdmin
            .from("product_option_values")
            .update({ images: next })
            .eq("id", optionValueId);
        },
      },
      {
        bytes,
        originalFilename: data.originalFilename,
        entityType: data.entityType,
        entityId: data.entityId,
        dimensionSlot: data.dimensionSlot,
        altText: data.altText,
        skuCode: data.skuCode,
        categoryCode: data.categoryCode,
        subcategoryCode: data.subcategoryCode,
        brandSlug: data.brandSlug,
        bannerSlot: data.bannerSlot,
        bannerViewport: data.bannerViewport,
        sequenceIndex: data.sequenceIndex,
        isMain: data.isMain,
        variantType: data.variantType,
        variantValue: data.variantValue,
        upsert: data.upsert ?? true,
      },
    );

    await recordAdminAudit({
      actorId: context.userId,
      action: "dam.upload",
      targetTable: "media_assets",
      targetId: confirmation.fileName,
      details: {
        entityType: confirmation.entityType,
        skuCode: confirmation.skuCode,
        storagePath: confirmation.storagePath,
        savingsPercent: confirmation.savingsPercent,
        dimensions: `${confirmation.widthPx}x${confirmation.heightPx}`,
      },
    }).catch(() => undefined);

    return confirmation;
  });

const deleteDamAssetSchema = z.object({
  storagePath: z.string().min(3).max(260),
  explicitConfirm: z.boolean().default(false),
});

/**
 * حذف محمي ضد الحذف العرضي: يمنع حذف أي أصل مرتبط بكيان نشط ما لم يرسل المشرف تأكيداً صريحاً.
 */
export const deleteDamAssetSafe = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => deleteDamAssetSchema.parse(input))
  .handler(async ({ data, context }) => {
    await assertRole(context as never, EDIT_ROLES, "غير مصرح بحذف الوسائط");

    const [{ getStoreSupabaseAdmin }, { collectReferencedMediaPaths }, { recordAdminAudit }] =
      await Promise.all([
        import("@/lib/store-admin.server"),
        import("@/lib/admin/media-audit.functions"),
        import("@/lib/admin/audit.server"),
      ]);

    const { assertSafeStoreMediaPath } = await import("./security");
    const safePath = assertSafeStoreMediaPath(data.storagePath);
    const supabaseAdmin = getStoreSupabaseAdmin();

    const refs = await collectReferencedMediaPaths(supabaseAdmin as never);
    const isReferenced = refs.has(safePath);

    if (isReferenced && !data.explicitConfirm) {
      return {
        deleted: false,
        blockedByActiveReference: true,
        storagePath: safePath,
        message: "هذا الملف مرتبط بمنتج أو كيان نشط؛ يتطلب تأكيداً صريحاً من المشرف قبل الحذف.",
      };
    }

    const { error: rmError } = await supabaseAdmin.storage.from(UNIFIED_BUCKET).remove([safePath]);
    if (rmError) {
      throw new Error(rmError.message || "تعذر حذف الملف من حاوية store-media");
    }

    await (supabaseAdmin.from("media_assets" as never) as unknown as {
      delete: () => { eq: (col: string, val: string) => Promise<{ error: unknown }> };
    })
      .delete()
      .eq("storage_path", safePath)
      .catch(() => undefined);

    await recordAdminAudit({
      actorId: context.userId,
      action: "dam.delete",
      targetTable: "media_assets",
      targetId: safePath,
      details: { forced: data.explicitConfirm, wasReferenced: isReferenced },
    }).catch(() => undefined);

    return {
      deleted: true,
      blockedByActiveReference: false,
      storagePath: safePath,
      message: "تم حذف الملف والسجل المرجعي بنجاح.",
    };
  });

export type DamInventorySummary = {
  schemaReady: boolean;
  totalAssets: number;
  verifiedAssets: number;
  totalBytes: number;
  byEntity: Record<"product" | "category" | "brand" | "banner", number>;
  recentAssets: MediaAssetRecord[];
};

/** يجلب إحصائيات وجرد جدول media_assets المركزي للوحة المتابعة. */
export const fetchDamInventory = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<DamInventorySummary> => {
    await assertRole(context as never, EDIT_ROLES, "غير مصرح بعرض جرد الوسائط");

    const { getStoreSupabaseAdmin } = await import("@/lib/store-admin.server");
    const supabaseAdmin = getStoreSupabaseAdmin();

    const res = await (supabaseAdmin.from("media_assets" as never) as unknown as {
      select: (cols: string) => {
        order: (col: string, opts: { ascending: boolean }) => {
          limit: (n: number) => Promise<{
            data: MediaAssetRecord[] | null;
            error: { code?: string; message?: string } | null;
          }>;
        };
      };
    })
      .select("*")
      .order("created_at", { ascending: false })
      .limit(200);

    if (res.error) {
      if (isUndefinedTableError(res.error)) {
        return {
          schemaReady: false,
          totalAssets: 0,
          verifiedAssets: 0,
          totalBytes: 0,
          byEntity: { product: 0, category: 0, brand: 0, banner: 0 },
          recentAssets: [],
        };
      }
      throw new Error(res.error.message || "تعذر قراءة جدول media_assets");
    }

    const rows = res.data ?? [];
    const byEntity = { product: 0, category: 0, brand: 0, banner: 0 };
    let verifiedAssets = 0;
    let totalBytes = 0;
    for (const r of rows) {
      if (r.entity_type in byEntity) byEntity[r.entity_type] += 1;
      if (r.is_verified) verifiedAssets += 1;
      totalBytes += Number(r.file_size_bytes || 0);
    }

    return {
      schemaReady: true,
      totalAssets: rows.length,
      verifiedAssets,
      totalBytes,
      byEntity,
      recentAssets: rows.slice(0, 50),
    };
  });

/**
 * تصدير قاعدة البيانات بالكامل بملف SQL واحد (`store-backup-YYYY-MM-DD.sql`)
 * مرتب طوبولوجياً حسب الـ Foreign Keys مع استبعاد كافة الأسرار والمفاتيح.
 */
export const exportFullDatabaseSql = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await assertRole(context as never, ADMIN_ONLY_ROLES, "تصدير ملف SQL الكامل مقتصر على المدير العام");

    const [{ getStoreSupabaseAdmin }, { recordAdminAudit }] = await Promise.all([
      import("@/lib/store-admin.server"),
      import("@/lib/admin/audit.server"),
    ]);

    const supabaseAdmin = getStoreSupabaseAdmin();
    const tablesData: Record<string, Record<string, unknown>[]> = {};

    for (const table of SQL_TOPOLOGICAL_TABLE_ORDER) {
      const collected: Record<string, unknown>[] = [];
      for (let offset = 0; ; offset += 1000) {
        const res = await (supabaseAdmin.from(table as never) as unknown as {
          select: (c: string) => {
            range: (from: number, to: number) => Promise<{
              data: Record<string, unknown>[] | null;
              error: { code?: string; message?: string } | null;
            }>;
          };
        })
          .select("*")
          .range(offset, offset + 999);

        if (res.error) break;
        const batch = res.data ?? [];
        collected.push(...batch);
        if (batch.length < 1000) break;
      }
      if (collected.length > 0) {
        tablesData[table] = collected;
      }
    }

    const dump = generateFullDatabaseSqlDump(tablesData, {
      storeName: "مفتاح الجمال",
      includeDdl: true,
    });

    await recordAdminAudit({
      actorId: context.userId,
      action: "backup.sql_dump",
      targetTable: "database",
      targetId: dump.fileName,
      details: {
        exportedTables: dump.exportedTables.length,
        totalRows: dump.totalRows,
      },
    }).catch(() => undefined);

    return dump;
  });

export type UnifiedMediaZipEntry = {
  zipPath: string;
  storagePath: string;
  downloadUrl: string;
};

/**
 * يجهّز قائمة ملفات حاوية `store-media` المنظمة في المجلدات الأربعة (`products/`, `categories/`, `brands/`, `banners/`)
 * مع ملف `manifest.csv` بترميز `UTF-8 BOM` لتنزيل أرشيف `store-media-backup-YYYY-MM-DD.zip` بضغطة زر.
 */
export const exportUnifiedMediaZipManifest = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<{
    zipFileName: string;
    manifestCsv: string;
    entries: UnifiedMediaZipEntry[];
    counts: Record<"products" | "categories" | "brands" | "banners", number>;
  }> => {
    await assertRole(context as never, ADMIN_ONLY_ROLES, "تصدير أرشيف الصور مقتصر على المدير العام");

    const { getStoreSupabaseAdmin, getSupabaseServerUrl } = await import("@/lib/store-admin.server");
    const supabaseAdmin = getStoreSupabaseAdmin();
    const supabaseUrl = getSupabaseServerUrl();
    const folders = ["products", "categories", "brands", "banners"] as const;
    const counts = { products: 0, categories: 0, brands: 0, banners: 0 };

    // 1. محاولة قراءة سجلات media_assets الرسمية أولاً لإثراء manifest.csv بكل البيانات
    const assetsByPath = new Map<string, Partial<MediaAssetRecord>>();
    const assetRes = await (supabaseAdmin.from("media_assets" as never) as unknown as {
      select: (c: string) => {
        limit: (n: number) => Promise<{
          data: MediaAssetRecord[] | null;
          error: { code?: string; message?: string } | null;
        }>;
      };
    })
      .select("*")
      .limit(5000);

    if (!assetRes.error && assetRes.data) {
      for (const a of assetRes.data) {
        assetsByPath.set(a.storage_path, a);
      }
    }

    const entries: UnifiedMediaZipEntry[] = [];
    const manifestRows: Partial<MediaAssetRecord>[] = [];

    for (const folder of folders) {
      const { data: listed } = await supabaseAdmin.storage
        .from(UNIFIED_BUCKET)
        .list(folder, { limit: 1000, offset: 0 });
      for (const item of listed ?? []) {
        if (!item.id || !item.name) continue;
        const storagePath = `${folder}/${item.name}`;
        const publicUrl = resolvePublicMediaUrl(storagePath, {
          supabaseUrl,
          bucket: UNIFIED_BUCKET,
        });
        if (!publicUrl) continue;

        counts[folder] += 1;
        entries.push({
          zipPath: storagePath,
          storagePath,
          downloadUrl: publicUrl,
        });

        const existingMeta = assetsByPath.get(storagePath);
        if (existingMeta) {
          manifestRows.push(existingMeta);
        } else {
          const entityType =
            folder === "products"
              ? "product"
              : folder === "categories"
                ? "category"
                : folder === "brands"
                  ? "brand"
                  : "banner";
          const ext = item.name.split(".").pop()?.toLowerCase() ?? "webp";
          manifestRows.push({
            sku_code: null,
            entity_type: entityType,
            entity_id: "",
            file_name: item.name,
            storage_path: storagePath,
            public_url: publicUrl,
            original_filename: item.name,
            original_extension: ext,
            mime_type:
              (item.metadata as { mimetype?: string } | undefined)?.mimetype ??
              (ext === "svg" ? "image/svg+xml" : ext === "gif" ? "image/gif" : "image/webp"),
            width_px: 0,
            height_px: 0,
            file_size_bytes: Number((item.metadata as { size?: unknown } | undefined)?.size ?? 0),
            variant_type: null,
            variant_value: null,
            sort_order: 0,
            is_main: item.name.includes("-main."),
            is_verified: false,
            created_at: item.created_at ?? new Date().toISOString(),
          });
        }
      }
    }

    const dateStamp = new Date().toISOString().slice(0, 10);
    return {
      zipFileName: `store-media-backup-${dateStamp}.zip`,
      manifestCsv: generateMediaManifestCsv(manifestRows),
      entries,
      counts,
    };
  });
