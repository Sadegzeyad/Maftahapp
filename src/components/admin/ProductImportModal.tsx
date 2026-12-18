import { useState, useRef } from "react";
import { useQueryClient } from "@tanstack/react-query";
import {
  Upload,
  Download,
  FileSpreadsheet,
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  Lock,
  X,
  HelpCircle,
} from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { slugify, type Product } from "@/lib/store";
import { uploadImage } from "@/lib/admin";
import { runPool } from "@/lib/backup-helpers";
import {
  parseBulkSpreadsheetFile,
  runDryRunBulkImportValidation,
  type DryRunValidatedRow,
  type DryRunValidationReport,
} from "@/lib/dam/bulk-import";
import { previewNextSkuCode } from "@/lib/dam/naming";

interface ProductImportModalProps {
  isOpen: boolean;
  onClose: () => void;
  products: Product[];
  categories: Array<{ id: string; name: string; slug?: string | null; code?: string | null }>;
  costs: Record<string, { cost_price: number; supplier_id?: string | undefined }>;
  saveProductCosts: (
    costs: Record<
      string,
      { product_id: string; cost_price: number; supplier_id?: string | undefined; updated_at?: string }
    >,
  ) => Promise<void>;
  onSuccess: () => Promise<void>;
}

export function ProductImportModal({
  isOpen,
  onClose,
  products,
  categories,
  costs,
  saveProductCosts,
  onSuccess,
}: ProductImportModalProps) {
  const qc = useQueryClient();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [report, setReport] = useState<DryRunValidationReport | null>(null);
  const [skipInvalidRows, setSkipInvalidRows] = useState(false);
  const [parsing, setParsing] = useState(false);
  const [importing, setImporting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [importProgress, setImportProgress] = useState<string | null>(null);

  if (!isOpen) return null;

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const selectedFile = e.target.files?.[0];
    if (!selectedFile) return;

    setFile(selectedFile);
    setParsing(true);
    setErrorMsg(null);
    setSkipInvalidRows(false);

    try {
      const rawRows = await parseBulkSpreadsheetFile(selectedFile);
      if (rawRows.length <= 1) {
        throw new Error("الملف فارغ أو لا يحتوي على صفوف بيانات بعد الترويسة");
      }

      const dryRun = runDryRunBulkImportValidation({
        rawRows,
        existingProducts: products,
        categories,
        existingCosts: costs,
      });

      if (dryRun.rows.length === 0) {
        throw new Error("لم يتم العثور على أي صفوف بيانات في الملف");
      }

      setReport(dryRun);
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : "فشل قراءة الملف");
      setReport(null);
    } finally {
      setParsing(false);
    }
  };

  const validRows: DryRunValidatedRow[] = (report?.rows ?? []).filter((r) => r.status !== "error");
  const hasErrors = (report?.summary.errorRows ?? 0) > 0;
  const canConfirmImport =
    Boolean(report?.canApply) && validRows.length > 0 && (!hasErrors || skipInvalidRows);

  const handleApplyImport = async () => {
    if (!canConfirmImport || validRows.length === 0) return;
    setImporting(true);
    setImportProgress(`جاري تجهيز الصور والبيانات (0/${validRows.length})…`);
    let successful = 0;
    let failedRows = 0;
    let failedImages = 0;

    const downloadAndConvertImage = async (url: string, name: string): Promise<File | null> => {
      try {
        const response = await fetch(url);
        if (!response.ok) throw new Error("Failed to fetch");
        const blob = await response.blob();
        return new File([blob], name, { type: blob.type });
      } catch {
        return null;
      }
    };

    try {
      let processedMedia = 0;
      const resolvedImages = await runPool(validRows, 5, async (row) => {
        let images: string[] = [];
        if (row.imageUrl) {
          if (row.imageUrl.startsWith("http")) {
            const downloaded = await downloadAndConvertImage(
              row.imageUrl,
              `${row.skuCode || row.name}.jpg`,
            );
            if (downloaded) {
              const uploadedPath = await uploadImage(downloaded);
              if (uploadedPath) images = [uploadedPath];
              else failedImages += 1;
            } else {
              failedImages += 1;
            }
          } else {
            images = [row.imageUrl];
          }
        }
        processedMedia += 1;
        if (processedMedia % 5 === 0 || processedMedia === validRows.length) {
          setImportProgress(`تجهيز الوسائط (${processedMedia}/${validRows.length})…`);
        }
        return images;
      });

      const updateItems: { row: DryRunValidatedRow; images: string[] }[] = [];
      const createItems: { row: DryRunValidatedRow; images: string[] }[] = [];
      validRows.forEach((row, idx) => {
        const images = resolvedImages[idx] ?? [];
        if (row.status === "update" && row.id) updateItems.push({ row, images });
        else createItems.push({ row, images });
      });

      const costUpdates: { id: string; cost_price: number }[] = [];

      // تحديث المنتجات الموجودة مع الحفاظ التام على PR-XXXX وعدم إرسال sku للتغيير
      if (updateItems.length > 0) {
        setImportProgress(`تحديث ${updateItems.length} منتج حالي (مع الحفاظ على PR-XXXX)…`);
        await runPool(updateItems, 6, async ({ row, images }) => {
          const updateData: Record<string, unknown> = {
            name: row.name,
            price: row.price,
            discount_price: row.discountPrice,
            stock: row.stock,
            status: row.active,
            updated_at: new Date().toISOString(),
            ...(row.description ? { description: row.description } : {}),
            ...(row.categoryId ? { category_id: row.categoryId } : {}),
          };
          if (images.length > 0) updateData["images"] = images;

          const { error } = await supabase
            .from("products")
            .update(updateData as never)
            .eq("id", row.id!);
          if (error) {
            failedRows += 1;
          } else {
            successful += 1;
            costUpdates.push({ id: row.id!, cost_price: row.costPrice });
          }
        });
      }

      // إضافة المنتجات الجديدة مع توليد PR-XXXX متسلسل لمن لم يُحدد له SKU
      if (createItems.length > 0) {
        const nowIso = new Date().toISOString();
        const usedSkus = products.map((p) => p.sku);
        const CREATE_BATCH = 100;
        for (let i = 0; i < createItems.length; i += CREATE_BATCH) {
          const batch = createItems.slice(i, i + CREATE_BATCH);
          setImportProgress(
            `إضافة المنتجات الجديدة (${Math.min(i + CREATE_BATCH, createItems.length)}/${createItems.length})…`,
          );
          const payloads = batch.map(({ row, images }) => {
            const assignedSku = row.skuCode || previewNextSkuCode(usedSkus);
            usedSkus.push(assignedSku);
            return {
              name: row.name,
              slug: slugify(row.name) + "-" + Math.random().toString(36).slice(2, 6),
              sku: assignedSku,
              description: row.description,
              price: row.price,
              discount_price: row.discountPrice,
              stock: row.stock,
              status: row.active,
              images,
              category_id: row.categoryId || categories[0]?.id || null,
              created_at: nowIso,
              updated_at: nowIso,
            };
          });

          const { data: insertedRows, error } = await supabase
            .from("products")
            .insert(payloads as never)
            .select("id");

          if (!error && insertedRows) {
            successful += insertedRows.length;
            insertedRows.forEach((rec: { id: string }, idx) => {
              const source = batch[idx];
              if (rec.id && source) {
                costUpdates.push({ id: rec.id, cost_price: source.row.costPrice });
              }
            });
          } else {
            await runPool(payloads, 5, async (payload, idx) => {
              const res = await supabase
                .from("products")
                .insert(payload as never)
                .select("id")
                .single();
              if (res.error || !res.data) {
                failedRows += 1;
              } else {
                successful += 1;
                const source = batch[idx];
                if (source) {
                  costUpdates.push({ id: res.data.id, cost_price: source.row.costPrice });
                }
              }
            });
          }
        }
      }

      if (costUpdates.length > 0) {
        const updatedCosts: Record<
          string,
          { product_id: string; cost_price: number; supplier_id?: string | undefined; updated_at?: string }
        > = Object.fromEntries(
          Object.entries(costs).map(([id, c]) => [id, { product_id: id, ...c }]),
        );
        const nowIso = new Date().toISOString();
        for (const item of costUpdates) {
          updatedCosts[item.id] = {
            product_id: item.id,
            cost_price: item.cost_price,
            supplier_id: costs[item.id]?.supplier_id,
            updated_at: nowIso,
          };
        }
        await saveProductCosts(updatedCosts);
      }

      await qc.invalidateQueries({ queryKey: ["admin", "products"] });
      await onSuccess();

      let message = `تم استيراد ${successful} منتج بنجاح.`;
      if (failedRows > 0) message += ` (تعذر حفظ ${failedRows} منتج).`;
      if (failedImages > 0) message += ` (فشل تحميل ${failedImages} صورة).`;
      if (successful > 0) toast.success(message);
      else toast.error(message);
      onClose();
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "حدث خطأ أثناء الاستيراد");
    } finally {
      setImporting(false);
      setImportProgress(null);
    }
  };

  const downloadSampleCsv = () => {
    const headers = [
      "المعرف",
      "رمز SKU",
      "اسم المنتج",
      "الوصف",
      "سعر البيع",
      "سعر الخصم",
      "سعر التكلفة",
      "الكمية في المخزون",
      "القسم",
      "رابط الصورة",
      "الحالة",
    ];
    const sampleRows = [
      [
        "",
        "PR-1001",
        `"سيروم فيتامين سي للوجه 30 مل"`,
        `"سيروم تفتيح ونضارة طبيعي غني بمضادات الأكسدة"`,
        "4500",
        "3900",
        "2500",
        "25",
        categories[0]?.name || "العناية بالبشرة",
        "",
        "نشط",
      ],
      [
        "",
        "",
        `"أحمر شفاه مات مخملي رقم 05"`,
        `"لون ثابت ومقاوم للماء يدوم طويلاً (يُولد PR-XXXX تلقائياً)"`,
        "2800",
        "",
        "1400",
        "15",
        categories[1]?.name || categories[0]?.name || "المكياج",
        "",
        "نشط",
      ],
    ];

    const content =
      "\uFEFF" + [headers.join(","), ...sampleRows.map((r) => r.join(","))].join("\r\n");
    const blob = new Blob([content], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "smart-products-import-template.csv";
    a.click();
    URL.revokeObjectURL(url);
    toast.success("تم تنزيل نموذج الاستيراد الذكي بترميز UTF-8 BOM");
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="bulk-import-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm"
    >
      <div className="relative flex max-h-[90vh] w-full max-w-4xl flex-col overflow-hidden rounded-3xl border border-border bg-card shadow-2xl">
        {/* رأس النافذة */}
        <div className="flex items-center justify-between border-b border-border/80 px-6 py-4">
          <div className="flex items-center gap-3">
            <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-primary/10 text-primary">
              <FileSpreadsheet className="h-5 w-5" />
            </span>
            <div>
              <h2 id="bulk-import-title" className="text-base font-extrabold text-foreground sm:text-lg">
                الاستيراد الذكي للمنتجات (CSV / Excel + Dry-Run)
              </h2>
              <p className="text-xs text-muted-foreground">
                فحص مسبق للأخطاء وتكرار SKU وأكواد الأقسام مع تصحيح UTF-8 BOM والحفاظ على PR-XXXX
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="إغلاق نافذة الاستيراد"
            className="rounded-xl p-2 text-muted-foreground transition hover:bg-muted hover:text-foreground"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* المحتوى */}
        <div className="flex-1 space-y-5 overflow-y-auto p-6">
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-primary/20 bg-primary/5 p-4">
            <div className="flex items-center gap-2 text-xs font-semibold text-foreground">
              <HelpCircle className="h-4 w-4 shrink-0 text-primary" />
              <span>
                يدعم ملفات <span dir="ltr" className="font-mono">.csv</span> (مع تصحيح UTF-8 BOM
                للعربية) وملفات <span dir="ltr" className="font-mono">.xlsx</span> مباشرة.
              </span>
            </div>
            <button
              type="button"
              onClick={downloadSampleCsv}
              className="flex items-center gap-1.5 rounded-xl border border-primary/30 bg-card px-3 py-1.5 text-xs font-bold text-primary shadow-sm hover:bg-muted"
            >
              <Download className="h-3.5 w-3.5" /> تحميل نموذج UTF-8 BOM الجاهز
            </button>
          </div>

          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="group flex w-full cursor-pointer flex-col items-center justify-center rounded-2xl border-2 border-dashed border-border bg-muted/30 p-7 text-center transition hover:border-primary/60 hover:bg-muted/50"
          >
            <input
              ref={fileInputRef}
              type="file"
              accept=".csv,.xlsx,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
              onChange={handleFileChange}
              className="hidden"
            />
            <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-primary/10 text-primary transition group-hover:scale-105">
              <Upload className="h-6 w-6" />
            </div>
            <p className="mt-3 text-sm font-extrabold text-foreground">
              {file ? file.name : "اضغط لاختيار ملف CSV أو Excel (.xlsx) للفحص المسبق"}
            </p>
            <p className="mt-1 text-xs text-muted-foreground">
              لن يُحفظ أي سجل قبل اجتياز مرحلة الفحص المسبق (Dry-Run Validation) وموافقتك
            </p>
          </button>

          {parsing && (
            <div className="flex items-center justify-center gap-2 py-4 text-xs font-bold text-primary">
              <div className="h-4 w-4 animate-spin rounded-full border-2 border-current border-t-transparent" />
              <span>جاري تحليل الملف وإجراء الفحص المسبق (Dry-Run)…</span>
            </div>
          )}

          {errorMsg && (
            <div className="flex items-center gap-2 rounded-xl border border-rose-500/30 bg-rose-500/10 p-3 text-xs font-bold text-rose-600 dark:text-rose-400">
              <AlertCircle className="h-4 w-4 shrink-0" />
              <span>{errorMsg}</span>
            </div>
          )}

          {/* نتائج الفحص المسبق Dry-Run */}
          {report && (
            <div className="space-y-3">
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-3">
                  <p className="text-[11px] font-bold text-emerald-700 dark:text-emerald-300">
                    إضافة جديدة
                  </p>
                  <p className="mt-0.5 font-mono text-lg font-extrabold tabular-nums text-emerald-700 dark:text-emerald-300">
                    {report.summary.validCreates}
                  </p>
                </div>
                <div className="rounded-xl border border-blue-500/30 bg-blue-500/10 p-3">
                  <p className="text-[11px] font-bold text-blue-700 dark:text-blue-300">
                    تحديث (ثبات PR-XXXX)
                  </p>
                  <p className="mt-0.5 font-mono text-lg font-extrabold tabular-nums text-blue-700 dark:text-blue-300">
                    {report.summary.validUpdates}
                  </p>
                </div>
                <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 p-3">
                  <p className="text-[11px] font-bold text-rose-700 dark:text-rose-300">
                    صفوف بها أخطاء
                  </p>
                  <p className="mt-0.5 font-mono text-lg font-extrabold tabular-nums text-rose-700 dark:text-rose-300">
                    {report.summary.errorRows}
                  </p>
                </div>
                <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-3">
                  <p className="text-[11px] font-bold text-amber-700 dark:text-amber-300">
                    تنبيهات ثبات/صيغة
                  </p>
                  <p className="mt-0.5 font-mono text-lg font-extrabold tabular-nums text-amber-700 dark:text-amber-300">
                    {report.summary.warningRows}
                  </p>
                </div>
              </div>

              {hasErrors && (
                <div className="space-y-2 rounded-xl border border-rose-500/35 bg-rose-500/10 p-3 text-xs text-rose-700 dark:text-rose-300">
                  <p className="flex items-center gap-1.5 font-extrabold">
                    <AlertTriangle className="h-4 w-4 shrink-0" />
                    رصد الفحص المسبق {report.summary.errorRows} صفاً غير صالح
                    {report.summary.duplicateSkuCount > 0
                      ? ` (تكرار SKU: ${report.summary.duplicateSkuCount})`
                      : ""}
                    {report.summary.missingCategoryCount > 0
                      ? ` (أقسام غير موجودة: ${report.summary.missingCategoryCount})`
                      : ""}
                  </p>
                  <label className="flex cursor-pointer items-center gap-2 font-bold">
                    <input
                      type="checkbox"
                      checked={skipInvalidRows}
                      onChange={(e) => setSkipInvalidRows(e.target.checked)}
                      className="h-4 w-4 accent-primary"
                    />
                    <span>
                      تخطي الصفوف الخاطئة ({report.summary.errorRows}) واستيراد الصفوف الصالحة فقط (
                      {validRows.length})
                    </span>
                  </label>
                </div>
              )}

              <div className="max-h-72 overflow-x-auto overflow-y-auto rounded-2xl border border-border">
                <table className="w-full text-start text-xs">
                  <thead className="sticky top-0 border-b border-border bg-muted font-bold text-muted-foreground">
                    <tr>
                      <th className="p-2.5 text-start">الصف</th>
                      <th className="p-2.5 text-start">الحالة</th>
                      <th className="p-2.5 text-start">SKU</th>
                      <th className="p-2.5 text-start">المنتج</th>
                      <th className="p-2.5 text-start">السعر / المخزون</th>
                      <th className="p-2.5 text-start">ملاحظات الفحص (Dry-Run)</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border/60">
                    {report.rows.slice(0, 80).map((row) => (
                      <tr
                        key={row.rowNumber}
                        className={row.status === "error" ? "bg-rose-500/5" : "hover:bg-muted/30"}
                      >
                        <td className="p-2.5 font-mono text-[11px] tabular-nums text-muted-foreground">
                          #{row.rowNumber}
                        </td>
                        <td className="p-2.5">
                          {row.status === "error" ? (
                            <span className="rounded-md bg-rose-500/15 px-2 py-0.5 text-[10px] font-bold text-rose-600 dark:text-rose-400">
                              خطأ
                            </span>
                          ) : row.status === "update" ? (
                            <span className="rounded-md bg-blue-500/15 px-2 py-0.5 text-[10px] font-bold text-blue-600 dark:text-blue-400">
                              تحديث
                            </span>
                          ) : (
                            <span className="rounded-md bg-emerald-500/15 px-2 py-0.5 text-[10px] font-bold text-emerald-600 dark:text-emerald-400">
                              جديد
                            </span>
                          )}
                        </td>
                        <td dir="ltr" className="p-2.5 font-mono text-[11px] tabular-nums">
                          <span className="inline-flex items-center gap-1">
                            {row.status === "update" && <Lock className="h-3 w-3 text-muted-foreground" />}
                            {row.skuCode || "تلقائي"}
                          </span>
                        </td>
                        <td className="max-w-[180px] truncate p-2.5 font-bold text-foreground">
                          {row.name}
                        </td>
                        <td className="p-2.5 font-mono text-[11px] tabular-nums">
                          {row.price} / {row.stock}
                        </td>
                        <td className="p-2.5 text-[11px]">
                          {row.errors.map((err, i) => (
                            <p key={`e-${i}`} className="font-bold text-rose-600 dark:text-rose-400">
                              • {err}
                            </p>
                          ))}
                          {row.warnings.map((w, i) => (
                            <p key={`w-${i}`} className="text-amber-700 dark:text-amber-300">
                              • {w}
                            </p>
                          ))}
                          {row.errors.length === 0 && row.warnings.length === 0 && (
                            <span className="text-emerald-600 dark:text-emerald-400">سليم 100%</span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>

        {/* التذييل */}
        <div className="flex items-center justify-between border-t border-border/80 bg-muted/20 px-6 py-4">
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl border border-border px-4 py-2 text-xs font-bold text-foreground hover:bg-muted"
          >
            إلغاء
          </button>
          <button
            type="button"
            onClick={() => void handleApplyImport()}
            disabled={importing || !canConfirmImport}
            className="flex items-center gap-2 rounded-xl gradient-gold px-6 py-2.5 text-xs font-extrabold text-primary-foreground shadow-soft transition hover:opacity-95 disabled:opacity-50"
          >
            {importing ? (
              <span className="flex items-center gap-2">
                <div className="h-4 w-4 animate-spin rounded-full border-2 border-primary-foreground border-t-transparent" />
                <span>{importProgress || "جاري الاستيراد…"}</span>
              </span>
            ) : (
              <>
                <CheckCircle2 className="h-4 w-4" /> تأكيد واستيراد {validRows.length} منتج صالح
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  );
}
