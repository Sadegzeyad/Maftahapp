import { useState } from "react";
import {
  Check,
  Code2,
  Copy,
  Database,
  Download,
  FolderArchive,
  Loader2,
  ShieldCheck,
} from "lucide-react";
import { toast } from "sonner";
import { GREENFIELD_DAM_MIGRATION_SQL } from "@/lib/dam/schema";
import {
  downloadFullDatabaseSqlBackup,
  downloadUnifiedMediaZipBackup,
} from "@/lib/dam/client";

/**
 * جناح النسخ الاحتياطي المركزي (SQL Dump الكامل + أرشيف الوسائط ZIP + مخطط الترحيل النظيف).
 */
export function DamBackupSuiteCard() {
  const [sqlBusy, setSqlBusy] = useState(false);
  const [zipBusy, setZipBusy] = useState(false);
  const [zipProgress, setZipProgress] = useState<{ done: number; total: number; label: string } | null>(
    null,
  );
  const [showSchema, setShowSchema] = useState(false);
  const [copiedSchema, setCopiedSchema] = useState(false);

  const handleSqlExport = async () => {
    setSqlBusy(true);
    try {
      const res = await downloadFullDatabaseSqlBackup();
      toast.success(
        `تم تصدير ملف SQL الكامل (${res.fileName}) — ${res.exportedTables} جدول و${res.totalRows} سجل بدون أي مفاتيح سرية`,
      );
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "تعذر تصدير ملف SQL الكامل");
    } finally {
      setSqlBusy(false);
    }
  };

  const handleMediaZipExport = async () => {
    setZipBusy(true);
    setZipProgress({ done: 0, total: 1, label: "جاري جرد حاوية store-media…" });
    try {
      const res = await downloadUnifiedMediaZipBackup((p) => setZipProgress(p));
      toast.success(
        `تم تنزيل أرشيف الوسائط (${res.fileName}) متضمناً ${res.downloadedFiles} ملفاً + فهرس manifest.csv`,
      );
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "تعذر تجهيز أرشيف الوسائط ZIP");
    } finally {
      setZipBusy(false);
      setTimeout(() => setZipProgress(null), 2500);
    }
  };

  const handleCopySqlSchema = async () => {
    try {
      await navigator.clipboard.writeText(GREENFIELD_DAM_MIGRATION_SQL);
      setCopiedSchema(true);
      toast.success("تم نسخ سكريبت الترحيل النظيف (PostgreSQL DDL)");
      setTimeout(() => setCopiedSchema(false), 2000);
    } catch {
      toast.error("تعذر النسخ إلى الحافظة");
    }
  };

  const handleDownloadSqlSchema = () => {
    const blob = new Blob([`\uFEFF${GREENFIELD_DAM_MIGRATION_SQL}`], {
      type: "application/sql;charset=utf-8;",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "greenfield-dam-schema.sql";
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 5000);
    toast.success("تم تنزيل ملف greenfield-dam-schema.sql");
  };

  const zipPercent =
    zipProgress && zipProgress.total > 0
      ? Math.min(100, Math.round((zipProgress.done / zipProgress.total) * 100))
      : 0;

  return (
    <section className="space-y-4 rounded-2xl border border-border bg-card p-5 shadow-soft">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="flex items-center gap-2 text-base font-extrabold text-foreground">
            <ShieldCheck className="h-5 w-5 text-primary" />
            النسخ الاحتياطي الشامل للبيانات والوسائط (SQL + Media ZIP)
          </h2>
          <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
            تصدير كامل ومرتب طوبولوجياً حسب المفاتيح الأجنبية مع استبعاد الأسرار، وأرشيف صور
            مفهرس بـ <span dir="ltr" className="font-mono font-bold">store-media</span> مع فهرس{" "}
            <span dir="ltr" className="font-mono font-bold">manifest.csv</span> (UTF-8 BOM).
          </p>
        </div>
        <button
          type="button"
          onClick={() => setShowSchema((s) => !s)}
          className="inline-flex items-center gap-1.5 rounded-xl border border-border bg-background px-3 py-1.5 text-xs font-bold text-foreground transition hover:border-primary/50"
        >
          <Code2 className="h-3.5 w-3.5 text-primary" />
          <span>{showSchema ? "إخفاء سكريبت SQL للـ DAM" : "عرض سكريبت ترحيل DAM"}</span>
        </button>
      </div>

      <div className="grid gap-3 md:grid-cols-2">
        {/* بطاقة تصدير قاعدة البيانات SQL الكامل */}
        <div className="flex flex-col justify-between gap-3 rounded-xl border border-border bg-background p-4">
          <div className="space-y-1">
            <p className="flex items-center gap-2 text-sm font-extrabold text-foreground">
              <Database className="h-4 w-4 text-primary" />
              تصدير قاعدة البيانات الكامل (Full SQL Dump)
            </p>
            <p className="text-xs leading-relaxed text-muted-foreground">
              ملف <span dir="ltr" className="font-mono">.sql</span> واحد شامل للبنية (DDL +
              Sequences + Triggers) وأوامر INSERT مرتبة حسب الـ Foreign Keys ومزامنة تسلسل{" "}
              <span dir="ltr" className="font-mono">PR-XXXX</span> مع استبعاد كامل للمفاتيح السرية.
            </p>
          </div>
          <button
            type="button"
            disabled={sqlBusy || zipBusy}
            onClick={() => void handleSqlExport()}
            className="inline-flex w-fit items-center gap-2 rounded-xl gradient-gold px-4 py-2 text-xs font-extrabold text-primary-foreground shadow-xs transition hover:opacity-95 disabled:opacity-60"
          >
            {sqlBusy ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Download className="h-4 w-4" />
            )}
            <span>{sqlBusy ? "جاري بناء ملف SQL…" : "تصدير قاعدة البيانات (.sql)"}</span>
          </button>
        </div>

        {/* بطاقة تصدير أرشيف الصور الكامل بضغطة زر */}
        <div className="flex flex-col justify-between gap-3 rounded-xl border border-border bg-background p-4">
          <div className="space-y-1">
            <p className="flex items-center gap-2 text-sm font-extrabold text-foreground">
              <FolderArchive className="h-4 w-4 text-primary" />
              تحميل أرشيف الوسائط الكامل (One-Click ZIP)
            </p>
            <p className="text-xs leading-relaxed text-muted-foreground">
              أرشيف <span dir="ltr" className="font-mono">store-media-backup-YYYY-MM-DD.zip</span>{" "}
              مرتب في 4 مجلدات (<span dir="ltr" className="font-mono">products/ categories/ brands/ banners/</span>) مع ملف{" "}
              <span dir="ltr" className="font-mono">manifest.csv</span> جاهز لـ Excel بالعربية.
            </p>
          </div>
          <div className="space-y-2">
            <button
              type="button"
              disabled={zipBusy || sqlBusy}
              onClick={() => void handleMediaZipExport()}
              className="inline-flex w-fit items-center gap-2 rounded-xl border border-primary bg-primary/10 px-4 py-2 text-xs font-extrabold text-primary transition hover:bg-primary/15 disabled:opacity-60"
            >
              {zipBusy ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <FolderArchive className="h-4 w-4" />
              )}
              <span>{zipBusy ? "جاري تجميع الأرشيف…" : "تحميل أرشيف الصور (ZIP + CSV)"}</span>
            </button>
            {zipProgress && (
              <div className="space-y-1">
                <p className="text-[11px] font-bold text-muted-foreground">{zipProgress.label}</p>
                <div className="h-1.5 overflow-hidden rounded-full bg-muted">
                  <div
                    className="h-full gradient-gold transition-all"
                    style={{ width: `${zipPercent}%` }}
                  />
                </div>
              </div>
            )}
          </div>
        </div>
      </div>

      {showSchema && (
        <div className="space-y-2 rounded-xl border border-border bg-secondary/30 p-3.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs font-extrabold text-foreground">
              سكريبت ترحيل PostgreSQL النظيف (Sequence PR-1001 + Trigger + media_assets)
            </p>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => void handleCopySqlSchema()}
                className="inline-flex items-center gap-1 rounded-lg border border-border bg-card px-2.5 py-1 text-[11px] font-bold text-foreground hover:border-primary/50"
              >
                {copiedSchema ? <Check className="h-3.5 w-3.5 text-emerald-600" /> : <Copy className="h-3.5 w-3.5" />}
                {copiedSchema ? "تم النسخ" : "نسخ SQL"}
              </button>
              <button
                type="button"
                onClick={handleDownloadSqlSchema}
                className="inline-flex items-center gap-1 rounded-lg border border-border bg-card px-2.5 py-1 text-[11px] font-bold text-primary hover:border-primary/50"
              >
                <Download className="h-3.5 w-3.5" />
                تنزيل .sql
              </button>
            </div>
          </div>
          <pre
            dir="ltr"
            className="max-h-64 overflow-auto rounded-lg border border-border bg-card p-3 font-mono text-[11px] leading-relaxed text-foreground"
          >
            {GREENFIELD_DAM_MIGRATION_SQL}
          </pre>
        </div>
      )}
    </section>
  );
}
