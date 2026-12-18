import { test, expect, describe } from 'bun:test';
import { allDrivePages, inventoryCounts, safeImagePath, trustedThumbnail, outcome, canTrash, validateImage } from '../src/lib/drive-media-rules';
import { repairTargets } from '../src/lib/drive-media-rules';
import { originalImagePath } from '../src/lib/original-image';
test('counts all pages and separates other files', async () => {
  const files = await allDrivePages(async token => token ? { files: [{ id: '2', name: 'b', mimeType: 'text/plain', size: '7' }] } : { files: [{ id: '1', name: 'a', mimeType: 'image/png', size: '3' }], nextPageToken: 'next' });
  expect(inventoryCounts(files)).toEqual({ images: 1, other: 1, bytes: 10 });
});
test('failed page is not absence', async () => { await expect(allDrivePages(async () => { throw new Error('failed'); })).rejects.toThrow(); });
test('receipts never public', () => { expect(safeImagePath('receipts/a.png')).toBe(false); expect(safeImagePath('order-receipts/a.png')).toBe(false); });
test('unsafe paths rejected', () => { for (const p of ['products/../a.png', 'products/%2e/a.png', 'products//a.png', 'products/a.png?x=1']) expect(safeImagePath(p)).toBe(false); expect(safeImagePath('products/a.png')).toBe(true); });
test('thumbnail requires explicit registration', () => { const set = new Set(['products/thumbs/a.png']); expect(trustedThumbnail('products/a.png', set, new Set())).toBeNull(); expect(trustedThumbnail('products/a.png', set, set)).toBe('products/thumbs/a.png'); });
test('public failure remains failure', () => { expect(outcome(true, false)).toBe('failed'); expect(outcome(true, true)).toBe('success'); });
test('rebuild refuses outside folder and only copy', () => { const f = { id: '1', name: 'products___a.png', mimeType: 'image/png' }; expect(canTrash(f, 'target', ['other'], true)).toBe(false); expect(canTrash(f, 'target', ['target'], false)).toBe(false); expect(canTrash(f, 'target', ['target'], true)).toBe(true); });
test('content and extension must match', () => { const png = new Uint8Array([137,80,78,71,13,10,26,10]); expect(validateImage('products/a.png', png)).toBe('image/png'); expect(() => validateImage('products/a.jpg', png)).toThrow(); });
const repairRows = [
  { path: 'products/missing.png', required: true, issue: 'missing', source: 'drive', privateOK: false, publicOK: false },
  { path: 'products/alternative.png', required: true, issue: 'alternative', source: 'drive', privateOK: false, publicOK: false },
  { path: 'products/unused.png', required: false, issue: 'missing', source: 'drive', privateOK: false, publicOK: false },
  { path: 'products/only-thumb.png', required: true, issue: 'alternative', source: 'thumbnail', privateOK: false, publicOK: false },
  { path: 'products/public.png', required: true, issue: 'public', source: 'private', privateOK: true, publicOK: false },
];
test('missing scope restores only referenced missing originals', () => { expect(repairTargets(repairRows, 'missing').map(r => r.path)).toEqual(['products/missing.png']); });
test('alternative scope never promotes thumbnail bytes', () => { expect(repairTargets(repairRows, 'alternative').map(r => r.path)).toEqual(['products/alternative.png']); });
test('selection excludes unreferenced files', () => { expect(repairTargets(repairRows, 'selected', ['products/unused.png', 'products/public.png']).map(r => r.path)).toEqual(['products/public.png']); });
test('legacy references resolve to master without modifying input', () => { const paths = ['products/thumbs/a.webp', 'products/b.webp']; expect(paths.map(originalImagePath)).toEqual(['products/a.webp', 'products/b.webp']); expect(paths[0]).toBe('products/thumbs/a.webp'); });
describe('full Drive restore', () => {
  test('treats byte-identical duplicates as one source', async () => {
    const { pickDriveFile } = await import('../src/lib/drive-media-rules');
    expect(pickDriveFile([{ id: 'a', md5Checksum: 'x' }, { id: 'b', md5Checksum: 'x' }] as any)?.id).toBe('a');
    expect(pickDriveFile([{ id: 'a', md5Checksum: 'x' }, { id: 'b', md5Checksum: 'y' }] as any)).toBeUndefined();
  });
  test('the all scope includes Drive images even when no product references them', async () => {
    const { repairTargets } = await import('../src/lib/drive-media-rules');
    const rows = [{ path: 'products/a.webp', required: false, source: 'drive', privateOK: false, publicOK: false }, { path: 'products/b.webp', required: true, source: 'healthy', privateOK: true, publicOK: true }];
    expect(repairTargets(rows, 'all').map(r => r.path)).toEqual(['products/a.webp']);
    expect(repairTargets(rows, 'missing')).toEqual([]);
  });
});
