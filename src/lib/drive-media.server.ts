import { createHash } from 'node:crypto';
import { allDrivePages, drivePath, inventoryCounts, safeImagePath, validateImage, outcome, pickDriveFile, pickPreferredFolder, type DriveFile } from './drive-media-rules';
import { originalImagePath } from './original-image';

const base = 'https://connector-gateway.lovable.dev/google_drive/drive/v3';
const uploadBase = 'https://connector-gateway.lovable.dev/google_drive/upload/drive/v3';
type Admin = (typeof import('@/integrations/supabase/client.server'))['supabaseAdmin'];
export async function adminClient() { return (await import('@/integrations/supabase/client.server')).supabaseAdmin; }
async function call(path: string, init?: RequestInit, upload = false): Promise<Response> {
  const key = process.env['GOOGLE_DRIVE_API_KEY']; const gateway = process.env['LOVABLE_API_KEY'];
  if (!key || !gateway) throw new Error('حساب Drive غير مربوط');
  const headers = new Headers(init?.headers); headers.set('Authorization', `Bearer ${gateway}`); headers.set('X-Connection-Api-Key', key);
  const r = await fetch(`${upload ? uploadBase : base}${path}`, { ...init, headers });
  if (!r.ok) { const body = await r.text(); console.error('Drive', r.status, body); throw new Error(`تعذر طلب Drive (${r.status})`); }
  return r;
}
async function findFolder(name: string, parent?: string): Promise<string | null> {
  const q = `name = '${name}' and mimeType = 'application/vnd.google-apps.folder' and trashed = false${parent ? ` and '${parent}' in parents` : ''}`;
  const d = await (await call(`/files?${new URLSearchParams({ q, fields: 'files(id,modifiedTime)', pageSize: '100' })}`)).json();
  const files: { id: string; modifiedTime?: string }[] = d.files ?? [];
  if (files.length <= 1) return files[0]?.id ?? null;
  const counted = await Promise.all(files.map(async (f) => {
    try {
      const cr = await call(`/files?${new URLSearchParams({ q: `'${f.id}' in parents and trashed = false`, fields: 'files(id)', pageSize: '1000' })}`);
      const n = ((await cr.json()).files?.length ?? 0) as number;
      return { ...f, n };
    } catch {
      return { ...f, n: 0 };
    }
  }));
  return pickPreferredFolder(counted);
}
async function ensureFolder(name: string, parent?: string): Promise<string> {
  const existing = await findFolder(name, parent);
  if (existing) return existing;
  const created = await (await call('/files', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json; charset=UTF-8' },
    body: JSON.stringify({
      name,
      mimeType: 'application/vnd.google-apps.folder',
      ...(parent ? { parents: [parent] } : {}),
    }),
  })).json();
  if (!created?.id) throw new Error(`تعذر إنشاء المجلد ${name} في Google Drive`);
  return String(created.id);
}
export async function imageFolder(): Promise<string | null> {
  const root = await findFolder('نسخ_احتياطي_مفتاح_الجمال'); return root ? findFolder('صور_المتجر', root) : null;
}
export async function ensureImageFolder(): Promise<string> {
  const root = await ensureFolder('نسخ_احتياطي_مفتاح_الجمال');
  return ensureFolder('صور_المتجر', root);
}
export async function readFiles(folder: string): Promise<DriveFile[]> {
  return allDrivePages(async token => (await call(`/files?${new URLSearchParams({ q: `'${folder}' in parents and trashed = false`, pageSize: '1000', fields: 'nextPageToken,files(id,name,mimeType,size,modifiedTime,md5Checksum,appProperties)', ...(token ? { pageToken: token } : {}) })}`)).json());
}
export async function storageFiles(a: Admin, bucket: string): Promise<Map<string, string>> {
  const result = new Map<string, string>();
  async function walk(prefix: string): Promise<void> {
    for (let offset = 0; ; offset += 1000) {
      const { data, error } = await a.storage.from(bucket).list(prefix, { limit: 1000, offset, sortBy: { column: 'name', order: 'asc' } });
      if (error || !data) throw new Error(`تعذر جرد ${bucket}`);
      for (const f of data) { const p = prefix ? `${prefix}/${f.name}` : f.name; if (f.id) { if (safeImagePath(p)) result.set(p, f.updated_at ?? ''); } else if (!['receipts', 'apps', 'order-receipts'].includes(p)) await walk(p); }
      if (data.length < 1000) break;
    }
  }
  await walk(''); return result;
}
export async function downloadStoreOriginal(a: Admin, path: string, preferPrivate = true): Promise<Uint8Array> {
  const buckets = preferPrivate ? (['store-images', 'store-media'] as const) : (['store-media', 'store-images'] as const);
  let lastError = 'تعذر قراءة المصدر';
  for (const bucket of buckets) {
    const res = await a.storage.from(bucket).download(path);
    if (!res.error && res.data) {
      return new Uint8Array(await res.data.arrayBuffer());
    }
    if (res.error?.message) lastError = res.error.message;
  }
  throw new Error(lastError);
}
export async function references(a: Admin): Promise<Set<string>> {
  const refs = new Set<string>();
  const specs = [['products','images'], ['product_option_values','images,swatch'], ['product_colors','swatch_image_url'], ['categories','image,cover_image'], ['banners','image'], ['brands','image'], ['payment_methods','icon'], ['store_settings','logo,og_image,hero_image,store_image,ios_badge_image,android_badge_image,watermark'], ['themes','thumbnail']];
  function add(v: unknown) {
    if (Array.isArray(v)) {
      v.forEach(add);
      return;
    }
    if (v && typeof v === 'object') {
      const logo = (v as { logo?: unknown }).logo;
      if (typeof logo === 'string') add(logo);
      return;
    }
    if (typeof v === 'string') {
      let p = v;
      if (v.startsWith('https://')) {
        try {
          const u = new URL(v);
          const match = u.pathname.match(/\/storage\/v1\/(?:object|render\/image)\/(?:public|sign)\/(?:store-images|store-media)\/(.+)/);
          p = match ? decodeURIComponent(match[1] ?? '') : '';
        } catch {
          p = '';
        }
      }
      if (safeImagePath(p)) refs.add(p);
    }
  }
  await Promise.all(specs.map(async ([table, columns]) => { if (!table || !columns) return; for (let o = 0; ; o += 1000) { const { data, error } = await (a.from(table as never) as any).select(columns).range(o, o + 999); if (error || !data) throw new Error('تعذر جرد مراجع الصور'); data.forEach((r: Record<string, unknown>) => Object.values(r).forEach(add)); if (data.length < 1000) break; } }));
  return refs;
}
export type MediaRow = { path: string; source: 'drive' | 'private' | 'public' | 'thumbnail' | 'none' | 'healthy'; required?: boolean; issue?: 'missing' | 'alternative' | 'public' | 'healthy' | undefined; fileId?: string; thumb?: string; privateOK: boolean; publicOK: boolean; status: 'pending' | 'success' | 'failed' | 'skipped'; error?: string };
export async function inventory() {
  const folder = await imageFolder(); const files = folder ? await readFiles(folder) : [];
  const a = await adminClient(); const [priv, pub, refs, about] = await Promise.all([storageFiles(a, 'store-images'), storageFiles(a, 'store-media'), references(a), call('/about?fields=storageQuota').then(r => r.json())]);
  const rows: MediaRow[] = []; const byPath = new Map<string, DriveFile[]>();
  files.forEach(f => { const p = drivePath(f); if (safeImagePath(p) && f.mimeType.startsWith('image/')) byPath.set(p, [...(byPath.get(p) ?? []), f]); });
  const required = new Set([...refs].map(originalImagePath));
  const legacy = new Set([...refs].filter(p => p !== originalImagePath(p)).map(originalImagePath));
  const paths = new Set([...required, ...priv.keys(), ...pub.keys(), ...byPath.keys()]);
  for (const path of paths) {
    const privateOK = priv.has(path), publicOK = pub.has(path); const exact = byPath.get(path); const file = pickDriveFile(exact);
    const candidate = `products/thumbs/${path.slice(9)}`;
    const thumb = path.startsWith('products/') && !path.startsWith('products/thumbs/') && (priv.has(candidate) || pub.has(candidate)) ? candidate : null;
    const source = privateOK && publicOK ? 'healthy' : privateOK ? 'private' : publicOK ? 'public' : file ? 'drive' : thumb ? 'thumbnail' : 'none';
    const issue = !required.has(path) ? undefined : privateOK && publicOK ? 'healthy' : !privateOK && (legacy.has(path) || thumb) ? 'alternative' : privateOK ? 'public' : 'missing';
    rows.push({ path, source, required: required.has(path), issue, ...(file ? { fileId: file.id } : {}), ...(thumb ? { thumb } : {}), privateOK, publicOK, status: source === 'healthy' ? 'skipped' : 'pending', ...(exact && exact.length > 1 && !file ? { error: 'نسخ مختلفة لنفس المسار في Drive' } : {}) });
  }
  const quota = about.storageQuota; const availableBytes = quota?.limit ? Math.max(0, Number(quota.limit) - Number(quota.usage || 0)) : null;
  const needed = rows.filter(r => r.required);
  const summary = { total: needed.length, healthy: needed.filter(r => r.issue === 'healthy').length, missing: needed.filter(r => r.issue === 'missing').length, alternative: needed.filter(r => r.issue === 'alternative').length, public: needed.filter(r => r.issue === 'public').length, unavailable: needed.filter(r => ['none', 'thumbnail'].includes(r.source)).length };
  return { folder, files, rows, summary, ...inventoryCounts(files), availableBytes, checkedAt: new Date().toISOString(), complete: true, privateCount: priv.size, publicCount: pub.size };
}
export async function downloadDrive(fileId: string, path: string): Promise<Uint8Array> {
  const bytes = new Uint8Array(await (await call(`/files/${encodeURIComponent(fileId)}?alt=media`)).arrayBuffer()); validateImage(path, bytes); return bytes;
}
export async function thumbnail(fileId: string) {
  const folder = await imageFolder(); if (!folder) throw new Error('المجلد غير موجود');
  const f = (await readFiles(folder)).find(f => f.id === fileId); if (!f || !safeImagePath(drivePath(f))) throw new Error('الصورة خارج المجلد المسموح');
  const bytes = await downloadDrive(f.id, drivePath(f)); if (bytes.length > 2 * 1024 * 1024) throw new Error('الصورة كبيرة للمعاينة');
  return `data:${validateImage(drivePath(f), bytes)};base64,${Buffer.from(bytes).toString('base64')}`;
}
export async function repairRow(a: Admin, row: MediaRow, locations?: [Map<string, string>, Map<string, string>], knownFiles?: DriveFile[]) {
  try {
    const [priv, pub] = locations ?? await Promise.all([storageFiles(a, 'store-images'), storageFiles(a, 'store-media')]);
    row.privateOK = priv.has(row.path); row.publicOK = pub.has(row.path);
    if (row.privateOK && row.publicOK) { row.status = 'success'; return; }
    let bytes: Uint8Array;
    if (!row.privateOK && !row.publicOK && row.fileId) {
      let files = knownFiles;
      if (!files) { const folder = await imageFolder(); if (!folder) throw new Error('المجلد غير موجود'); files = await readFiles(folder); }
      const picked = pickDriveFile(files.filter(f => drivePath(f) === row.path));
      if (!picked || picked.id !== row.fileId) throw new Error('مصدر Drive غير مطابق أو مكرر');
      bytes = await downloadDrive(row.fileId, row.path);
    } else { if (!row.privateOK && !row.publicOK) throw new Error('الأصل غير متاح؛ لن يُستخدم المصغر'); const r = await a.storage.from(row.privateOK ? 'store-images' : 'store-media').download(row.path); if (r.error || !r.data) throw new Error('تعذر تنزيل الأصل'); bytes = new Uint8Array(await r.data.arrayBuffer()); }
    const contentType = validateImage(row.path, bytes);
    if (!row.privateOK) { const r = await a.storage.from('store-images').upload(row.path, bytes, { upsert: false, contentType }); if (r.error) throw new Error(`الخاص: ${r.error.message}`); row.privateOK = true; priv.set(row.path, new Date().toISOString()); }
    if (!row.publicOK) { const r = await a.storage.from('store-media').upload(row.path, bytes, { upsert: false, contentType }); if (r.error) throw new Error(`العام: ${r.error.message}`); row.publicOK = true; pub.set(row.path, new Date().toISOString()); }
    row.status = outcome(row.privateOK, row.publicOK); delete row.error;
  } catch (e) { row.status = 'failed'; row.error = e instanceof Error ? e.message : 'فشل حفظ الصورة'; }
}
export async function uploadImage(path: string, bytes: Uint8Array, folder: string, existing?: DriveFile) {
  const mime = validateImage(path, bytes); const hash = createHash('md5').update(bytes).digest('hex');
  if (existing?.md5Checksum === hash) return false;
  const boundary = `drive-${crypto.randomUUID()}`;
  const metadata = { name: path.replace(/\//g, '___'), mimeType: mime, appProperties: { storePath: path, sourceMd5: hash }, ...(!existing ? { parents: [folder] } : {}) };
  const body = new Blob([`--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify(metadata)}\r\n--${boundary}\r\nContent-Type: ${mime}\r\n\r\n`, bytes as BlobPart, `\r\n--${boundary}--`]);
  const response = await call(`/files${existing ? `/${existing.id}` : ''}?uploadType=multipart&fields=id,md5Checksum`, { method: existing ? 'PATCH' : 'POST', headers: { 'Content-Type': `multipart/related; boundary=${boundary}` }, body }, true);
  const result = await response.json(); if (!result.id || result.md5Checksum !== hash) throw new Error('تعذر التحقق من نسخة Drive'); return true;
}

export type DriveOperationState = {
  scope?: string | undefined;
  rows: MediaRow[];
  folder: string | null;
  files: DriveFile[];
  checked: number;
  success: number;
  skipped: number;
  failed: number;
  remaining: number;
  expected: number;
  error?: string | undefined;
  autoRetryCount?: number | undefined;
};

export const MAX_BACKGROUND_AUTO_RETRIES = 3;

export async function stepQueuedDriveOperation(
  a: Admin,
  operationId: string,
  opts?: {
    ownerId?: string | undefined;
    pause?: boolean | undefined;
    retryFailed?: boolean | undefined;
    incrementAutoRetry?: boolean | undefined;
    budgetMs?: number | undefined;
    maxBatch?: number | undefined;
  },
): Promise<DriveOperationState & { status: 'paused' | 'partial' | 'completed' }> {
  const nowIso = new Date().toISOString();
  await a
    .from('drive_media_operations')
    .update({ status: 'paused', updated_at: nowIso })
    .eq('id', operationId)
    .eq('status', 'running')
    .lt('expires_at', nowIso);

  const r = await a.from('drive_media_operations').select('*').eq('id', operationId).single();
  if (r.error || !r.data) throw new Error('العملية غير متاحة');
  if (opts?.ownerId && r.data.owner_id !== opts.ownerId) throw new Error('العملية غير متاحة');

  const op = r.data;
  const state = op.state as unknown as DriveOperationState;
  if (!Array.isArray(state?.rows)) throw new Error('حالة غير صالحة');

  if (opts?.pause) {
    const result = await a
      .from('drive_media_operations')
      .update({ status: 'paused', updated_at: new Date().toISOString() })
      .eq('id', operationId);
    if (result.error) throw result.error;
    return { ...state, status: 'paused' };
  }

  if (opts?.retryFailed) {
    state.rows.forEach((row) => {
      if (row.status === 'failed') {
        row.status = 'pending';
        delete row.error;
      }
    });
  }
  if (opts?.incrementAutoRetry) {
    state.autoRetryCount = (state.autoRetryCount ?? 0) + 1;
  }
  delete state.error;

  const lease = new Date(Date.now() + 90_000).toISOString();
  const claim = await a
    .from('drive_media_operations')
    .update({ status: 'running', expires_at: lease, updated_at: new Date().toISOString() })
    .eq('id', operationId)
    .eq('updated_at', op.updated_at)
    .neq('status', 'running')
    .select('id');
  if (claim.error || !claim.data?.length) throw new Error('العملية مشغولة؛ حدّث السجل');

  const start = Date.now();
  const budgetMs = opts?.budgetMs ?? 18_000;
  const maxBatch = opts?.maxBatch ?? 25;

  try {
    if (op.kind === 'repair') {
      const locations = await Promise.all([storageFiles(a, 'store-images'), storageFiles(a, 'store-media')]);
      const required = state.scope !== 'all' ? new Set([...(await references(a))].map(originalImagePath)) : null;
      for (const row of state.rows.filter((x) => x.status === 'pending').slice(0, 10)) {
        if (Date.now() - start > budgetMs) break;
        if ((state.scope !== 'all' && !required?.has(row.path)) || row.path.startsWith('products/thumbs/')) {
          row.status = 'skipped';
          row.error = 'ليس أصلاً مطلوباً؛ تم التخطي';
        } else {
          await repairRow(a, row, locations, state.files);
        }
      }
    } else {
      const folder = state.folder ?? (await ensureImageFolder());
      state.folder = folder;
      const freshFiles = await readFiles(folder);
      const byPath = new Map<string, DriveFile[]>();
      for (const f of freshFiles) {
        const p = drivePath(f);
        const list = byPath.get(p);
        if (list) list.push(f);
        else byPath.set(p, [f]);
      }
      const batch = state.rows.filter((x) => x.status === 'pending').slice(0, maxBatch);
      let idx = 0;
      const worker = async () => {
        while (idx < batch.length && Date.now() - start < budgetMs) {
          const row = batch[idx++];
          if (!row) continue;
          try {
            const exact = byPath.get(row.path) ?? [];
            const same = pickDriveFile(exact);
            if (exact.length > 1 && !same) throw new Error('نسخ مختلفة لنفس المسار');
            const bytes = await downloadStoreOriginal(a, row.path, row.privateOK);
            const changed = await uploadImage(row.path, bytes, folder, same);
            row.status = changed ? 'success' : 'skipped';
            delete row.error;
          } catch (e) {
            row.status = 'failed';
            row.error = e instanceof Error ? e.message : 'فشل';
          }
        }
      };
      await Promise.all([worker(), worker(), worker()]);
    }
  } catch (e) {
    state.error = e instanceof Error ? e.message : 'فشل تنفيذ الدفعة';
    await a
      .from('drive_media_operations')
      .update({ state: state as never, status: 'paused', updated_at: new Date().toISOString() })
      .eq('id', operationId);
    throw e;
  }

  state.success = state.rows.filter((x) => x.status === 'success').length;
  state.skipped = state.rows.filter((x) => x.status === 'skipped').length;
  state.failed = state.rows.filter((x) => x.status === 'failed').length;
  state.remaining = state.rows.filter((x) => x.status === 'pending' || x.status === 'failed').length;
  state.checked = state.success + state.skipped + state.failed;
  const pending = state.rows.some((x) => x.status === 'pending');
  const status: 'paused' | 'partial' | 'completed' = pending ? 'paused' : state.failed ? 'partial' : 'completed';

  const saved = await a
    .from('drive_media_operations')
    .update({ state: state as never, status, updated_at: new Date().toISOString() })
    .eq('id', operationId);
  if (saved.error) throw saved.error;
  return { ...state, status };
}

export type BackgroundDriveSyncResult =
  | { handled: false; reason: 'operation_running' | 'no_queued_sync' }
  | {
      handled: true;
      operationId: string;
      status: 'paused' | 'partial' | 'completed';
      uploaded: number;
      skipped: number;
      failed: number;
      remaining: number;
      total: number;
      autoRetryCount: number;
    };

export async function continueBackgroundDriveSync(a?: Admin): Promise<BackgroundDriveSyncResult> {
  const client = a ?? (await adminClient());
  const nowIso = new Date().toISOString();

  await client
    .from('drive_media_operations')
    .update({ status: 'paused', updated_at: nowIso })
    .eq('status', 'running')
    .lt('expires_at', nowIso);

  const active = await client
    .from('drive_media_operations')
    .select('id')
    .eq('status', 'running')
    .limit(1);
  if (active.error) throw active.error;
  if (active.data && active.data.length > 0) {
    return { handled: false, reason: 'operation_running' };
  }

  const candidates = await client
    .from('drive_media_operations')
    .select('id, state, status')
    .eq('kind', 'sync')
    .in('status', ['paused', 'partial'])
    .order('created_at', { ascending: false })
    .limit(5);
  if (candidates.error) throw candidates.error;

  for (const op of candidates.data ?? []) {
    const state = op.state as unknown as DriveOperationState | null;
    if (!state || !Array.isArray(state.rows) || state.rows.length === 0) continue;

    const hasPending = state.rows.some((row) => row.status === 'pending');
    const hasFailed = state.rows.some((row) => row.status === 'failed');
    const retries = state.autoRetryCount ?? 0;
    const shouldAutoRetryFailed = !hasPending && hasFailed && retries < MAX_BACKGROUND_AUTO_RETRIES;

    if (!hasPending && !shouldAutoRetryFailed) continue;

    const beforeSuccess = state.success ?? 0;
    const beforeSkipped = state.skipped ?? 0;
    const res = await stepQueuedDriveOperation(client, op.id, {
      retryFailed: shouldAutoRetryFailed,
      incrementAutoRetry: shouldAutoRetryFailed,
      budgetMs: 20_000,
      maxBatch: 30,
    });

    return {
      handled: true,
      operationId: op.id,
      status: res.status,
      uploaded: Math.max(0, res.success - beforeSuccess),
      skipped: Math.max(0, res.skipped - beforeSkipped),
      failed: res.failed,
      remaining: res.remaining,
      total: res.expected,
      autoRetryCount: res.autoRetryCount ?? retries,
    };
  }

  return { handled: false, reason: 'no_queued_sync' };
}