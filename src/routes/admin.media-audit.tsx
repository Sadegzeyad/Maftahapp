import { useRef, useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { showConfirm } from "@/components/admin/ConfirmModal";
import { fetchMediaAudit, deleteOrphanImages, syncPublicMedia } from "@/lib/admin/media-audit.functions";
import { DamInventoryPanel } from "@/components/admin/dam/DamInventoryPanel";
import { Button } from "@/components/ui/button";

export const Route = createFileRoute("/admin/media-audit")({
  head: () => ({ meta: [{ title: "صحة الصور والتخزين | لوحة التحكم" }, { name: "robots", content: "noindex" }] }),
  component: MediaAuditPage,
});

const kb = (b: number) => (b > 1048576 ? `${(b / 1048576).toFixed(1)} م.ب` : `${Math.round(b / 1024)} ك.ب`);

function MediaAuditPage() {
  const qc = useQueryClient();
  const run = useServerFn(fetchMediaAudit);
  const del = useServerFn(deleteOrphanImages);
  const [busy, setBusy] = useState(false);
  const sync = useServerFn(syncPublicMedia);
  const [syncing, setSyncing] = useState(false);
  const [syncProgress, setSyncProgress] = useState<{ copied: number; failed: number; remaining: number } | null>(null);
  const stopSyncRef = useRef(false);

  const runSync = async () => {
    setSyncing(true);
    stopSyncRef.current = false;
    let totalCopied = 0;
    let totalFailed = 0;
    let lastRemaining = 0;
    let transientErrors = 0;
    try {
      for (let round = 0; round < 200; round++) {
        if (stopSyncRef.current) break;
        try {
          const r = await sync();
          transientErrors = 0;
          totalCopied += r.copied;
          totalFailed += r.failed;
          lastRemaining = r.remaining;
          setSyncProgress({ copied: totalCopied, failed: totalFailed, remaining: r.remaining });
          if (r.remaining === 0 || (r.copied === 0 && r.failed === 0)) break;
        } catch (err) {
          transientErrors += 1;
          if (transientErrors >= 3) throw err;
          await new Promise((res) => setTimeout(res, transientErrors * 1500));
        }
      }
      await qc.invalidateQueries({ queryKey: ["admin", "media-audit"] });
      toast.success(
        stopSyncRef.current
          ? `تم الإيقاف المؤقت بعد نسخ ${totalCopied} صورة (المتبقي ${lastRemaining}).`
          : `اكتمل نسخ ${totalCopied} صورة للعرض السريع${totalFailed ? `، وتعذّر ${totalFailed}` : ""}${lastRemaining > 0 ? `، وبقي ${lastRemaining}` : ""}. لم يُحذف شيء.`,
      );
    } catch {
      toast.error(`تعذّر إكمال النسخ بعد نسخ ${totalCopied} صورة`);
    } finally {
      setSyncing(false);
    }
  };
  const { data, isLoading, refetch, isFetching } = useQuery({ queryKey: ["admin", "media-audit"], queryFn: () => run(), staleTime: 60_000 });

  const download = () => {
    if (!data) return;
    const blob = new Blob([data.orphans.map((o) => `${o.path},${o.size}`).join("\n")], { type: "text/csv" });
    const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = "orphan-images.csv"; a.click();
  };
  const purge = async () => {
    if (!data?.orphans.length) return;
    const ok = await showConfirm({
      title: "حذف الصور غير المرتبطة",
      message: `حذف ${data.orphans.length} ملفاً غير مرتبط بأي منتج ومضى على رفعه أكثر من 24 ساعة؟ سيُعاد الفحص قبل الحذف من المخزنين ولن يُحذف أي ملف مستخدم.`,
      confirmText: "حذف الملفات",
      isDanger: true,
    });
    if (!ok) return;
    setBusy(true);
    try {
      let total = 0;
      const paths = data.orphans.map((o) => o.path);
      for (let i = 0; i < paths.length; i += 500) total += (await del({ data: { paths: paths.slice(i, i + 500) } })).deleted;
      toast.success(`حُذف ${total} ملفاً من المخزنين العام والاحتياطي`);
      qc.invalidateQueries({ queryKey: ["admin", "media-audit"] });
    } catch { toast.error("تعذّر الحذف"); } finally { setBusy(false); }
  };

  if (isLoading || !data) return <p className="p-6 text-muted-foreground">جارٍ فحص الصور والتخزين…</p>;
  const health = data.productImageEntries ? (100 * (data.productImageEntries - data.missing.length)) / data.productImageEntries : 100;
  const stats = [
    ["المنتجات", data.productCount], ["روابط صور المنتجات", data.productImageEntries],
    ["ملفات المجلد الرئيسي", data.productsFolder], ["ملفات المصغرات القديمة", data.thumbsFolder],
    ["صور مفقودة", data.missing.length], ["منتجات بلا صورة تعمل", data.productsWithoutWorkingImage],
    ["ملفات غير مرتبطة (+24 ساعة)", data.orphanCount], ["مساحة قابلة للتوفير", kb(data.orphanBytes)],
    ["سلامة الصور", `${health.toFixed(2)}%`],
  ];
  return (
    <div className="space-y-6 p-4" dir="rtl">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-xl font-bold">صحة الصور والتخزين</h1>
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="outline" onClick={() => refetch()} disabled={isFetching || syncing}>{isFetching ? "جارٍ الفحص…" : "إعادة الفحص"}</Button>
          <Button variant="outline" onClick={runSync} disabled={syncing}>{syncing ? "جارٍ النسخ التلقائي…" : "نسخ كل الصور الناقصة للعرض السريع"}</Button>
          {syncing && (
            <Button variant="destructive" size="sm" onClick={() => { stopSyncRef.current = true; }}>
              إيقاف مؤقت
            </Button>
          )}
        </div>
      </div>
      {syncProgress && (
        <div className="rounded-xl border border-primary/30 bg-primary/5 p-3 text-xs font-medium">
          تقدم النسخ إلى المخزن العام (store-media): تم نسخ <strong>{syncProgress.copied}</strong>
          {syncProgress.failed > 0 ? ` — تعذّر ${syncProgress.failed}` : ""} — المتبقي{" "}
          <strong>{syncProgress.remaining}</strong>
        </div>
      )}
      <DamInventoryPanel />
      <div className="grid grid-cols-2 gap-3 md:grid-cols-3">
        {stats.map(([l, v]) => (
          <div key={String(l)} className="rounded-xl border bg-card p-3"><p className="text-xs text-muted-foreground">{l}</p><p className="text-lg font-bold">{v}</p></div>
        ))}
      </div>
      <section className="rounded-xl border bg-card p-3">
        <h2 className="mb-2 font-semibold">صور مفقودة ({data.missing.length})</h2>
        {data.missing.length === 0 ? <p className="text-sm text-muted-foreground">لا توجد صور مفقودة.</p> : (
          <ul className="space-y-1 text-sm">{data.missing.map((m) => (
            <li key={m.path} className="flex flex-wrap justify-between gap-2 border-b py-1">
              <span>{m.name}</span>
              <Link to="/admin/products" className="text-primary underline">استبدال الصورة</Link>
            </li>))}</ul>
        )}
      </section>
      <section className="rounded-xl border bg-card p-3">
        <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="font-semibold">ملفات غير مرتبطة ({data.orphanCount})</h2>
            <p className="text-xs text-muted-foreground">
              تشمل الفحص الكامل لجميع الجداول والألوان والعلامة المائية مع فترة سماح إلزامية 24 ساعة لحماية الصور المرفوعة حديثاً.
            </p>
          </div>
          <div className="flex gap-2">
            <Button size="sm" variant="outline" onClick={download}>تنزيل القائمة</Button>
            <Button size="sm" variant="destructive" onClick={purge} disabled={busy || !data.orphanCount}>{busy ? "جارٍ الحذف…" : "حذف آمن"}</Button>
          </div>
        </div>
        <ul className="max-h-72 overflow-auto text-xs text-muted-foreground">{data.orphans.slice(0, 200).map((o) => <li key={o.path}>{o.path}</li>)}</ul>
      </section>
    </div>
  );
}
