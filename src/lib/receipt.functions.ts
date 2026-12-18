import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { decodeReceipt } from "./receipt-validation";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

const schema = z.object({
  dataUrl: z.string().min(20).max(8_000_000),
  ext: z.string().trim().max(6).optional(),
  sessionToken: z.string().uuid(),
});
const MAX_RECEIPTS_PER_SESSION = 2;

/** Uploads a payment receipt image to private storage and returns its path. */
export const uploadReceipt = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) => schema.parse(data))
  .handler(async ({ data }): Promise<{ path: string }> => {
    const { bytes, contentType, ext } = decodeReceipt(data.dataUrl);
    const folder = `receipts/${data.sessionToken}`;
    const path = `${folder}/${crypto.randomUUID()}.${ext}`;

    const { getStoreSupabaseAdmin, getSupabaseServerUrl } = await import("@/lib/store-admin.server");
    const supabaseAdmin = getStoreSupabaseAdmin();
    const { data: existing } = await supabaseAdmin.storage.from("order-receipts").list(folder, { limit: 10 });
    if ((existing?.length ?? 0) >= MAX_RECEIPTS_PER_SESSION) throw new Error("تم بلوغ الحد الأقصى لرفع الإيصالات لهذه الجلسة");
    const { error } = await supabaseAdmin.storage
      .from("order-receipts")
      .upload(path, bytes, { contentType, upsert: false });
    if (error) throw new Error(error.message);
    return { path: `order-receipts/${path}` };
  });

export const getOrderReceiptUrl = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: unknown) => z.object({ orderId: z.string().uuid() }).parse(data))
  .handler(async ({ data, context }) => {
    const { isStaffRole, resolveReceiptStoragePath } = await import("@/lib/security/p0-guards");
    const { data: roles, error: roleError } = await context.supabase
      .from("user_roles")
      .select("role")
      .eq("user_id", context.userId);
    if (roleError || !isStaffRole((roles ?? []).map((r) => r.role))) {
      throw new Error("غير مسموح بعرض الإيصال");
    }
    const { getStoreSupabaseAdmin, getSupabaseServerUrl } = await import("@/lib/store-admin.server");
    const supabaseAdmin = getStoreSupabaseAdmin();
    const { data: order, error } = await supabaseAdmin
      .from("orders")
      .select("receipt_url")
      .eq("id", data.orderId)
      .single();
    if (error || !order?.receipt_url) throw new Error("الإيصال غير موجود");

    const { bucket, path } = resolveReceiptStoragePath(order.receipt_url, getSupabaseServerUrl());
    const { data: signed, error: signError } = await supabaseAdmin.storage
      .from(bucket)
      .createSignedUrl(path, 300);
    if (signError || !signed?.signedUrl) throw new Error("تعذر عرض الإيصال");
    return { url: signed.signedUrl };
  });

const SAFE_RECEIPT_FILE_RE = /^[a-zA-Z0-9._-]+$/;

/**
 * دالة خادم مخصّصة للمشرف الأعلى (super_admin فقط):
 * تنسخ ملفات الإيصالات القديمة الموجودة في `store-images/receipts/` إلى الحاوية الخاصة
 * `order-receipts/legacy-orphans/` مع التحقق من مطابقة الأحجام، دون حذف الأصل.
 */
export const copyLegacyReceiptsToPrivateBucket = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { data: roles, error: roleError } = await context.supabase
      .from("user_roles")
      .select("role")
      .eq("user_id", context.userId);
    const isSuperAdmin = !roleError && (roles ?? []).some((r) => r.role === "super_admin");
    if (!isSuperAdmin) {
      throw new Error("غير مصرح: هذه العملية مخصّصة للمشرف الأعلى فقط");
    }

    const { getStoreSupabaseAdmin } = await import("@/lib/store-admin.server");
    const { recordAdminAudit } = await import("@/lib/admin/audit.server");
    const supabaseAdmin = getStoreSupabaseAdmin();

    const { data: sourceFiles, error: listErr } = await supabaseAdmin.storage
      .from("store-images")
      .list("receipts", { limit: 100 });
    if (listErr) {
      throw new Error(`تعذر قراءة ملفات الإيصالات القديمة: ${listErr.message}`);
    }

    const { data: existingPrivate } = await supabaseAdmin.storage
      .from("order-receipts")
      .list("legacy-orphans", { limit: 100 });
    const existingNames = new Set((existingPrivate ?? []).map((f) => f.name));

    const copied: Array<{ name: string; sourceBytes: number; copiedBytes: number }> = [];
    const skipped: string[] = [];
    const errors: Array<{ name: string; message: string }> = [];

    for (const file of sourceFiles ?? []) {
      const name = String(file.name ?? "");
      if (!name || !SAFE_RECEIPT_FILE_RE.test(name)) continue;

      if (existingNames.has(name)) {
        skipped.push(name);
        continue;
      }

      const sourcePath = `receipts/${name}`;
      const targetPath = `legacy-orphans/${name}`;

      const { data: blob, error: dlErr } = await supabaseAdmin.storage
        .from("store-images")
        .download(sourcePath);
      if (dlErr || !blob) {
        errors.push({ name, message: dlErr?.message ?? "تعذر تنزيل الملف" });
        continue;
      }

      const bytes = new Uint8Array(await blob.arrayBuffer());
      const contentType = blob.type || "application/octet-stream";

      const { error: upErr } = await supabaseAdmin.storage
        .from("order-receipts")
        .upload(targetPath, bytes, { contentType, upsert: false });
      if (upErr) {
        errors.push({ name, message: upErr.message });
        continue;
      }

      const { data: verifyBlob } = await supabaseAdmin.storage
        .from("order-receipts")
        .download(targetPath);
      const copiedBytes = verifyBlob ? (await verifyBlob.arrayBuffer()).byteLength : 0;

      copied.push({
        name,
        sourceBytes: bytes.byteLength,
        copiedBytes,
      });
    }

    const allSizesMatched = copied.every((c) => c.sourceBytes === c.copiedBytes && c.sourceBytes > 0);

    await recordAdminAudit({
      actorId: context.userId,
      action: "legacy_receipts_copied_private",
      targetTable: "storage.objects",
      details: {
        copiedCount: copied.length,
        skippedCount: skipped.length,
        errorCount: errors.length,
        allSizesMatched,
        files: copied,
      },
    });

    return {
      copied,
      skipped,
      errors,
      allSizesMatched,
    };
  });

async function sha256Hex(bytes: Uint8Array): Promise<string> {
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  const digest = await crypto.subtle.digest("SHA-256", copy);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

/**
 * دالة خادم مخصّصة للمشرف الأعلى (super_admin فقط):
 * تضمن وجود نسخة مطابقة تمامًا (بالحجم وبصمة SHA-256) في الحاوية الخاصة
 * `order-receipts/legacy-orphans/` لكل ملف في `store-images/receipts/`، ثم تحذف
 * النسخة القديمة من الحاوية العامة فقط للملفات التي اجتازت التحقق بنسبة 100%.
 */
export const migrateAndRemoveLegacyReceiptsFromPublicBucket = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { data: roles, error: roleError } = await context.supabase
      .from("user_roles")
      .select("role")
      .eq("user_id", context.userId);
    const isSuperAdmin = !roleError && (roles ?? []).some((r) => r.role === "super_admin");
    if (!isSuperAdmin) {
      throw new Error("غير مصرح: هذه العملية مخصّصة للمشرف الأعلى فقط");
    }

    const { getStoreSupabaseAdmin } = await import("@/lib/store-admin.server");
    const { recordAdminAudit } = await import("@/lib/admin/audit.server");
    const supabaseAdmin = getStoreSupabaseAdmin();

    const { data: sourceFiles, error: listErr } = await supabaseAdmin.storage
      .from("store-images")
      .list("receipts", { limit: 100 });
    if (listErr) {
      throw new Error(`تعذر قراءة ملفات الإيصالات القديمة: ${listErr.message}`);
    }

    const { data: existingPrivate } = await supabaseAdmin.storage
      .from("order-receipts")
      .list("legacy-orphans", { limit: 100 });
    const existingNames = new Set((existingPrivate ?? []).map((f) => f.name));

    const migratedAndRemoved: Array<{ name: string; bytes: number; sha256: string }> = [];
    const errors: Array<{ name: string; message: string }> = [];

    for (const file of sourceFiles ?? []) {
      const name = String(file.name ?? "");
      if (!name || !SAFE_RECEIPT_FILE_RE.test(name)) continue;

      const sourcePath = `receipts/${name}`;
      const targetPath = `legacy-orphans/${name}`;

      const { data: sourceBlob, error: dlErr } = await supabaseAdmin.storage
        .from("store-images")
        .download(sourcePath);
      if (dlErr || !sourceBlob) {
        errors.push({ name, message: dlErr?.message ?? "تعذر قراءة الأصل من الحاوية العامة" });
        continue;
      }

      const sourceBytes = new Uint8Array(await sourceBlob.arrayBuffer());
      if (sourceBytes.byteLength === 0) {
        errors.push({ name, message: "الملف فارغ — أُوقف الحذف للأمان" });
        continue;
      }
      const sourceHash = await sha256Hex(sourceBytes);

      if (!existingNames.has(name)) {
        const contentType = sourceBlob.type || "application/octet-stream";
        const { error: upErr } = await supabaseAdmin.storage
          .from("order-receipts")
          .upload(targetPath, sourceBytes, { contentType, upsert: false });
        if (upErr) {
          errors.push({ name, message: `تعذر النسخ إلى الحاوية الخاصة: ${upErr.message}` });
          continue;
        }
      }

      const { data: privateBlob, error: verifyErr } = await supabaseAdmin.storage
        .from("order-receipts")
        .download(targetPath);
      if (verifyErr || !privateBlob) {
        errors.push({
          name,
          message: verifyErr?.message ?? "تعذر التحقق من النسخة الخاصة — لم يُحذف الأصل",
        });
        continue;
      }

      const privateBytes = new Uint8Array(await privateBlob.arrayBuffer());
      const privateHash = await sha256Hex(privateBytes);

      if (privateBytes.byteLength !== sourceBytes.byteLength || privateHash !== sourceHash) {
        errors.push({
          name,
          message: "عدم تطابق الحجم أو بصمة SHA-256 بين النسختين — لم يُحذف الأصل",
        });
        continue;
      }

      const { error: rmErr } = await supabaseAdmin.storage
        .from("store-images")
        .remove([sourcePath]);
      if (rmErr) {
        errors.push({ name, message: `تم النسخ والتحقق، لكن تعذر حذف الأصل: ${rmErr.message}` });
        continue;
      }

      migratedAndRemoved.push({
        name,
        bytes: sourceBytes.byteLength,
        sha256: sourceHash,
      });
    }

    await recordAdminAudit({
      actorId: context.userId,
      action: "legacy_receipts_removed_public",
      targetTable: "storage.objects",
      details: {
        migratedAndRemovedCount: migratedAndRemoved.length,
        errorCount: errors.length,
        files: migratedAndRemoved,
      },
    });

    return {
      migratedAndRemoved,
      errors,
    };
  });

