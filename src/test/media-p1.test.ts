import { afterEach, describe, expect, it, vi } from "vitest";
import {
  downloadFromAnyBucket,
  PRIVATE_MEDIA_BUCKET,
  PUBLIC_MEDIA_BUCKET,
  uploadToBothBuckets,
  type DualBucketStorageClient,
} from "@/lib/media-storage.server";
import {
  extractStoragePathFromRef,
  filterSafeOrphans,
  ORPHAN_GRACE_MS,
} from "@/lib/admin/media-audit.functions";
import { publicMediaUrl } from "@/lib/store";
import {
  continueBackgroundDriveSync,
  MAX_BACKGROUND_AUTO_RETRIES,
} from "@/lib/drive-media.server";

function createFakeStorage(opts?: {
  failPrivateUpload?: boolean;
  initial?: Record<string, Record<string, Uint8Array>>;
}) {
  const buckets: Record<string, Map<string, Uint8Array>> = {
    [PUBLIC_MEDIA_BUCKET]: new Map(Object.entries(opts?.initial?.[PUBLIC_MEDIA_BUCKET] ?? {})),
    [PRIVATE_MEDIA_BUCKET]: new Map(Object.entries(opts?.initial?.[PRIVATE_MEDIA_BUCKET] ?? {})),
  };
  const removed: Array<{ bucket: string; paths: string[] }> = [];

  const client: DualBucketStorageClient = {
    storage: {
      from: (bucket: string) => ({
        upload: async (path: string, body: Uint8Array) => {
          if (bucket === PRIVATE_MEDIA_BUCKET && opts?.failPrivateUpload) {
            return { error: { message: "private write failed" } };
          }
          buckets[bucket]?.set(path, body);
          return { error: null };
        },
        download: async (path: string) => {
          const bytes = buckets[bucket]?.get(path);
          if (!bytes) return { data: null, error: { message: "not found" } };
          return {
            data: {
              type: "image/webp",
              arrayBuffer: async () =>
                bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength),
            } as unknown as Blob,
            error: null,
          };
        },
        remove: async (paths: string[]) => {
          removed.push({ bucket, paths });
          for (const p of paths) buckets[bucket]?.delete(p);
          return { error: null };
        },
      }),
    },
  };

  return { client, buckets, removed };
}

describe("P1 media storage dual-bucket atomicity", () => {
  it("writes to both store-media and store-images on success", async () => {
    const { client, buckets } = createFakeStorage();
    const payload = new Uint8Array([1, 2, 3, 4]);

    const savedPath = await uploadToBothBuckets(client, "store-images/products/item.webp", payload, "image/webp");
    expect(savedPath).toBe("products/item.webp");
    expect(buckets[PUBLIC_MEDIA_BUCKET]?.get("products/item.webp")).toEqual(payload);
    expect(buckets[PRIVATE_MEDIA_BUCKET]?.get("products/item.webp")).toEqual(payload);
  });

  it("rolls back store-media when private master upload fails", async () => {
    const { client, buckets, removed } = createFakeStorage({ failPrivateUpload: true });
    const payload = new Uint8Array([9, 8, 7]);

    await expect(
      uploadToBothBuckets(client, "categories/cat-1.webp", payload, "image/webp"),
    ).rejects.toThrow("private write failed");

    expect(buckets[PUBLIC_MEDIA_BUCKET]?.has("categories/cat-1.webp")).toBe(false);
    expect(removed).toEqual([{ bucket: PUBLIC_MEDIA_BUCKET, paths: ["categories/cat-1.webp"] }]);
  });

  it("rejects receipts and traversal paths", async () => {
    const { client } = createFakeStorage();
    const payload = new Uint8Array([1]);

    await expect(uploadToBothBuckets(client, "receipts/order-1.jpg", payload, "image/jpeg")).rejects.toThrow();
    await expect(uploadToBothBuckets(client, "products/../secret.png", payload, "image/png")).rejects.toThrow();
  });

  it("falls back to store-media when private bucket misses the file", async () => {
    const payload = new Uint8Array([5, 6, 7]);
    const { client } = createFakeStorage({
      initial: { [PUBLIC_MEDIA_BUCKET]: { "variants/red.webp": payload } },
    });

    const result = await downloadFromAnyBucket(client, "variants/red.webp");
    expect(result.bucket).toBe(PUBLIC_MEDIA_BUCKET);
    expect(result.bytes).toEqual(payload);
  });
});

describe("P1 orphan media audit protection", () => {
  it("normalizes relative paths and full Supabase Storage URLs", () => {
    expect(extractStoragePathFromRef("store-images/products/a.jpg")).toBe("products/a.jpg");
    expect(
      extractStoragePathFromRef(
        "https://abc.supabase.co/storage/v1/object/public/store-media/variants/color%201.webp",
      ),
    ).toBe("variants/color 1.webp");
    expect(
      extractStoragePathFromRef(
        "https://abc.supabase.co/storage/v1/render/image/public/store-media/products/hero.jpg?width=300",
      ),
    ).toBe("products/hero.jpg");
    expect(extractStoragePathFromRef("receipts/private.jpg")).toBe("");
  });

  it("enforces 24h grace period and protects referenced masters and thumbnails", () => {
    const now = Date.UTC(2026, 6, 10, 12, 0, 0);
    const oldTs = new Date(now - ORPHAN_GRACE_MS - 60_000).toISOString();
    const freshTs = new Date(now - 2 * 60 * 60 * 1000).toISOString();

    const refs = new Set(["products/active.jpg"]);
    const orphans = filterSafeOrphans(
      [
        { name: "active.jpg", size: 100, updatedAt: oldTs },
        { name: "fresh-draft.jpg", size: 200, updatedAt: freshTs },
        { name: "stale-orphan.jpg", size: 300, updatedAt: oldTs },
      ],
      [
        { name: "active.jpg", size: 50, updatedAt: oldTs },
        { name: "fresh-draft.jpg", size: 60, updatedAt: freshTs },
        { name: "stale-orphan.jpg", size: 70, updatedAt: oldTs },
      ],
      refs,
      now,
    );

    expect(orphans).toEqual([
      { path: "products/stale-orphan.jpg", size: 300 },
      { path: "products/thumbs/stale-orphan.jpg", size: 70 },
    ]);
  });
});

describe("P1 publicMediaUrl CDN override and safety", () => {
  const originalCdn = process.env["MEDIA_CDN_URL"];
  const originalSupabase = process.env["SUPABASE_URL"];

  afterEach(() => {
    if (originalCdn === undefined) delete process.env["MEDIA_CDN_URL"];
    else process.env["MEDIA_CDN_URL"] = originalCdn;
    if (originalSupabase === undefined) delete process.env["SUPABASE_URL"];
    else process.env["SUPABASE_URL"] = originalSupabase;
  });

  it("uses MEDIA_CDN_URL when configured with HTTPS and blocks private folders", () => {
    process.env["MEDIA_CDN_URL"] = "https://cdn.example.com/";
    expect(publicMediaUrl("store-images/variants/size-l.webp", "card")).toBe(
      "https://cdn.example.com/variants/size-l.webp",
    );
    expect(publicMediaUrl("receipts/r1.jpg", "card")).toBeNull();
    expect(publicMediaUrl("products/../etc.png", "card")).toBeNull();
  });
});

describe("Background Drive sync queue guardrails", () => {
  it("skips when another Drive operation is actively running", async () => {
    const fakeAdmin = {
      from: vi.fn(() => ({
        update: () => ({
          eq: () => ({
            lt: async () => ({ error: null }),
          }),
        }),
        select: () => ({
          eq: () => ({
            limit: async () => ({ data: [{ id: "active-op" }], error: null }),
          }),
        }),
      })),
    };

    const res = await continueBackgroundDriveSync(fakeAdmin as never);
    expect(res).toEqual({ handled: false, reason: "operation_running" });
  });

  it("ignores partial operations that already reached MAX_BACKGROUND_AUTO_RETRIES", async () => {
    let selectCall = 0;
    const fakeAdmin = {
      from: vi.fn(() => ({
        update: () => ({
          eq: () => ({
            lt: async () => ({ error: null }),
          }),
        }),
        select: () => {
          selectCall += 1;
          if (selectCall === 1) {
            return {
              eq: () => ({
                limit: async () => ({ data: [], error: null }),
              }),
            };
          }
          return {
            eq: () => ({
              in: () => ({
                order: () => ({
                  limit: async () => ({
                    data: [
                      {
                        id: "op-exhausted",
                        status: "partial",
                        state: {
                          autoRetryCount: MAX_BACKGROUND_AUTO_RETRIES,
                          rows: [
                            {
                              path: "products/a.jpg",
                              source: "healthy",
                              privateOK: true,
                              publicOK: true,
                              status: "failed",
                            },
                          ],
                        },
                      },
                    ],
                    error: null,
                  }),
                }),
              }),
            }),
          };
        },
      })),
    };

    const res = await continueBackgroundDriveSync(fakeAdmin as never);
    expect(res).toEqual({ handled: false, reason: "no_queued_sync" });
  });
});
