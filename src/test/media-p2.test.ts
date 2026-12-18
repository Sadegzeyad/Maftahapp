import { mkdtemp, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { isAllowedPublicFolder, normalizeMediaPath } from "@/lib/media-url";
import { safeImagePath } from "@/lib/drive-media-rules";
import { publicMediaUrl } from "@/lib/store";
import { buildFallbackPaths } from "@/lib/image-pipeline";
import {
  deleteFromBothBucketsIfUnreferenced,
  PRIVATE_MEDIA_BUCKET,
  PUBLIC_MEDIA_BUCKET,
  type DualBucketStorageClient,
} from "@/lib/media-storage.server";
import {
  getLocalMediaMirrorDir,
  isServerlessRuntime,
  mirrorBytesToLocal,
  readLocalMirrorBytes,
  removeLocalMirrorFile,
  resolveLocalMirrorPath,
} from "@/lib/local-media-mirror.server";

function createFakeStorage(initial: Record<string, Record<string, Uint8Array>>) {
  const buckets: Record<string, Map<string, Uint8Array>> = {
    [PUBLIC_MEDIA_BUCKET]: new Map(Object.entries(initial[PUBLIC_MEDIA_BUCKET] ?? {})),
    [PRIVATE_MEDIA_BUCKET]: new Map(Object.entries(initial[PRIVATE_MEDIA_BUCKET] ?? {})),
  };
  const removed: Array<{ bucket: string; paths: string[] }> = [];

  const client: DualBucketStorageClient = {
    storage: {
      from: (bucket: string) => ({
        upload: async (p: string, body: Uint8Array) => {
          buckets[bucket]?.set(p, body);
          return { error: null };
        },
        download: async (p: string) => {
          const bytes = buckets[bucket]?.get(p);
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

describe("P2 watermarks unification", () => {
  const originalCdn = process.env["MEDIA_CDN_URL"];

  afterEach(() => {
    if (originalCdn === undefined) delete process.env["MEDIA_CDN_URL"];
    else process.env["MEDIA_CDN_URL"] = originalCdn;
  });

  it("allows watermarks across media-url, Drive rules, and CDN publicMediaUrl", () => {
    process.env["MEDIA_CDN_URL"] = "https://cdn.store.example";
    expect(isAllowedPublicFolder("watermarks")).toBe(true);
    expect(normalizeMediaPath("store-media/watermarks/brand.png")).toBe("watermarks/brand.png");
    expect(safeImagePath("watermarks/brand.png")).toBe(true);
    expect(publicMediaUrl("watermarks/brand.png", "card")).toBe(
      "https://cdn.store.example/watermarks/brand.png",
    );
  });
});

describe("P2 reference-checked safe media deletion", () => {
  it("refuses to delete a file still referenced in DB", async () => {
    const bytes = new Uint8Array([1, 2, 3]);
    const { client, buckets, removed } = createFakeStorage({
      [PUBLIC_MEDIA_BUCKET]: { "products/shared.webp": bytes },
      [PRIVATE_MEDIA_BUCKET]: { "products/shared.webp": bytes },
    });

    const res = await deleteFromBothBucketsIfUnreferenced(
      client,
      "products/shared.webp",
      new Set(["products/shared.webp"]),
    );

    expect(res).toEqual({
      path: "products/shared.webp",
      deleted: false,
      stillReferenced: true,
    });
    expect(removed).toEqual([]);
    expect(buckets[PUBLIC_MEDIA_BUCKET]?.has("products/shared.webp")).toBe(true);
    expect(buckets[PRIVATE_MEDIA_BUCKET]?.has("products/shared.webp")).toBe(true);
  });

  it("deletes unreferenced media from both buckets and rejects receipts", async () => {
    const bytes = new Uint8Array([4, 5, 6]);
    const { client, buckets } = createFakeStorage({
      [PUBLIC_MEDIA_BUCKET]: { "variants/old.webp": bytes },
      [PRIVATE_MEDIA_BUCKET]: { "variants/old.webp": bytes },
    });

    const res = await deleteFromBothBucketsIfUnreferenced(
      client,
      "store-images/variants/old.webp",
      new Set(["products/other.webp"]),
    );

    expect(res).toEqual({
      path: "variants/old.webp",
      deleted: true,
      stillReferenced: false,
    });
    expect(buckets[PUBLIC_MEDIA_BUCKET]?.has("variants/old.webp")).toBe(false);
    expect(buckets[PRIVATE_MEDIA_BUCKET]?.has("variants/old.webp")).toBe(false);

    await expect(
      deleteFromBothBucketsIfUnreferenced(client, "receipts/order-99.jpg", new Set()),
    ).rejects.toThrow();
  });
});

describe("P2 storefront fallback chain builder", () => {
  it("deduplicates and preserves fallback priority order", () => {
    expect(
      buildFallbackPaths(
        ["products/p2.webp", "  ", "products/p2.webp"],
        null,
        "categories/c1.webp",
        "categories/c1-cover.webp",
        "categories/c1.webp",
      ),
    ).toEqual(["products/p2.webp", "categories/c1.webp", "categories/c1-cover.webp"]);
  });
});

describe("P2 opt-in hybrid local media mirror", () => {
  it("disables local mirror automatically on serverless runtimes unless explicitly allowed", () => {
    expect(isServerlessRuntime({ VERCEL: "1" })).toBe(true);
    expect(getLocalMediaMirrorDir({ LOCAL_MEDIA_MIRROR_DIR: "/tmp/media", VERCEL: "1" })).toBeNull();
    expect(
      getLocalMediaMirrorDir({
        LOCAL_MEDIA_MIRROR_DIR: "/tmp/media",
        VERCEL: "1",
        LOCAL_MEDIA_MIRROR_ALLOW_SERVERLESS: "true",
      }),
    ).toBe(path.resolve("/tmp/media"));
    expect(getLocalMediaMirrorDir({ LOCAL_MEDIA_MIRROR_DIR: "/tmp/media" })).toBe(
      path.resolve("/tmp/media"),
    );
  });

  it("blocks path traversal and receipts in resolveLocalMirrorPath", () => {
    expect(resolveLocalMirrorPath("/tmp/mirror", "products/a.webp")).toBe(
      path.resolve("/tmp/mirror", "products/a.webp"),
    );
    expect(resolveLocalMirrorPath("/tmp/mirror", "products/../etc/passwd")).toBeNull();
    expect(resolveLocalMirrorPath("/tmp/mirror", "receipts/private.jpg")).toBeNull();
  });

  it("atomically mirrors, reads, and removes files when enabled locally", async () => {
    const tmpRoot = await mkdtemp(path.join(os.tmpdir(), "ehab-media-mirror-"));
    const env = { LOCAL_MEDIA_MIRROR_DIR: tmpRoot };
    const bytes = new Uint8Array([11, 22, 33, 44]);

    try {
      const mirrored = await mirrorBytesToLocal("watermarks/logo.png", bytes, env);
      expect(mirrored.mirrored).toBe(true);

      const readBack = await readLocalMirrorBytes("watermarks/logo.png", env);
      expect(readBack).toEqual(bytes);

      const removed = await removeLocalMirrorFile("watermarks/logo.png", env);
      expect(removed).toBe(true);
      expect(await readLocalMirrorBytes("watermarks/logo.png", env)).toBeNull();
    } finally {
      await rm(tmpRoot, { recursive: true, force: true });
    }
  });
});
