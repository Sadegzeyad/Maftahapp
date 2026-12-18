export type DriveFile = { id: string; name: string; mimeType: string; size?: string; modifiedTime?: string; md5Checksum?: string; appProperties?: Record<string, string> };
const folders = new Set(['products', 'categories', 'banners', 'branding', 'payments', 'settings', 'themes', 'brands', 'variants', 'watermarks']);
export function safeImagePath(path: string): boolean {
  return path.length <= 500 && !/[\\%?#\x00-\x1f]/.test(path) && path.split('/').every(p => p && p !== '.' && p !== '..') && folders.has(path.split('/')[0] ?? '') && /\.(webp|png|jpe?g|gif|avif)$/i.test(path);
}
export function drivePath(file: DriveFile): string { return file.appProperties?.['storePath'] ?? file.name.replace(/___/g, '/'); }
export async function allDrivePages(read: (token?: string) => Promise<{ files?: DriveFile[]; nextPageToken?: string }>): Promise<DriveFile[]> {
  const files: DriveFile[] = []; const seen = new Set<string>(); let token: string | undefined;
  do { const page = await read(token); if (!Array.isArray(page.files)) throw new Error('جرد غير مكتمل'); files.push(...page.files); token = page.nextPageToken; if (token && seen.has(token)) throw new Error('ترقيم متكرر'); if (token) seen.add(token); } while (token);
  return [...new Map(files.map(f => [f.id, f])).values()];
}
export function inventoryCounts(files: DriveFile[]) {
  const images = files.filter(f => f.mimeType.startsWith('image/'));
  return { images: images.length, other: files.length - images.length, bytes: files.reduce((n, f) => n + Number(f.size || 0), 0) };
}
export function trustedThumbnail(path: string, available: ReadonlySet<string>, registered: ReadonlySet<string>): string | null {
  if (!path.startsWith('products/') || path.startsWith('products/thumbs/')) return null;
  const thumb = `products/thumbs/${path.slice(9)}`;
  return available.has(thumb) && registered.has(thumb) ? thumb : null;
}
export function imageMime(bytes: Uint8Array): string | null {
  const text = (a: number, b: number) => String.fromCharCode(...bytes.slice(a, b));
  if (bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255) return 'image/jpeg';
  if (bytes[0] === 137 && text(1, 4) === 'PNG' && bytes[4] === 13 && bytes[5] === 10 && bytes[6] === 26 && bytes[7] === 10) return 'image/png';
  if (text(0, 6) === 'GIF87a' || text(0, 6) === 'GIF89a') return 'image/gif';
  if (text(0, 4) === 'RIFF' && text(8, 12) === 'WEBP') return 'image/webp';
  if (text(4, 8) === 'ftyp' && ['avif', 'avis'].includes(text(8, 12))) return 'image/avif';
  return null;
}
export function validateImage(path: string, bytes: Uint8Array): string {
  const mime = imageMime(bytes); const ext = path.split('.').pop()?.toLowerCase();
  const expected: Record<string, string> = { jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp', gif: 'image/gif', avif: 'image/avif' };
  if (!safeImagePath(path) || !mime || expected[ext ?? ''] !== mime || bytes.length > 20 * 1024 * 1024) throw new Error('مسار أو محتوى صورة غير مسموح');
  return mime;
}
export function outcome(privateOK: boolean, publicOK: boolean) { return privateOK && publicOK ? 'success' : 'failed'; }
export type RepairScope = 'missing' | 'alternative' | 'public' | 'selected' | 'all';
/** Drive often holds byte-identical duplicates of one path; treat them as one source. */
export function pickDriveFile<T extends { md5Checksum?: string; size?: string }>(list?: T[]): T | undefined {
  if (!list?.length) return undefined;
  const first = list[0]!; const key = (f: T) => f.md5Checksum ?? `size:${f.size ?? ''}`;
  return list.every(f => key(f) === key(first)) ? first : undefined;
}
/** Pick the canonical Drive folder when duplicate folders share the same name (most files, then newest). */
export function pickPreferredFolder(list: { id: string; n: number; modifiedTime?: string }[]): string | null {
  return [...list].sort((a, b) => b.n - a.n || String(b.modifiedTime ?? '').localeCompare(String(a.modifiedTime ?? '')))[0]?.id ?? null;
}
export function repairTargets<T extends { path: string; required?: boolean; issue?: string | undefined; source: string; privateOK: boolean; publicOK: boolean }>(rows: T[], scope: RepairScope, paths: string[] = []): T[] {
  if (scope === 'all') return rows.filter(r => (!r.privateOK || !r.publicOK) && ['drive', 'private', 'public'].includes(r.source) && !r.path.startsWith('products/thumbs/'));
  return rows.filter(r => r.required && (!r.privateOK || !r.publicOK) && ['drive', 'private', 'public'].includes(r.source) && (scope === 'selected' ? paths.includes(r.path) : r.issue === scope));
}
/** Select all store images (from either private or public bucket, excluding derived thumbnails) and mark them pending for Drive sync. */
export function syncTargets<T extends { path: string; privateOK: boolean; publicOK: boolean; status: 'pending' | 'success' | 'failed' | 'skipped'; error?: string }>(rows: T[]): T[] {
  return rows
    .filter(r => (r.privateOK || r.publicOK) && !r.path.startsWith('products/thumbs/') && safeImagePath(r.path))
    .map(r => {
      const next = { ...r, status: 'pending' as const };
      delete next.error;
      return next;
    });
}
export function canTrash(file: DriveFile, folderId: string, parentIds: string[], verifiedReplacement: boolean): boolean { return parentIds.includes(folderId) && safeImagePath(drivePath(file)) && file.mimeType.startsWith('image/') && verifiedReplacement; }