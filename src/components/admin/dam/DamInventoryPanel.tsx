import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import {
  CheckCircle2,
  Database,
  ExternalLink,
  RefreshCw,
  ShieldAlert,
  Trash2,
} from "lucide-react";
import { toast } from "sonner";
import { showConfirm } from "@/components/admin/ConfirmModal";
import { deleteDamAssetSafe, fetchDamInventory } from "@/lib/dam/server.functions";

function formatSize(bytes: number): string {
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  if (bytes >= 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${bytes} B`;
}

const ENTITY_LABELS: Record<"product" | "category" | "brand" | "banner", string> = {
  product: "المنتجات",
  category: "الأقسام",
  brand: "الماركات",
  banner: "البانرات",
};

/**
 * لوحة جرد جدول `media_assets` المركزي (Single Source of Truth)
 * مع أرقام جدولية محاذاة وحماية حذف عرضي تطلب تأكيداً صريحاً عند ارتباط الملف بكيان نشط.
 */
export function DamInventoryPanel() {
  const qc = useQueryClient();
  const loadInventory = useServerFn(fetchDamInventory);
  const safeDelete = useServerFn(deleteDamAssetSafe);
  const [deletingPath, setDeletingPath] = useState<string | null>(null);

  const { data, isLoading, isFetching, refetch } = useQuery({
    queryKey: ["admin", "dam-inventory"],
    queryFn: () => loadInventory(),
    staleTime: 30_000,
  });

  const handleSafeDelete = async (storagePath: string, fileName: string) => {
    setDeletingPath(storagePath);
    try {
      const firstTry = await safeDelete({
        data: { storagePath, explicitConfirm: false },
      });

      if (firstTry.blockedByActiveReference) {
        const confirmed = await showConfirm({
          title: "تحذير: حماية ضد الحذف العرضي",
          message: `الملف المفهرس (${fileName}) مرتبط حالياً بمنتج أو كيان نشط في المتجر. هل تريد تأكيد حذفه نهائياً من حاوية store-media ومن جدول media_assets؟`,
          confirmText: "نعم، تأكيد الحذف النهائي",
          isDanger: true,
        });
        if (!confirmed) return;

        const forced = await safeDelete({
          data: { storagePath, explicitConfirm: true },
        });
        if (forced.deleted) {
          toast.success("تم حذف الملف والسجل المرجعي بعد التأكيد الصريح");
          await qc.invalidateQueries({ queryKey: ["admin", "dam-inventory"] });
        }
        return;
      }

      if (firstTry.deleted) {
        toast.success("تم حذف الملف غير المرتبط بنجاح");
        await qc.invalidateQueries({ queryKey: ["admin", "dam-inventory"] });
      }
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "تعذر حذف الملف");
    } finally {
      setDeletingPath(null);
    }
  };

  return (
    <section className="space-y-4 rounded-2xl border border-border bg-card p-5 shadow-soft">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="flex items-center gap-2 text-base font-extrabold text-foreground">
            <Database className="h-5 w-5 text-primary" />
            سجل الوسائط المركزي (<span dir="ltr" className="font-mono">media_assets</span>)
          </h2>
          <p className="mt-0.5 text-xs text-muted-foreground">
            المصدر الوحيد للحقيقة لملفات حاوية <span dir="ltr" className="font-mono">store-media</span>{" "}
            مع فهرسة <span dir="ltr" className="font-mono">PR-XXXX</span> وحماية ضد الحذف العرضي.
          </p>
        </div>
        <button
          type="button"
          onClick={() => void refetch()}
          disabled={isFetching}
          className="inline-flex items-center gap-1.5 rounded-xl border border-border bg-background px-3 py-1.5 text-xs font-bold text-foreground hover:border-primary/50 disabled:opacity-50"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${isFetching ? "animate-spin" : ""}`} />
          تحديث الجرد
        </button>
      </div>

      {isLoading ? (
        <p className="py-4 text-xs text-muted-foreground">جاري قراءة سجل media_assets…</p>
      ) : !data?.schemaReady ? (
        <div className="flex items-start gap-2.5 rounded-xl border border-amber-500/35 bg-amber-500/10 p-3.5 text-xs text-amber-800 dark:text-amber-200">
          <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" />
          <div className="space-y-1">
            <p className="font-extrabold">جدول media_assets جاهز للترحيل في قاعدة البيانات</p>
            <p className="leading-relaxed">
              محرك المعالجة الذري (Sharp WebP 82% + التسمية المفهرسة) مفعّل حالياً على حاوية{" "}
              <span dir="ltr" className="font-mono">store-media</span>. نفّذ سكريبت الترحيل النظيف
              من صفحة «إدارة البيانات» لتفعيل جدول <span dir="ltr" className="font-mono">media_assets</span>{" "}
              وقفل تسلسل <span dir="ltr" className="font-mono">PR-1001</span> على مستوى PostgreSQL.
            </p>
          </div>
        </div>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <div className="rounded-xl border border-border bg-background p-3">
              <p className="text-[11px] text-muted-foreground">إجمالي الأصول المفهرسة</p>
              <p className="mt-1 font-mono text-lg font-extrabold tabular-nums text-foreground">
                {data.totalAssets}
              </p>
            </div>
            <div className="rounded-xl border border-border bg-background p-3">
              <p className="text-[11px] text-muted-foreground">نسبة التوثيق (is_verified)</p>
              <p className="mt-1 font-mono text-lg font-extrabold tabular-nums text-emerald-600 dark:text-emerald-400">
                {data.totalAssets > 0
                  ? `${Math.round((data.verifiedAssets / data.totalAssets) * 100)}%`
                  : "100%"}
              </p>
            </div>
            <div className="rounded-xl border border-border bg-background p-3">
              <p className="text-[11px] text-muted-foreground">إجمالي الحجم المضغوط</p>
              <p dir="ltr" className="mt-1 font-mono text-lg font-extrabold tabular-nums text-foreground">
                {formatSize(data.totalBytes)}
              </p>
            </div>
            <div className="rounded-xl border border-border bg-background p-3">
              <p className="text-[11px] text-muted-foreground">توزيع المجلدات</p>
              <p className="mt-1 text-[11px] font-bold tabular-nums text-foreground">
                منتجات {data.byEntity.product} • أقسام {data.byEntity.category} • ماركات{" "}
                {data.byEntity.brand} • بانرات {data.byEntity.banner}
              </p>
            </div>
          </div>

          {data.recentAssets.length === 0 ? (
            <p className="rounded-xl border border-dashed border-border p-6 text-center text-xs text-muted-foreground">
              لا توجد أصول مسجلة في <span dir="ltr" className="font-mono">media_assets</span> بعد —
              ستظهر كل صورة فور رفعها بأبعادها ورابطها العام.
            </p>
          ) : (
            <div className="overflow-x-auto rounded-xl border border-border">
              <table className="w-full text-start text-xs">
                <thead className="border-b border-border bg-secondary/40 text-muted-foreground">
                  <tr>
                    <th className="p-2.5 text-start font-bold">اسم الملف المفهرس</th>
                    <th className="p-2.5 text-start font-bold">الكيان / SKU</th>
                    <th className="p-2.5 text-start font-bold">الأبعاد</th>
                    <th className="p-2.5 text-start font-bold">الحجم</th>
                    <th className="p-2.5 text-start font-bold">الحالة</th>
                    <th className="p-2.5 text-end font-bold">إجراءات</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/60">
                  {data.recentAssets.map((asset) => (
                    <tr key={asset.id} className="hover:bg-secondary/25">
                      <td className="p-2.5">
                        <span dir="ltr" className="block font-mono text-[11px] font-bold text-foreground">
                          {asset.file_name}
                        </span>
                        <span className="text-[10px] text-muted-foreground">
                          الأصل: {asset.original_filename} (.{asset.original_extension})
                        </span>
                      </td>
                      <td className="p-2.5">
                        <span className="font-bold text-foreground">
                          {ENTITY_LABELS[asset.entity_type]}
                        </span>
                        {asset.sku_code && (
                          <span dir="ltr" className="block font-mono text-[10px] text-primary">
                            {asset.sku_code}
                            {asset.variant_value ? ` • ${asset.variant_value}` : ""}
                          </span>
                        )}
                      </td>
                      <td dir="ltr" className="p-2.5 font-mono text-[11px] tabular-nums">
                        {asset.width_px} × {asset.height_px}
                      </td>
                      <td dir="ltr" className="p-2.5 font-mono text-[11px] tabular-nums">
                        {formatSize(asset.file_size_bytes)}
                      </td>
                      <td className="p-2.5">
                        <span className="inline-flex items-center gap-1 rounded-md bg-emerald-500/12 px-2 py-0.5 text-[10px] font-bold text-emerald-700 dark:text-emerald-300">
                          <CheckCircle2 className="h-3 w-3" />
                          {asset.is_verified ? "موثّق" : "قيد التحقق"}
                        </span>
                      </td>
                      <td className="p-2.5 text-end">
                        <div className="inline-flex items-center gap-1.5">
                          <a
                            href={asset.public_url}
                            target="_blank"
                            rel="noreferrer"
                            aria-label={`فتح ${asset.file_name}`}
                            className="rounded-lg border border-border p-1.5 text-primary hover:bg-secondary"
                          >
                            <ExternalLink className="h-3.5 w-3.5" />
                          </a>
                          <button
                            type="button"
                            disabled={deletingPath === asset.storage_path}
                            onClick={() => void handleSafeDelete(asset.storage_path, asset.file_name)}
                            aria-label={`حذف ${asset.file_name}`}
                            className="rounded-lg bg-destructive/10 p-1.5 text-destructive hover:bg-destructive/20 disabled:opacity-50"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}
    </section>
  );
}
