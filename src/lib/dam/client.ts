import { zipSync, strToU8 } from "fflate";
import { runPool } from "@/lib/backup-helpers";
import type { MediaDimensionSlot } from "./dimensions";
import type { MediaEntityType } from "./schema";
import type { DamUploadConfirmation } from "./processor.server";

export type ClientDamUploadOptions = {
  entityType: MediaEntityType;
  entityId: string;
  dimensionSlot: MediaDimensionSlot;
  altText?: string | undefined;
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

function fileToBase64Transport(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result ?? ""));
    reader.onerror = () => reject(new Error("تعذر قراءة ملف الصورة من الجهاز"));
    reader.readAsDataURL(file);
  });
}

/**
 * يرفع الملف عبر طبقة المعالجة المركزية على الخادم (`uploadDamAsset` — Sharp WebP 82% + Atomic DB)
 * ويعيد تقرير التأكيد الرسمي الكامل (`DamUploadConfirmation`).
 */
export async function uploadDamMediaFile(
  file: File,
  options: ClientDamUploadOptions,
): Promise<DamUploadConfirmation> {
  const base64Payload = await fileToBase64Transport(file);
  const { uploadDamAsset } = await import("./server.functions");
  return uploadDamAsset({
    data: {
      base64Payload,
      originalFilename: file.name,
      entityType: options.entityType,
      entityId: options.entityId,
      dimensionSlot: options.dimensionSlot,
      altText: options.altText,
      skuCode: options.skuCode,
      categoryCode: options.categoryCode,
      subcategoryCode: options.subcategoryCode,
      brandSlug: options.brandSlug,
      bannerSlot: options.bannerSlot,
      bannerViewport: options.bannerViewport,
      sequenceIndex: options.sequenceIndex,
      isMain: options.isMain,
      variantType: options.variantType,
      variantValue: options.variantValue,
      upsert: options.upsert ?? true,
    },
  });
}

function triggerBrowserDownload(blob: Blob, fileName: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = fileName;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}

/** تصدير وتحميل ملف SQL dump الكامل لقاعدة البيانات بضغطة زر. */
export async function downloadFullDatabaseSqlBackup(): Promise<{
  fileName: string;
  exportedTables: number;
  totalRows: number;
}> {
  const { exportFullDatabaseSql } = await import("./server.functions");
  const dump = await exportFullDatabaseSql();
  const blob = new Blob([`\uFEFF${dump.sql}`], { type: "application/sql;charset=utf-8;" });
  triggerBrowserDownload(blob, dump.fileName);
  return {
    fileName: dump.fileName,
    exportedTables: dump.exportedTables.length,
    totalRows: dump.totalRows,
  };
}

/** تصدير وتحميل أرشيف الصور الكامل `store-media-backup-YYYY-MM-DD.zip` مع `manifest.csv` بترميز UTF-8 BOM. */
export async function downloadUnifiedMediaZipBackup(
  onProgress?: (state: { done: number; total: number; label: string }) => void,
): Promise<{
  fileName: string;
  downloadedFiles: number;
  totalFiles: number;
  failedFiles: number;
}> {
  const { exportUnifiedMediaZipManifest } = await import("./server.functions");
  onProgress?.({ done: 0, total: 1, label: "جرد ملفات حاوية store-media وتجهيز manifest.csv…" });
  const manifest = await exportUnifiedMediaZipManifest();

  const zipEntries: Record<string, Uint8Array> = {
    "manifest.csv": strToU8(manifest.manifestCsv),
  };

  let done = 0;
  let downloadedFiles = 0;
  let failedFiles = 0;
  const total = manifest.entries.length;

  await runPool(manifest.entries, 6, async (entry) => {
    try {
      const resp = await fetch(entry.downloadUrl);
      if (resp.ok) {
        const buf = new Uint8Array(await resp.arrayBuffer());
        zipEntries[entry.zipPath] = buf;
        downloadedFiles += 1;
      } else {
        failedFiles += 1;
      }
    } catch {
      failedFiles += 1;
    } finally {
      done += 1;
      onProgress?.({
        done,
        total: Math.max(1, total),
        label: `تحميل وضغط الوسائط (${done}/${total})…`,
      });
    }
  });

  onProgress?.({ done: Math.max(1, total), total: Math.max(1, total), label: "ضغط أرشيف ZIP…" });
  const zipped = zipSync(zipEntries, { level: 0 });
  const blob = new Blob([zipped as BlobPart], { type: "application/zip" });
  triggerBrowserDownload(blob, manifest.zipFileName);

  return {
    fileName: manifest.zipFileName,
    downloadedFiles,
    totalFiles: total,
    failedFiles,
  };
}
