import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import {
  PUBLIC_MEDIA_FOLDERS,
  decodeStoreMediaDataUrl,
  normalizeMediaPath,
  resolvePublicMediaUrl,
} from "@/lib/media-url";

const EDIT_ROLES = new Set(["super_admin", "admin", "editor", "editor_add_only"]);

const uploadMediaSchema = z.object({
  folder: z.enum(PUBLIC_MEDIA_FOLDERS).default("products"),
  dataUrl: z.string().min(20).max(11_500_000),
});

const deleteMediaSchema = z.object({
  path: z.string().min(1).max(500),
});

async function assertMediaEditorRole(context: {
  supabase: { from: (t: "user_roles") => { select: (c: string) => { eq: (k: string, v: string) => Promise<{ data: Array<{ role: string }> | null; error: unknown }> } } };
  userId: string;
}) {
  const { data: roles, error: roleError } = await context.supabase
    .from("user_roles")
    .select("role")
    .eq("user_id", context.userId);

  const canEdit = !roleError && (roles ?? []).some((r) => EDIT_ROLES.has(r.role));
  if (!canEdit) {
    throw new Error("غير مصرح بإدارة صور المتجر");
  }
}

/**
 * يرفع صور المتجر عبر الخادم حصراً بعد التحقق من صلاحية المحرر/المدير ومن البصمة الحقيقية للملف.
 * يعالج الصور عبر Sharp إلى صيغة WebP موحدة بجودة 82% (مع استثناء SVG المعقّم وGIF) ويحفظها في `store-media`.
 */
export const uploadStoreMedia = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => uploadMediaSchema.parse(input))
  .handler(async ({ data, context }): Promise<{ path: string; publicUrl: string | null }> => {
    await assertMediaEditorRole(context as never);

    const { bytes: rawBytes } = decodeStoreMediaDataUrl(data.dataUrl);
    const slot =
      data.folder === "brands" || data.folder === "branding"
        ? "brand_logo"
        : data.folder === "banners"
          ? "banner_desktop"
          : data.folder === "categories"
            ? "category_icon"
            : "product";

    const [
      { getStoreSupabaseAdmin, getSupabaseServerUrl },
      { processMediaBufferWithSharp, UNIFIED_MEDIA_BUCKET },
    ] = await Promise.all([
      import("@/lib/store-admin.server"),
      import("@/lib/dam/processor.server"),
    ]);

    const processed = await processMediaBufferWithSharp({
      bytes: rawBytes,
      originalFilename: `upload-${Date.now()}`,
      slot,
    });

    const rawPath = `${data.folder}/${crypto.randomUUID().toLowerCase()}.${processed.ext}`;
    const path = normalizeMediaPath(rawPath);
    if (!path) {
      throw new Error("مسار التخزين غير مسموح");
    }

    const supabaseAdmin = getStoreSupabaseAdmin();
    const { error } = await supabaseAdmin.storage
      .from(UNIFIED_MEDIA_BUCKET)
      .upload(path, processed.bytes, {
        contentType: processed.mimeType,
        upsert: false,
        cacheControl: "31536000",
      });

    if (error) {
      throw new Error(error.message || "تعذر حفظ الصورة في حاوية store-media");
    }

    return {
      path,
      publicUrl: resolvePublicMediaUrl(path, {
        supabaseUrl: getSupabaseServerUrl(),
        bucket: UNIFIED_MEDIA_BUCKET,
      }),
    };
  });

/**
 * يحذف صورة من المخزنين (`store-images` و`store-media`) عبر الخادم فقط بعد التحقق من عدم
 * ارتباطها بأي منتج أو متغير أو قسم أو إعداد آخر في قاعدة البيانات، لمنع كسر الصور المشتركة.
 */
export const deleteStoreMedia = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => deleteMediaSchema.parse(input))
  .handler(async ({ data, context }): Promise<{ path: string; deleted: boolean; stillReferenced: boolean }> => {
    await assertMediaEditorRole(context as never);

    const normalized = normalizeMediaPath(data.path);
    if (!normalized) {
      return { path: "", deleted: false, stillReferenced: false };
    }

    const [
      { getStoreSupabaseAdmin },
      { collectReferencedMediaPaths },
      { deleteFromBothBucketsIfUnreferenced },
      { recordAdminAudit },
    ] = await Promise.all([
      import("@/lib/store-admin.server"),
      import("@/lib/admin/media-audit.functions"),
      import("@/lib/media-storage.server"),
      import("@/lib/admin/audit.server"),
    ]);

    const supabaseAdmin = getStoreSupabaseAdmin();
    const refs = await collectReferencedMediaPaths(supabaseAdmin as never);
    const result = await deleteFromBothBucketsIfUnreferenced(
      supabaseAdmin as never,
      normalized,
      refs,
    );

    if (result.deleted) {
      await recordAdminAudit({
        actorId: context.userId,
        action: "media.delete",
        targetTable: "storage.objects",
        targetId: result.path,
        details: { buckets: ["store-images", "store-media"] },
      }).catch(() => undefined);
    }

    return result;
  });
