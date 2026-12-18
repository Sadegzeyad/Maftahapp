import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

import { requireAdminCaller } from "@/lib/caller.server";
import { recordAdminAudit } from "@/lib/admin/audit.server";
import { BACKUP_TABLES, IMPORT_BLOCKED_TABLES, IMPORT_ORDER as ALL_IMPORT_ORDER } from "@/lib/backup";
import { getBackupConflictTarget } from "@/lib/backup-helpers";
import { BUCKET } from "@/lib/store";
import { filterDriveRestoreTables, isValidDriveFileId } from "@/lib/security/p0-guards";

const getSupabaseServerClient = async () => (await import("@/integrations/supabase/client.server")).supabaseAdmin;

const GATEWAY_URL = "https://connector-gateway.lovable.dev/google_drive/drive/v3";
const GATEWAY_UPLOAD_URL = "https://connector-gateway.lovable.dev/google_drive/upload/drive/v3/files";
const ROOT_FOLDER = "نسخ_احتياطي_مفتاح_الجمال";
const IMAGES_FOLDER = "صور_المتجر";
const DB_BACKUPS_FOLDER = "قواعد_البيانات";
const COLUMN_RE = /^[a-z_][a-z0-9_]{0,62}$/;
const PROTECTED_IMPORT_COLUMNS = new Set(["role", "is_admin"]);

/** ترتيب استيراد الجداول الآمن لتفادي أخطاء المفاتيح الأجنبية (مستثنى منه الجداول المحظورة أمنياً) */
const IMPORT_ORDER = ALL_IMPORT_ORDER.filter((table) => !IMPORT_BLOCKED_TABLES.has(table));

function getConflictTarget(table: string): string {
  return getBackupConflictTarget(table);
}

/** ترويسات التفويض الموحدة لخدمات Google Drive وLovable Gateway */
function getAuthHeaders(contentType?: string): Record<string, string> {
  const headers: Record<string, string> = {};
  if (contentType) headers["Content-Type"] = contentType;

  const lovableKey = process.env["LOVABLE_API_KEY"];
  const driveKey = process.env["GOOGLE_DRIVE_API_KEY"];
  if (!lovableKey || !driveKey) {
    throw new Error("حساب Google Drive غير مربوط بالمتجر");
  }
  headers["Authorization"] = `Bearer ${lovableKey}`;
  headers["X-Connection-Api-Key"] = driveKey;
  return headers;
}

async function findExistingFolder(name: string, parentId?: string): Promise<string | null> {
  const q = `name = '${name}' and mimeType = 'application/vnd.google-apps.folder' and trashed = false${parentId ? ` and '${parentId}' in parents` : ''}`;
  const r = await fetch(`${GATEWAY_URL}/files?${new URLSearchParams({ q, fields: 'files(id,modifiedTime)', pageSize: '100' })}`, { headers: getAuthHeaders() });
  if (!r.ok) throw new Error('تعذر قراءة المجلد');
  const d = await r.json(); const files: { id: string; modifiedTime?: string }[] = d.files ?? [];
  if (files.length <= 1) return files[0]?.id ?? null;
  // مجلدات مكررة: نعتمد الأكثر ملفات ثم الأحدث، دون حذف أي شيء
  const counted = await Promise.all(files.map(async (f) => {
    const cr = await fetch(`${GATEWAY_URL}/files?${new URLSearchParams({ q: `'${f.id}' in parents and trashed = false`, fields: 'files(id)', pageSize: '1000' })}`, { headers: getAuthHeaders() });
    const n = cr.ok ? ((await cr.json()).files?.length ?? 0) : 0;
    return { ...f, n };
  }));
  return pickFolder(counted);
}

export function pickFolder(list: { id: string; n: number; modifiedTime?: string }[]): string | null {
  return [...list].sort((a, b) => b.n - a.n || String(b.modifiedTime ?? '').localeCompare(String(a.modifiedTime ?? '')))[0]?.id ?? null;
}

/** العثور على مجلد أو إنشاؤه في Google Drive */
async function getOrCreateFolder(name: string, parentId?: string): Promise<string> {
  const existing = await findExistingFolder(name, parentId).catch(() => null);
  if (existing) return existing;
  let query = `name = '${name}' and mimeType = 'application/vnd.google-apps.folder' and trashed = false`;
  if (parentId) query += ` and '${parentId}' in parents`;

  const searchRes = await fetch(`${GATEWAY_URL}/files?q=${encodeURIComponent(query)}`, {
    headers: getAuthHeaders(),
  });
  if (searchRes.ok) {
    const data = await searchRes.json();
    if (data.files && data.files.length > 0) return data.files[0].id;
  }

  const createRes = await fetch(`${GATEWAY_URL}/files`, {
    method: "POST",
    headers: getAuthHeaders("application/json"),
    body: JSON.stringify({
      name,
      mimeType: "application/vnd.google-apps.folder",
      parents: parentId ? [parentId] : undefined,
    }),
  });
  const resData = await createRes.json();
  if (!createRes.ok || !resData.id) {
    throw new Error(resData?.error?.message || `تعذر إنشاء المجلد ${name} في Google Drive`);
  }
  return resData.id;
}

/** جلب قائمة مسارات الصور المحفوظة مسبقاً في Drive لمنع التكرار (يدعم appProperties واسم الملف) */
async function getUploadedImagePaths(folderId: string): Promise<Set<string>> {
  const { drivePath } = await import("./drive-media-rules");
  const existing = new Set<string>();
  let pageToken: string | undefined;

  do {
    const url = new URL(`${GATEWAY_URL}/files`);
    url.searchParams.set("q", `'${folderId}' in parents and trashed = false`);
    url.searchParams.set("pageSize", "1000");
    url.searchParams.set("fields", "nextPageToken, files(id, name, mimeType, appProperties)");
    if (pageToken) url.searchParams.set("pageToken", pageToken);

    const res = await fetch(url.toString(), { headers: getAuthHeaders() });
    // فشل القراءة يعني قائمة ناقصة → قد يسبب تكراراً، لذا نوقف المزامنة
    if (!res.ok) throw new Error(`تعذّر قراءة صور Drive [${res.status}]: ${await res.text()}`);
    const data = await res.json();
    if (data.files) {
      for (const item of data.files) {
        const canonical = drivePath(item);
        if (canonical) existing.add(canonical);
      }
    }
    pageToken = data.nextPageToken;
  } while (pageToken);

  return existing;
}

const SKIPPED_STORAGE_FOLDERS = new Set(["receipts", "apps", "order-receipts"]);

type SupabaseAdminClient = Awaited<ReturnType<typeof getSupabaseServerClient>>;

/** استعراض كافة ملفات الصور المسموحة في حاوية تخزين واحدة مع تخطي المجلدات الخاصة */
async function listBucketImageFiles(supabase: SupabaseAdminClient, bucket: string, prefix = ""): Promise<string[]> {
  const out: string[] = [];
  for (let offset = 0; ; offset += 1000) {
    const { data, error } = await supabase.storage
      .from(bucket)
      .list(prefix, { limit: 1000, offset, sortBy: { column: "name", order: "asc" } });
    if (error || !data) throw new Error(`تعذر جرد التخزين (${bucket})`);
    if (data.length === 0) break;
    for (const item of data) {
      const path = prefix ? `${prefix}/${item.name}` : item.name;
      if (item.id) out.push(path);
      else if (!SKIPPED_STORAGE_FOLDERS.has(path)) {
        out.push(...(await listBucketImageFiles(supabase, bucket, path)));
      }
    }
    if (data.length < 1000) break;
  }
  return out;
}

/** دمج صور الحاويتين (الخاصة والعامة) بدون تكرار وباستثناء المصغّرات المولّدة */
async function listAllStoreImageEntries(supabase: SupabaseAdminClient): Promise<{ path: string; privateOK: boolean }[]> {
  const { safeImagePath } = await import("./drive-media-rules");
  const [privList, pubList] = await Promise.all([
    listBucketImageFiles(supabase, BUCKET),
    listBucketImageFiles(supabase, "store-media"),
  ]);
  const privSet = new Set(privList.filter((p) => safeImagePath(p) && !p.startsWith("products/thumbs/")));
  const all = new Set<string>(privSet);
  for (const p of pubList) {
    if (safeImagePath(p) && !p.startsWith("products/thumbs/")) all.add(p);
  }
  return [...all].sort().map((path) => ({ path, privateOK: privSet.has(path) }));
}

/** جلب كافة سجلات الجدول بالترقيم لتفادي انقطاع البيانات */
async function fetchAllTableRows(supabase: any, table: string): Promise<Record<string, unknown>[]> {
  const all: Record<string, unknown>[] = [];
  const pageSize = 1000;
  let from = 0;
  while (true) {
    const { data, error } = await supabase
      .from(table)
      .select("*")
      .range(from, from + pageSize - 1);
    if (error) {
      throw error;
    }
    if (!data || data.length === 0) break;
    all.push(...(data as Record<string, unknown>[]));
    if (data.length < pageSize) break;
    from += pageSize;
  }
  return all;
}

// =====================================================================
// 1. تصدير قاعدة البيانات كاملة إلى Google Drive
// =====================================================================
export const exportFullDatabaseToDriveAction = createServerFn({ method: "POST" })
  .handler(async () => {
    const caller = await requireAdminCaller();
    const supabase = await getSupabaseServerClient();
    const mainFolderId = await getOrCreateFolder(ROOT_FOLDER);
    const dbFolderId = await getOrCreateFolder(DB_BACKUPS_FOLDER, mainFolderId);

    const exportedData: {
      version: number;
      type: string;
      store: string;
      exported_at: string;
      tables: Record<string, Record<string, unknown>[]>;
      summary: { total_tables: number; total_records: number };
    } = {
      version: 2,
      type: "full_database_backup",
      store: "مفتاح الجمال",
      exported_at: new Date().toISOString(),
      tables: {},
      summary: { total_tables: 0, total_records: 0 },
    };

    let totalRecordsCount = 0;
    for (const table of BACKUP_TABLES) {
      try {
        const rows = await fetchAllTableRows(supabase, table);
        exportedData["tables"][table] = rows;
        totalRecordsCount += rows.length;
      } catch (err) {
        console.warn(`[ExportDrive] Error reading table ${table}:`, err);
        throw new Error(`تعذر تصدير الجدول ${table}`);
      }
    }

    exportedData.summary = {
      total_tables: Object.keys(exportedData.tables).length,
      total_records: totalRecordsCount,
    };

    const dateStr = new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19);
    const fileName = `backup_database_${dateStr}.json`;
    const metadata = { name: fileName, parents: [dbFolderId], mimeType: "application/json" };
    const boundary = "-------314159265358979323846";
    const delimiter = `\r\n--${boundary}\r\n`;
    const closeDelimiter = `\r\n--${boundary}--`;

    const multipartBody =
      delimiter +
      "Content-Type: application/json; charset=UTF-8\r\n\r\n" +
      JSON.stringify(metadata) +
      delimiter +
      "Content-Type: application/json; charset=UTF-8\r\n\r\n" +
      JSON.stringify(exportedData) +
      closeDelimiter;

    const uploadRes = await fetch(`${GATEWAY_UPLOAD_URL}?uploadType=multipart`, {
      method: "POST",
      headers: getAuthHeaders(`multipart/related; boundary=${boundary}`),
      body: multipartBody,
    });

    const uploadResult = await uploadRes.json();
    if (!uploadRes.ok) {
      throw new Error(uploadResult?.error?.message || "فشل رفع ملف النسخة الاحتياطية إلى Google Drive");
    }

    void recordAdminAudit({
      actorId: caller.userId,
      actorEmail: caller.phone || null,
      action: "drive_database_exported",
      targetTable: "backup",
      targetId: uploadResult.id,
      details: {
        fileName,
        totalTables: exportedData.summary.total_tables,
        totalRecords: totalRecordsCount,
      },
    });

    return {
      success: true,
      fileId: uploadResult.id,
      fileName,
      totalTables: exportedData.summary.total_tables,
      totalRecords: totalRecordsCount,
      timestamp: exportedData.exported_at,
    };
  });

// =====================================================================
// 2. استعراض كافة النسخ الاحتياطية المخزنة على Google Drive
// =====================================================================
export type DriveBackupItem = {
  id: string;
  name: string;
  size: number;
  createdTime: string;
  modifiedTime: string;
  webViewLink?: string;
};

export const listDriveBackupsAction = createServerFn({ method: "GET" })
  .handler(async (): Promise<DriveBackupItem[]> => {
    await requireAdminCaller();
    const mainFolderId = await findExistingFolder(ROOT_FOLDER);
    if (!mainFolderId) return [];
    const dbFolderId = await findExistingFolder(DB_BACKUPS_FOLDER, mainFolderId);
    if (!dbFolderId) return [];

    const url = new URL(`${GATEWAY_URL}/files`);
    url.searchParams.set("q", `'${dbFolderId}' in parents and trashed = false`);
    url.searchParams.set("pageSize", "100");
    url.searchParams.set("orderBy", "createdTime desc");
    url.searchParams.set("fields", "nextPageToken, files(id, name, size, createdTime, modifiedTime, webViewLink)");

    const files: DriveBackupItem[] = [];
    let token: string | undefined;
    do {
      if (token) url.searchParams.set('pageToken', token);
      const res = await fetch(url.toString(), { headers: getAuthHeaders() });
      if (!res.ok) throw new Error('تعذر قراءة قائمة النسخ كاملة');
      const data = await res.json();
      for (const f of data.files || []) files.push({ id: f.id, name: f.name, size: Number(f.size || 0), createdTime: f.createdTime, modifiedTime: f.modifiedTime, webViewLink: f.webViewLink });
      token = data.nextPageToken;
    } while (token);

    return files;
  });

// =====================================================================
// 3. استيراد واستعادة النسخة الكاملة من Google Drive إلى قاعدة البيانات
// =====================================================================
const restoreSchema = z.object({
  fileId: z
    .string()
    .trim()
    .refine(isValidDriveFileId, "معرف ملف Google Drive غير صالح"),
  fileName: z.string().max(260).optional(),
});

export const restoreDriveBackupAction = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) => restoreSchema.parse(data))
  .handler(async ({ data }) => {
    const caller = await requireAdminCaller();
    const supabase = await getSupabaseServerClient();

    // 1. تنزيل محتوى ملف النسخة من Google Drive
    const downloadRes = await fetch(
      `${GATEWAY_URL}/files/${encodeURIComponent(data.fileId)}?alt=media`,
      { headers: getAuthHeaders() },
    );

    if (!downloadRes.ok) {
      const err = await downloadRes.text();
      throw new Error(`تعذر تنزيل النسخة الاحتياطية من Google Drive: ${err.slice(0, 150)}`);
    }

    const backupJson = await downloadRes.json();
    const tablesData = backupJson.tables || backupJson;

    if (!tablesData || typeof tablesData !== "object") {
      throw new Error("ملف النسخة الاحتياطية غير صالح أو لا يحتوي على جداول صالحة.");
    }

    const { allowed: tablesToRestore, skippedBlocked } = filterDriveRestoreTables(
      IMPORT_ORDER,
      IMPORT_BLOCKED_TABLES,
      tablesData as Record<string, unknown>,
    );

    const rpcClient = supabase as unknown as {
      rpc: (
        fn: string,
        args: Record<string, unknown>,
      ) => Promise<{ data: unknown; error: { message: string } | null }>;
    };

    const restoredSummary: Record<string, number> = {};
    let totalRestoredRecords = 0;

    // 2. استعادة الجداول المسموحة فقط عبر قائمة سماح للأعمدة ومعاملة ذرية (import_rows_tx)
    for (const table of tablesToRestore) {
      const rawRows = (tablesData as Record<string, unknown>)[table];
      if (!Array.isArray(rawRows) || rawRows.length === 0) continue;

      const conflictCol = getConflictTarget(table);
      const { data: colRows, error: colErr } = await rpcClient.rpc("import_table_columns", {
        _table: table,
      });
      if (colErr || !Array.isArray(colRows) || colRows.length === 0) {
        console.warn(`[RestoreDrive] Skipping table ${table}: failed to verify columns`);
        continue;
      }

      const allowedCols = new Set(
        (colRows as { column_name: string }[])
          .map((c) => c.column_name)
          .filter((c) => COLUMN_RE.test(c) && !PROTECTED_IMPORT_COLUMNS.has(c)),
      );
      const conflictAllowed = conflictCol
        .split(",")
        .map((c) => c.trim())
        .every((c) => allowedCols.has(c));
      if (!conflictAllowed) {
        console.warn(`[RestoreDrive] Skipping table ${table}: invalid conflict target`);
        continue;
      }

      const safeRows = rawRows
        .filter((r): r is Record<string, unknown> => Boolean(r) && typeof r === "object" && !Array.isArray(r))
        .map((r) =>
          Object.fromEntries(
            Object.entries(r).filter(([k]) => COLUMN_RE.test(k) && allowedCols.has(k)),
          ),
        )
        .filter((r) => Object.keys(r).length > 0);

      const batchSize = 150;
      let tableSuccess = 0;

      for (let i = 0; i < safeRows.length; i += batchSize) {
        const batch = safeRows.slice(i, i + batchSize);
        const { data: insertedCount, error } = await rpcClient.rpc("import_rows_tx", {
          _table: table,
          _rows: batch,
          _on_conflict: conflictCol,
        });

        if (error) {
          console.warn(`[RestoreDrive] Atomic batch error on table ${table}:`, error.message);
        } else {
          tableSuccess += Number(insertedCount ?? batch.length);
        }
      }

      restoredSummary[table] = tableSuccess;
      totalRestoredRecords += tableSuccess;
    }

    // 3. توثيق العملية في سجل التدقيق
    void recordAdminAudit({
      actorId: caller.userId,
      actorEmail: caller.phone || null,
      action: "drive_database_restored",
      targetTable: "backup",
      targetId: data.fileId,
      details: {
        fileName: data.fileName,
        restoredTablesCount: Object.keys(restoredSummary).length,
        totalRecordsRestored: totalRestoredRecords,
        skippedBlockedTables: skippedBlocked,
      },
    });

    return {
      success: true,
      fileName: data.fileName || "ملف غير مسمى",
      restoredTables: Object.keys(restoredSummary).length,
      totalRecordsRestored: totalRestoredRecords,
      skippedBlockedTables: skippedBlocked,
      summary: restoredSummary,
      timestamp: new Date().toISOString(),
    };
  });

// =====================================================================
// 4. حذف نسخة احتياطية من Google Drive
// =====================================================================
const deleteSchema = z.object({
  fileId: z
    .string()
    .trim()
    .refine(isValidDriveFileId, "معرف ملف Google Drive غير صالح"),
});

export const deleteDriveBackupAction = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) => deleteSchema.parse(data))
  .handler(async ({ data }) => {
    await requireAdminCaller();

    const deleteRes = await fetch(`${GATEWAY_URL}/files/${encodeURIComponent(data.fileId)}`, {
      method: "DELETE",
      headers: getAuthHeaders(),
    });

    if (!deleteRes.ok && deleteRes.status !== 404) {
      const err = await deleteRes.json().catch(() => ({}));
      throw new Error(err?.error?.message || "تعذر حذف الملف من Google Drive");
    }

    return { success: true };
  });

// =====================================================================
// 5. المزامنة الدورية (البيانات والصور مع دعم المجلدات الفرعية)
// =====================================================================
const syncInput = z.object({
  batchSize: z.number().int().min(1).max(2000).optional(),
  skipDb: z.boolean().optional(),
});

export async function runDriveSync(opts: { batchSize?: number | undefined; skipDb?: boolean | undefined } = {}) {
  const batchLimit = opts.batchSize ?? 100;
  const supabase = await getSupabaseServerClient();
  const mainFolderId = await getOrCreateFolder(ROOT_FOLDER);
  const imagesFolderId = await getOrCreateFolder(IMAGES_FOLDER, mainFolderId);
  const boundary = "-------314159265358979323846";
  const delimiter = `\r\n--${boundary}\r\n`;
  const closeDelimiter = `\r\n--${boundary}--`;

  let dbName: string | null = null;
  if (!opts.skipDb) {
    const exportedData: Record<string, any> = {
      export_version: 2,
      created_at: new Date().toISOString(),
      tables: {},
    };
    for (const table of BACKUP_TABLES) {
      try {
        exportedData["tables"][table] = await fetchAllTableRows(supabase, table);
      } catch {
        throw new Error(`تعذر تصدير الجدول ${table}`);
      }
    }
    dbName = `مزامنة_البيانات_${new Date().toISOString().slice(0, 10)}_${Date.now()}.json`;
    const metadata = { name: dbName, parents: [mainFolderId], mimeType: "application/json" };
    const dbUpload = await fetch(`${GATEWAY_UPLOAD_URL}?uploadType=multipart`, {
      method: "POST",
      headers: getAuthHeaders(`multipart/related; boundary=${boundary}`),
      body:
        delimiter +
        "Content-Type: application/json; charset=UTF-8\r\n\r\n" +
        JSON.stringify(metadata) +
        delimiter +
        "Content-Type: application/json; charset=UTF-8\r\n\r\n" +
        JSON.stringify(exportedData) +
        closeDelimiter,
    });
    if (!dbUpload.ok) throw new Error(`فشل رفع البيانات (${dbUpload.status})`);
    const dbResult = await dbUpload.json();
    if (!dbResult.id) throw new Error("تعذر التحقق من رفع البيانات");
  }

  if (!opts.skipDb && !dbName) throw new Error("نسخة البيانات غير مكتملة");
  const alreadyUploaded = await getUploadedImagePaths(imagesFolderId);
  const storageEntries = await listAllStoreImageEntries(supabase);
  const pending = storageEntries.filter((entry) => !alreadyUploaded.has(entry.path));
  const { downloadStoreOriginal, uploadImage } = await import("./drive-media.server");
  const startedAt = Date.now();
  let newUploadsCount = 0;
  let failed = 0;
  let lastError: string | undefined;

  const uploadOne = async (entry: { path: string; privateOK: boolean }) => {
    // تخطٍّ تام إن كان الملف موجوداً في Drive (يمنع التكرار حتى بين العمّال المتوازيين)
    if (alreadyUploaded.has(entry.path)) return;
    alreadyUploaded.add(entry.path);
    try {
      const bytes = await downloadStoreOriginal(supabase, entry.path, entry.privateOK);
      await uploadImage(entry.path, bytes, imagesFolderId);
      newUploadsCount++;
    } catch (e) {
      alreadyUploaded.delete(entry.path);
      failed++;
      lastError = e instanceof Error ? e.message : "فشل رفع الصورة إلى Drive";
    }
  };

  // رفع 4 صور في الوقت نفسه لتسريع المزامنة مع تحقق MD5 وبيانات المسار
  const queue = pending.slice(0, batchLimit);
  let idx = 0;
  const worker = async () => {
    while (idx < queue.length && Date.now() - startedAt < 22000) {
      const entry = queue[idx++];
      if (!entry) continue;
      await uploadOne(entry);
    }
  };
  await Promise.all([worker(), worker(), worker(), worker()]);

  const result = {
    success: failed === 0 && pending.length === newUploadsCount,
    databaseFile: dbName,
    newUploadedImages: newUploadsCount,
    failedImages: failed,
    totalImages: storageEntries.length,
    remainingImages: Math.max(0, pending.length - newUploadsCount),
    lastError,
    timestamp: new Date().toISOString(),
  };
  await appendSyncLog({
    at: result.timestamp,
    uploaded: newUploadsCount,
    failed,
    remaining: result.remainingImages,
    ...(failed > 0 && lastError ? { error: lastError.slice(0, 200) } : {}),
  });
  return result;
}

// =====================================================================
// سجل المزامنة (آخر 50 عملية)
// =====================================================================
const SYNC_LOG_KEY = "drive_sync_log";
export type SyncLogEntry = { at: string; uploaded: number; failed: number; remaining: number; error?: string };

export async function appendSyncLog(entry: SyncLogEntry) {
  try {
    const { data } = await (await getSupabaseServerClient()).from("site_settings").select("id,value").eq("key", SYNC_LOG_KEY).maybeSingle();
    let list: SyncLogEntry[] = [];
    try {
      list = data?.value ? JSON.parse(String(data.value)) : [];
    } catch {}
    const value = JSON.stringify([entry, ...list].slice(0, 50));
    if (data?.id) await (await getSupabaseServerClient()).from("site_settings").update({ value }).eq("id", data.id);
    else
      await ((await getSupabaseServerClient()).from("site_settings") as any).insert({
        key: SYNC_LOG_KEY,
        value,
        group: "backup",
        description: "سجل مزامنة Google Drive",
      });
  } catch {}
}

export const getSyncLogAction = createServerFn({ method: "GET" }).handler(async () => {
  await requireAdminCaller();
  const { data } = await (await getSupabaseServerClient()).from("site_settings").select("value").eq("key", SYNC_LOG_KEY).maybeSingle();
  try {
    return (data?.value ? JSON.parse(String(data.value)) : []) as SyncLogEntry[];
  } catch {
    return [] as SyncLogEntry[];
  }
});

export const syncStoreToDriveAction = createServerFn({ method: "POST" })
  .inputValidator((d: unknown) => syncInput.parse(d ?? {}))
  .handler(async ({ data }) => {
    await requireAdminCaller();
    return runDriveSync(data);
  });

// =====================================================================
// إعدادات المزامنة التلقائية
// =====================================================================
export const AUTO_SYNC_KEY = "drive_auto_sync";
export type AutoSyncSettings = {
  enabled: boolean;
  hours: number;
  batchSize: number;
  lastRun?: string | null;
};
const DEFAULT_AUTO: AutoSyncSettings = { enabled: false, hours: 24, batchSize: 200, lastRun: null };

export async function readAutoSync(): Promise<AutoSyncSettings> {
  const { data } = await (await getSupabaseServerClient())
    .from("site_settings")
    .select("value")
    .eq("key", AUTO_SYNC_KEY)
    .maybeSingle();
  try {
    return { ...DEFAULT_AUTO, ...(data?.value ? JSON.parse(String(data.value)) : {}) };
  } catch {
    return DEFAULT_AUTO;
  }
}

export async function writeAutoSync(s: AutoSyncSettings) {
  const value = JSON.stringify(s);
  const { data: ex } = await (await getSupabaseServerClient())
    .from("site_settings")
    .select("id")
    .eq("key", AUTO_SYNC_KEY)
    .maybeSingle();
  if (ex?.id) {
    await (await getSupabaseServerClient()).from("site_settings").update({ value }).eq("id", ex.id);
  } else {
    await ((await getSupabaseServerClient()).from("site_settings") as any).insert({
      key: AUTO_SYNC_KEY,
      value,
      group: "backup",
      description: "إعدادات مزامنة Google Drive التلقائية",
    });
  }
}

export const getAutoSyncAction = createServerFn({ method: "GET" }).handler(async () => {
  await requireAdminCaller();
  return readAutoSync();
});

export const saveAutoSyncAction = createServerFn({ method: "POST" })
  .inputValidator((d: unknown) =>
    z
      .object({
        enabled: z.boolean(),
        hours: z.number().min(1).max(720),
        batchSize: z.number().int().min(1).max(2000),
      })
      .parse(d),
  )
  .handler(async ({ data }) => {
    await requireAdminCaller();
    const cur = await readAutoSync();
    const next = { ...cur, ...data };
    await writeAutoSync(next);
    return next;
  });

// =====================================================================
// حالة الحساب المربوط (الاسم، البريد، المساحة)
// =====================================================================
export type DriveAccountInfo = {
  connected: boolean;
  name?: string;
  email?: string;
  photo?: string;
  usedBytes?: number;
  limitBytes?: number;
  error?: string;
};

export const getDriveAccountAction = createServerFn({ method: "GET" }).handler(
  async (): Promise<DriveAccountInfo> => {
    await requireAdminCaller();
    try {
      const res = await fetch(`${GATEWAY_URL}/about?fields=user,storageQuota`, {
        headers: getAuthHeaders(),
      });
      if (!res.ok) return { connected: false, error: `HTTP ${res.status}` };
      const d = await res.json();
      return {
        connected: true,
        name: d.user?.displayName,
        email: d.user?.emailAddress,
        photo: d.user?.photoLink,
        usedBytes: Number(d.storageQuota?.usage || 0),
        limitBytes: Number(d.storageQuota?.limit || 0),
      };
    } catch (e) {
      return { connected: false, error: e instanceof Error ? e.message : "خطأ" };
    }
  },
);

// =====================================================================
// استعادة الصور من Google Drive إلى مخزن المتجر (على دفعات)
// =====================================================================
export const restoreImagesFromDriveAction = createServerFn({ method: "POST" }).handler(async () => {
  await requireAdminCaller();
  throw new Error('استخدم جرد الصور ومعاينة الإصلاح؛ الاستعادة القديمة متوقفة لحماية الملفات');
});

/** تنبيه واتساب لصاحب المتجر عند فشل المزامنة */
export async function alertSyncFailure(message: string) {
  try {
    const { sendWhatsappText } = await import("@/lib/notify.server");
    const { data } = await (await getSupabaseServerClient())
      .from("store_settings")
      .select("*")
      .order("updated_at", { ascending: false })
      .limit(1)
      .maybeSingle();
    const phone = String((data as any)?.whatsapp || (data as any)?.phone || "").replace(/[^\d]/g, "");
    if (phone) await sendWhatsappText(`⚠️ فشلت مزامنة Google Drive التلقائية:\n${message.slice(0, 300)}`, phone);
  } catch {}
}
