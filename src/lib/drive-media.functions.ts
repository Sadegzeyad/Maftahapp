import { createServerFn } from '@tanstack/react-start';
import { z } from 'zod';
import { requireAdminCaller } from './caller.server';
import type { DriveOperationState, MediaRow } from './drive-media.server';
import { repairTargets, syncTargets } from './drive-media-rules';

export const inspectDriveMedia = createServerFn({ method: 'GET' }).handler(async () => { await requireAdminCaller(); return (await import('./drive-media.server')).inventory(); });
export const previewDriveImage = createServerFn({ method: 'POST' }).inputValidator((i: unknown) => z.object({ id: z.string().min(1).max(200) }).parse(i)).handler(async ({ data }) => { await requireAdminCaller(); return (await import('./drive-media.server')).thumbnail(data.id); });
export const listDriveOperations = createServerFn({ method: 'GET' }).handler(async () => { await requireAdminCaller(); const a = await (await import('./drive-media.server')).adminClient(); const { data, error } = await a.from('drive_media_operations').select('*').order('created_at', { ascending: false }).limit(30); if (error) throw error; return data; });
export const testIsolatedDriveImage = createServerFn({ method: 'POST' }).handler(async () => {
  await requireAdminCaller(); const s = await import('./drive-media.server'); const inv = await s.inventory(); const a = await s.adminClient();
  let product: { id: string; sku: string | null; slug: string; images: string[] } | undefined;
  let source: MediaRow | undefined;
  for (let offset = 0; !source; offset += 500) {
    const r = await a.from('products').select('id,sku,slug,images').eq('status', true).range(offset, offset + 499); if (r.error) throw r.error;
    for (const p of r.data ?? []) { source = inv.rows.find(row => row.fileId && p.images?.includes(row.path) && !row.path.startsWith('products/thumbs/')); if (source) { product = p; break; } }
    if (!r.data?.length || r.data.length < 500) break;
  }
  if (!source?.fileId || !product) throw new Error('لا صورة أصلية مطابقة لمنتج متاح في Drive');
  const bytes = await s.downloadDrive(source.fileId, source.path);
  const { validateImage } = await import('./drive-media-rules');
  const path = `products/drive-test/${crypto.randomUUID()}.${source.path.split('.').pop()}`;
  const saved = await a.storage.from('store-images').upload(path, bytes, { upsert: false, contentType: validateImage(path, bytes) }); if (saved.error) throw saved.error;
  const row: MediaRow = { path, source: 'private', privateOK: true, publicOK: false, status: 'pending' };
  await s.repairRow(a, row); if (row.status !== 'success') throw new Error(row.error ?? 'فشل إكمال العام');
  const publicRead = await a.storage.from('store-media').download(path); if (publicRead.error || !publicRead.data) throw new Error('فشل قراءة النسخة العامة');
  const copy = new Uint8Array(await publicRead.data.arrayBuffer()); if (copy.length !== bytes.length || copy.some((b, i) => b !== bytes[i])) throw new Error('النسخة العامة غير مطابقة');
  return { path, productId: product.id, productRef: product.sku || product.slug, bytes: bytes.length, sourcePath: source.path };
});
export const startDriveOperation = createServerFn({ method: 'POST' }).inputValidator((i: unknown) => z.object({ kind: z.enum(['repair', 'sync']), scope: z.enum(['missing', 'alternative', 'public', 'selected', 'all']).optional(), paths: z.array(z.string().max(500)).max(500).optional() }).parse(i)).handler(async ({ data }) => {
  const caller = await requireAdminCaller(); const s = await import('./drive-media.server'); const a = await s.adminClient(); const now = new Date().toISOString();
  const expired = await a.from('drive_media_operations').update({ status: 'paused', updated_at: now }).eq('status', 'running').lt('expires_at', now); if (expired.error) throw expired.error;
  const locked = await a.from('drive_media_operations').insert({ owner_id: caller.userId, kind: data.kind, state: {}, status: 'running' }).select('id').single(); if (locked.error) throw new Error('عملية أخرى قيد التنفيذ');
  try {
    const inv = await s.inventory();
    if (data.kind === 'repair' && !data.scope) throw new Error('حدد نوع الصور المطلوب استعادتها');
    const folder = data.kind === 'sync' ? (inv.folder ?? (await s.ensureImageFolder())) : inv.folder;
    const rows = data.kind === 'repair'
      ? repairTargets(inv.rows, data.scope ?? 'selected', data.paths)
      : syncTargets(inv.rows);
    if (!rows.length) {
      throw new Error(data.kind === 'sync' ? 'لا توجد صور في المخزن لمزامنتها' : 'لا صور قابلة للاستعادة ضمن الاختيار');
    }
    const state: DriveOperationState = {
      scope: data.scope,
      rows,
      folder,
      files: data.kind === 'repair' ? inv.files : [],
      checked: 0,
      success: 0,
      skipped: 0,
      failed: 0,
      remaining: rows.length,
      expected: rows.length,
      autoRetryCount: 0,
    };
    const r = await a.from('drive_media_operations').update({ state: state as never, status: 'paused', updated_at: new Date().toISOString() }).eq('id', locked.data.id); if (r.error) throw r.error;
    return locked.data.id;
  } catch (e) { await a.from('drive_media_operations').update({ status: 'failed', state: { error: e instanceof Error ? e.message : 'فشل الجرد' }, updated_at: new Date().toISOString() }).eq('id', locked.data.id); throw e; }
});
export const stepDriveOperation = createServerFn({ method: 'POST' }).inputValidator((i: unknown) => z.object({ id: z.string().uuid(), pause: z.boolean().optional(), retry: z.boolean().optional() }).parse(i)).handler(async ({ data }) => {
  const caller = await requireAdminCaller();
  const s = await import('./drive-media.server');
  const a = await s.adminClient();
  return s.stepQueuedDriveOperation(a, data.id, {
    ownerId: caller.userId,
    pause: data.pause,
    retryFailed: data.retry,
  });
});