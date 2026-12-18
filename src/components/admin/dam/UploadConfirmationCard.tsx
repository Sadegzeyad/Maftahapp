import { Check, CheckCircle2, Copy, ExternalLink, Link2, ShieldCheck } from "lucide-react";
import { useState } from "react";
import type { DamUploadConfirmation } from "@/lib/dam/processor.server";

function formatBytes(bytes: number): string {
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  if (bytes >= 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${bytes} B`;
}

/**
 * بطاقة التأكيد الرسمية عقب كل عملية رفع صورة:
 * تعرض بالأرقام والأسماء: `file_name` المفهرس، `public_url` المستقل، نسبة الضغط، الأبعاد،
 * وتأكيد تسجيل الأصل في `media_assets` مع حالة الربط التلقائي للخيار.
 */
export function UploadConfirmationCard({
  confirmation,
  onDismiss,
}: {
  confirmation: DamUploadConfirmation;
  onDismiss?: () => void;
}) {
  const [copiedKey, setCopiedKey] = useState<"name" | "url" | null>(null);

  const copyValue = async (key: "name" | "url", val: string) => {
    try {
      await navigator.clipboard.writeText(val);
      setCopiedKey(key);
      setTimeout(() => setCopiedKey(null), 1800);
    } catch {
      /* ignore clipboard refusal */
    }
  };

  return (
    <div
      role="status"
      className="space-y-2.5 rounded-xl border border-emerald-500/35 bg-emerald-500/5 p-3.5 text-start"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-xs font-extrabold text-emerald-700 dark:text-emerald-300">
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          <span>تقرير تأكيد الرفع والفهرسة المركزية (DAM)</span>
        </div>
        <div className="flex items-center gap-2">
          <span
            className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[10px] font-bold ${
              confirmation.mediaAssetVerified
                ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300"
                : "bg-amber-500/15 text-amber-700 dark:text-amber-300"
            }`}
          >
            <ShieldCheck className="h-3 w-3" />
            {confirmation.mediaAssetVerified
              ? "مُوثَّق في media_assets"
              : "مرفوع في store-media (بانتظار ترحيل media_assets)"}
          </span>
          {onDismiss && (
            <button
              type="button"
              onClick={onDismiss}
              className="text-[11px] font-bold text-muted-foreground hover:text-foreground"
            >
              إخفاء
            </button>
          )}
        </div>
      </div>

      <div className="grid gap-2 text-[11px] sm:grid-cols-2">
        <div className="rounded-lg border border-border bg-card p-2">
          <div className="flex items-center justify-between gap-1 text-muted-foreground">
            <span className="font-bold">اسم الملف المفهرس (file_name)</span>
            <button
              type="button"
              onClick={() => void copyValue("name", confirmation.fileName)}
              className="inline-flex items-center gap-1 text-[10px] font-bold text-primary hover:underline"
            >
              {copiedKey === "name" ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
              {copiedKey === "name" ? "نُسخ" : "نسخ"}
            </button>
          </div>
          <p dir="ltr" className="mt-1 truncate font-mono text-[11px] font-bold text-foreground">
            {confirmation.fileName}
          </p>
        </div>

        <div className="rounded-lg border border-border bg-card p-2">
          <div className="flex items-center justify-between gap-1 text-muted-foreground">
            <span className="font-bold">الرابط العام المستقل (public_url)</span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => void copyValue("url", confirmation.publicUrl)}
                className="inline-flex items-center gap-1 text-[10px] font-bold text-primary hover:underline"
              >
                {copiedKey === "url" ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
                {copiedKey === "url" ? "نُسخ" : "نسخ"}
              </button>
              <a
                href={confirmation.publicUrl}
                target="_blank"
                rel="noreferrer"
                className="text-primary hover:underline"
                title="معاينة الرابط العام"
              >
                <ExternalLink className="h-3 w-3" />
              </a>
            </div>
          </div>
          <p dir="ltr" className="mt-1 truncate font-mono text-[10px] text-muted-foreground">
            {confirmation.publicUrl}
          </p>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-muted-foreground tabular-nums">
        <span>
          <strong className="text-foreground">التحويل:</strong>{" "}
          <span dir="ltr" className="font-mono">
            .{confirmation.originalExtension} → {confirmation.mimeType}
          </span>
        </span>
        <span>
          <strong className="text-foreground">الضغط:</strong>{" "}
          <span dir="ltr" className="font-mono">
            {formatBytes(confirmation.originalSizeBytes)} → {formatBytes(confirmation.fileSizeBytes)}
          </span>
          {confirmation.savingsPercent > 0 && (
            <span className="ms-1 font-bold text-emerald-700 dark:text-emerald-300">
              (توفير {confirmation.savingsPercent}%)
            </span>
          )}
        </span>
        <span>
          <strong className="text-foreground">الأبعاد:</strong>{" "}
          <span dir="ltr" className="font-mono">
            {confirmation.widthPx} × {confirmation.heightPx} px
          </span>
        </span>
        {confirmation.skuCode && (
          <span>
            <strong className="text-foreground">SKU:</strong>{" "}
            <span dir="ltr" className="font-mono font-bold text-foreground">
              {confirmation.skuCode}
            </span>
          </span>
        )}
      </div>

      {confirmation.variantLinkedOptionName && (
        <div className="flex items-center gap-1.5 rounded-lg border border-primary/30 bg-primary/10 px-2.5 py-1.5 text-[11px] font-bold text-primary">
          <Link2 className="h-3.5 w-3.5 shrink-0" />
          <span>
            تم الربط التلقائي للخيار «{confirmation.variantLinkedOptionName}» عبر لاحقة الملف (
            <span dir="ltr" className="font-mono">
              -{confirmation.variantValue}
            </span>
            )
          </span>
        </div>
      )}
    </div>
  );
}
