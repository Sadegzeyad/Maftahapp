import { useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Image as ImageIcon, Loader2, ShieldCheck, Smartphone, Trash2, Upload } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { convertAllImagesToWebp, type WebpProgress } from "@/lib/webpify";
import { BUCKET } from "@/lib/store";
import { useAdmin } from "@/hooks/useAdmin";
import {
  copyLegacyReceiptsToPrivateBucket,
  migrateAndRemoveLegacyReceiptsFromPublicBucket,
} from "@/lib/receipt.functions";

const TEN_YEARS = 60 * 60 * 24 * 365 * 10;

/** أدوات الوسائط: تحويل كل الصور إلى WebP، رفع APK، ونقل الإيصالات القديمة للمشرف الأعلى. */
export function MediaToolsCard() {
  const qc = useQueryClient();
  const { isSuperAdmin } = useAdmin();
  const copyLegacyReceipts = useServerFn(copyLegacyReceiptsToPrivateBucket);
  const migrateAndRemoveReceipts = useServerFn(migrateAndRemoveLegacyReceiptsFromPublicBucket);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState<WebpProgress | null>(null);
  const [uploading, setUploading] = useState(false);
  const [copyingReceipts, setCopyingReceipts] = useState(false);
  const [removingReceipts, setRemovingReceipts] = useState(false);
  const [confirmReceiptRemove, setConfirmReceiptRemove] = useState(false);
  const [receiptReport, setReceiptReport] = useState<{
    mode: "copy" | "move";
    done: number;
    skipped: number;
    errors: number;
    verified: boolean;
  } | null>(null);
  const apkRef = useRef<HTMLInputElement>(null);

  const runWebp = async () => {
    setBusy(true);
    setProgress(null);
    try {
      const result = await convertAllImagesToWebp((p) => setProgress(p));
      await qc.invalidateQueries();
      toast.success(
        result.converted > 0
          ? `تم تحويل ${result.converted} صورة إلى WebP`
          : "كل الصور محوّلة مسبقاً — لا حاجة لأي تغيير",
      );
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "تعذّر تحويل الصور");
    } finally {
      setBusy(false);
    }
  };

  const uploadApk = async (file: File) => {
    setUploading(true);
    try {
      const path = `apps/${Date.now()}-${file.name.replace(/[^\w.-]/g, "_")}`;
      const { error } = await supabase.storage.from(BUCKET).upload(path, file, {
        contentType: "application/vnd.android.package-archive",
        cacheControl: "3600",
        upsert: false,
      });
      if (error) throw error;
      const { data, error: signError } = await supabase.storage
        .from(BUCKET)
        .createSignedUrl(path, TEN_YEARS, { download: file.name });
      if (signError || !data?.signedUrl) throw signError ?? new Error("تعذّر إنشاء الرابط");
      const { data: row } = await supabase
        .from("store_settings")
        .select("id")
        .order("updated_at", { ascending: false })
        .limit(1)
        .maybeSingle();
      if (!row?.id) throw new Error("إعدادات المتجر غير موجودة");
      const { error: updateError } = await supabase
        .from("store_settings")
        .update({ app_download_url: data.signedUrl })
        .eq("id", row.id);
      if (updateError) throw updateError;
      await qc.invalidateQueries();
      toast.success("تم رفع ملف التطبيق وتفعيل زر التحميل في المتجر");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "تعذّر رفع الملف");
    } finally {
      setUploading(false);
    }
  };

  const runCopyLegacyReceipts = async () => {
    setCopyingReceipts(true);
    setReceiptReport(null);
    try {
      const res = await copyLegacyReceipts();
      setReceiptReport({
        mode: "copy",
        done: res.copied.length,
        skipped: res.skipped.length,
        errors: res.errors.length,
        verified: res.allSizesMatched,
      });
      if (res.errors.length > 0) {
        toast.error(`تم نسخ ${res.copied.length} وفشل ${res.errors.length} ملفات`);
      } else if (res.copied.length === 0 && res.skipped.length > 0) {
        toast.info(`جميع الإيصالات القديمة (${res.skipped.length}) منسوخة مسبقًا في الحاوية الخاصة`);
      } else {
        toast.success(`تم نسخ ${res.copied.length} إيصال إلى الحاوية الخاصة مع التحقق من الأحجام`);
      }
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "تعذّر نسخ الإيصالات القديمة");
    } finally {
      setCopyingReceipts(false);
    }
  };

  const runMigrateAndRemoveReceipts = async () => {
    setRemovingReceipts(true);
    setReceiptReport(null);
    try {
      const res = await migrateAndRemoveReceipts();
      setConfirmReceiptRemove(false);
      setReceiptReport({
        mode: "move",
        done: res.migratedAndRemoved.length,
        skipped: 0,
        errors: res.errors.length,
        verified: res.errors.length === 0,
      });
      if (res.errors.length > 0) {
        toast.error(
          `تم نقل وحذف ${res.migratedAndRemoved.length} وفشل ${res.errors.length} ملفات (لم تُحذف الملفات الفاشلة)`,
        );
      } else if (res.migratedAndRemoved.length === 0) {
        toast.info("لا توجد ملفات إيصالات قديمة متبقية في الحاوية العامة");
      } else {
        toast.success(
          `تم نقل ${res.migratedAndRemoved.length} إيصال والتحقق ببصمة SHA-256 وحذف النسخ العامة`,
        );
      }
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "تعذّر نقل وحذف الإيصالات القديمة");
    } finally {
      setRemovingReceipts(false);
    }
  };

  const percent =
    progress && progress.total > 0 ? Math.round((progress.done / progress.total) * 100) : 0;

  return (
    <div className="space-y-4 rounded-3xl border border-border bg-card p-4 shadow-soft">
      <div>
        <p className="flex items-center gap-2 text-sm font-extrabold">
          <ImageIcon className="h-4 w-4 text-primary" /> تحويل كل صور المتجر إلى WebP
        </p>
        <p className="mt-1 text-xs text-muted-foreground">
          يضغط الصور القديمة ويحوّلها لصيغة أخف، فتصبح الصفحات أسرع دون تغيير شكل الصور.
        </p>
        <button
          type="button"
          onClick={runWebp}
          disabled={busy}
          className="mt-3 flex items-center gap-2 rounded-xl gradient-gold px-4 py-2 text-xs font-bold text-primary-foreground disabled:opacity-60"
        >
          {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <ImageIcon className="h-4 w-4" />}
          تحويل جميع الصور الآن
        </button>
        {progress && (
          <p className="mt-2 text-[11px] font-bold text-muted-foreground">
            {progress.done} من {progress.total} ({percent}%) — تم تحويل {progress.converted}
          </p>
        )}
      </div>

      <div className="border-t border-border pt-4">
        <p className="flex items-center gap-2 text-sm font-extrabold">
          <Smartphone className="h-4 w-4 text-primary" /> ملف تطبيق أندرويد (APK)
        </p>
        <p className="mt-1 text-xs text-muted-foreground">
          ارفع ملف التطبيق هنا، وسيظهر زر «تحميل التطبيق» للعملاء تلقائياً.
        </p>
        <button
          type="button"
          onClick={() => apkRef.current?.click()}
          disabled={uploading}
          className="mt-3 flex items-center gap-2 rounded-xl border border-border px-4 py-2 text-xs font-bold text-primary disabled:opacity-60"
        >
          {uploading ? (
            <Loader2 className="h-4 w-4 animate-spin" />
          ) : (
            <Upload className="h-4 w-4" />
          )}
          رفع ملف APK
        </button>
        <input
          ref={apkRef}
          type="file"
          accept=".apk,application/vnd.android.package-archive"
          className="hidden"
          onChange={(e) => {
            const file = e.target.files?.[0];
            e.target.value = "";
            if (file) void uploadApk(file);
          }}
        />
      </div>

      {isSuperAdmin && (
        <div className="border-t border-border pt-4">
          <p className="flex items-center gap-2 text-sm font-extrabold">
            <ShieldCheck className="h-4 w-4 text-primary" /> إدارة الإيصالات القديمة (
            <span dir="ltr">store-images/receipts/</span>)
          </p>
          <p className="mt-1 text-xs text-muted-foreground">
            ينسخ ملفات الإيصالات القديمة المحجوبة إلى{" "}
            <span dir="ltr">order-receipts/legacy-orphans/</span> ويتحقق من تطابق الحجم وبصمة{" "}
            <span dir="ltr">SHA-256</span> قبل إزالة النسخ العامة.
          </p>
          <div className="mt-3 flex flex-wrap gap-2">
            <button
              type="button"
              onClick={runCopyLegacyReceipts}
              disabled={copyingReceipts || removingReceipts}
              className="flex items-center gap-2 rounded-xl border border-border px-4 py-2 text-xs font-bold text-primary disabled:opacity-60"
            >
              {copyingReceipts ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <ShieldCheck className="h-4 w-4" />
              )}
              نسخ فقط (بدون حذف)
            </button>

            {!confirmReceiptRemove ? (
              <button
                type="button"
                onClick={() => setConfirmReceiptRemove(true)}
                disabled={copyingReceipts || removingReceipts}
                className="flex items-center gap-2 rounded-xl border border-destructive/50 px-4 py-2 text-xs font-bold text-destructive disabled:opacity-60"
              >
                <Trash2 className="h-4 w-4" />
                نقل للخاص وحذف النسخ العامة
              </button>
            ) : (
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={runMigrateAndRemoveReceipts}
                  disabled={removingReceipts}
                  className="flex items-center gap-2 rounded-xl bg-destructive px-4 py-2 text-xs font-bold text-destructive-foreground disabled:opacity-60"
                >
                  {removingReceipts ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Trash2 className="h-4 w-4" />
                  )}
                  تأكيد النقل والحذف بعد التحقق
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmReceiptRemove(false)}
                  disabled={removingReceipts}
                  className="rounded-xl border border-border px-3 py-2 text-xs font-bold"
                >
                  إلغاء
                </button>
              </div>
            )}
          </div>
          {receiptReport && (
            <p className="mt-2 text-[11px] font-bold text-muted-foreground">
              {receiptReport.mode === "move" ? "تم نقله وحذفه من العام" : "تم نسخه"}:{" "}
              {receiptReport.done} • موجود مسبقًا: {receiptReport.skipped} • أخطاء:{" "}
              {receiptReport.errors} • التحقق:{" "}
              {receiptReport.verified ? "مطابق 100%" : "بحاجة لمراجعة"}
            </p>
          )}
        </div>
      )}
    </div>
  );
}
