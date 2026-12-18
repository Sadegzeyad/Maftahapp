import { normalizeMediaPath } from "@/lib/media-url";
import { mirrorBytesToLocal, removeLocalMirrorFile } from "@/lib/local-media-mirror.server";

export const PRIVATE_MEDIA_BUCKET = "store-images";
export const PUBLIC_MEDIA_BUCKET = "store-media";

type StorageBucketApi = {
  upload: (
    path: string,
    body: Uint8Array,
    options: { contentType: string; upsert: boolean; cacheControl?: string },
  ) => Promise<{ error: { message?: string } | null }>;
  download: (path: string) => Promise<{ data: Blob | null; error: { message?: string } | null }>;
  remove: (paths: string[]) => Promise<{ error: { message?: string } | null }>;
};

export type DualBucketStorageClient = {
  storage: {
    from: (bucket: string) => StorageBucketApi;
  };
};

/**
 * Uploads a validated catalog image atomically to both `store-media` (public CDN)
 * and `store-images` (private master). If the second write fails, rolls back the first
 * and throws an explicit error so DB records never point to half-written storage objects.
 * Optionally mirrors a copy to `LOCAL_MEDIA_MIRROR_DIR` in local/self-hosted environments.
 */
export async function uploadToBothBuckets(
  client: DualBucketStorageClient,
  rawPath: string,
  bytes: Uint8Array,
  contentType: string,
  options: { upsert?: boolean; cacheControl?: string } = {},
): Promise<string> {
  const path = normalizeMediaPath(rawPath);
  if (!path) {
    throw new Error("مسار التخزين غير مسموح");
  }

  const upsert = Boolean(options.upsert);
  const cacheControl = options.cacheControl ?? "31536000";

  const publicRes = await client.storage
    .from(PUBLIC_MEDIA_BUCKET)
    .upload(path, bytes, { contentType, upsert, cacheControl });

  if (publicRes.error) {
    throw new Error(publicRes.error.message || "تعذر حفظ الصورة في التخزين العام");
  }

  const privateRes = await client.storage
    .from(PRIVATE_MEDIA_BUCKET)
    .upload(path, bytes, { contentType, upsert, cacheControl });

  if (privateRes.error) {
    if (!upsert) {
      await client.storage
        .from(PUBLIC_MEDIA_BUCKET)
        .remove([path])
        .catch(() => undefined);
    }
    throw new Error(privateRes.error.message || "تعذر حفظ النسخة الاحتياطية للصورة");
  }

  // نسخة محلية اختيارية فقط عند تفعيل LOCAL_MEDIA_MIRROR_DIR خارج بيئات السيرفرلس
  await mirrorBytesToLocal(path, bytes);

  return path;
}

/**
 * Deletes a catalog image from both `store-images` and `store-media` ONLY if it is
 * not referenced by any active or archived record in `referencedPaths`.
 */
export async function deleteFromBothBucketsIfUnreferenced(
  client: DualBucketStorageClient,
  rawPath: string,
  referencedPaths: ReadonlySet<string>,
): Promise<{ path: string; deleted: boolean; stillReferenced: boolean }> {
  const path = normalizeMediaPath(rawPath);
  if (!path) {
    throw new Error("مسار الصورة غير مسموح للحذف");
  }
  if (referencedPaths.has(path)) {
    return { path, deleted: false, stillReferenced: true };
  }

  const [privateRes, publicRes] = await Promise.all([
    client.storage.from(PRIVATE_MEDIA_BUCKET).remove([path]),
    client.storage.from(PUBLIC_MEDIA_BUCKET).remove([path]),
  ]);

  if (privateRes.error && publicRes.error) {
    throw new Error(
      privateRes.error.message || publicRes.error.message || "تعذر حذف الصورة من التخزين",
    );
  }

  await removeLocalMirrorFile(path);
  return { path, deleted: true, stillReferenced: false };
}

/**
 * Downloads a catalog image from `store-images` first, falling back to `store-media`
 * if only the public copy exists.
 */
export async function downloadFromAnyBucket(
  client: DualBucketStorageClient,
  rawPath: string,
): Promise<{ bytes: Uint8Array; contentType: string; bucket: string }> {
  const path = normalizeMediaPath(rawPath);
  if (!path) {
    throw new Error("مسار الصورة غير صالح");
  }

  let lastError = "تعذر قراءة الصورة من التخزين";
  for (const bucket of [PRIVATE_MEDIA_BUCKET, PUBLIC_MEDIA_BUCKET] as const) {
    const { data, error } = await client.storage.from(bucket).download(path);
    if (!error && data) {
      return {
        bytes: new Uint8Array(await data.arrayBuffer()),
        contentType: data.type || "image/jpeg",
        bucket,
      };
    }
    if (error?.message) lastError = error.message;
  }

  throw new Error(lastError);
}
