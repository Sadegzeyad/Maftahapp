import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireAdminCaller } from "@/lib/caller.server";
import { recordAdminAudit } from "@/lib/admin/audit.server";
import { normalizeMediaPath } from "@/lib/media-url";

type Admin = (typeof import("@/integrations/supabase/client.server"))["supabaseAdmin"];
const PRIVATE_BUCKET = "store-images";
const PUBLIC_BUCKET = "store-media";
export const ORPHAN_GRACE_MS = 24 * 60 * 60 * 1000;

export type StoredFileEntry = {
  name: string;
  size: number;
  updatedAt?: string | null | undefined;
};

/** يستخرج مسار التخزين المعياري سواء كان مساراً نسبياً أو رابط Supabase Storage كاملاً. */
export function extractStoragePathFromRef(value: unknown): string {
  if (typeof value !== "string") return "";
  const trimmed = value.trim();
  if (!trimmed) return "";
  if (/^https?:\/\//i.test(trimmed)) {
    try {
      const url = new URL(trimmed);
      const match = url.pathname.match(
        /\/storage\/v1\/(?:object|render\/image)\/(?:public|sign)\/(?:store-images|store-media|product-images)\/(.+)/i,
      );
      if (!match?.[1]) return "";
      return normalizeMediaPath(decodeURIComponent(match[1]));
    } catch {
      return "";
    }
  }
  return normalizeMediaPath(trimmed);
}

/** يرشّح الصور اليتيمة القابلة للحذف الآمن: غير مرجّعة في أي جدول ومضى على رفعها 24 ساعة على الأقل. */
export function filterSafeOrphans(
  productsFiles: StoredFileEntry[],
  thumbsFiles: StoredFileEntry[],
  refs: ReadonlySet<string>,
  nowMs = Date.now(),
): { path: string; size: number }[] {
  const isOlderThanGrace = (entry: StoredFileEntry) => {
    if (!entry.updatedAt) return true;
    const ts = Date.parse(entry.updatedAt);
    if (!Number.isFinite(ts)) return true;
    return nowMs - ts >= ORPHAN_GRACE_MS;
  };

  const orphans: { path: string; size: number }[] = [];
  for (const f of productsFiles) {
    const full = `products/${f.name}`;
    if (!refs.has(full) && isOlderThanGrace(f)) {
      orphans.push({ path: full, size: f.size });
    }
  }
  for (const f of thumbsFiles) {
    const thumbPath = `products/thumbs/${f.name}`;
    const masterPath = `products/${f.name}`;
    if (!refs.has(thumbPath) && !refs.has(masterPath) && isOlderThanGrace(f)) {
      orphans.push({ path: thumbPath, size: f.size });
    }
  }
  return orphans;
}

async function listDir(a: Admin, bucket: string, dir: string): Promise<StoredFileEntry[]> {
  const out: StoredFileEntry[] = [];
  for (let o = 0; ; o += 1000) {
    const { data, error } = await a.storage.from(bucket).list(dir, { limit: 1000, offset: o });
    if (error) throw new Error(`تعذر جرد مجلد ${dir} في ${bucket}`);
    if (!data?.length) break;
    data
      .filter((f) => f.id)
      .forEach((f) =>
        out.push({
          name: f.name,
          size: Number((f.metadata as { size?: unknown } | undefined)?.size ?? 0),
          updatedAt: f.updated_at ?? f.created_at ?? null,
        }),
      );
    if (data.length < 1000) break;
  }
  return out;
}

function addRef(set: Set<string>, v: unknown) {
  if (Array.isArray(v)) {
    v.forEach((x) => addRef(set, x));
    return;
  }
  if (v && typeof v === "object") {
    const logo = (v as { logo?: unknown }).logo;
    if (typeof logo === "string") addRef(set, logo);
    return;
  }
  const clean = extractStoragePathFromRef(v);
  if (clean) set.add(clean);
}

async function fetchAllRows(
  a: Admin,
  table: string,
  columns: string,
): Promise<Record<string, unknown>[]> {
  const rows: Record<string, unknown>[] = [];
  for (let o = 0; ; o += 1000) {
    const { data, error } = await (a.from(table as never) as unknown as {
      select: (c: string) => {
        range: (from: number, to: number) => Promise<{ data: Record<string, unknown>[] | null; error: { message?: string } | null }>;
      };
    })
      .select(columns)
      .range(o, o + 999);
    if (error) throw new Error(`تعذر قراءة مراجع الصور من ${table}`);
    if (!data?.length) break;
    rows.push(...data);
    if (data.length < 1000) break;
  }
  return rows;
}

/** كل المسارات المرجعية من جميع الجداول الـ 9 (نشطة ومؤرشفة مع ترقيم كامل) — لا يُحذف أي منها. */
async function referenced(a: Admin) {
  const refs = new Set<string>();
  let productCount = 0;
  let productImageEntries = 0;
  const products = (await fetchAllRows(a, "products", "id,name,images")) as unknown as {
    id: string;
    name: string;
    images: unknown;
  }[];

  for (const p of products) {
    productCount++;
    if (Array.isArray(p.images)) {
      p.images.forEach((x) => {
        if (typeof x === "string" && x.trim()) productImageEntries++;
      });
    }
    addRef(refs, p.images);
  }

  const otherSpecs: [string, string][] = [
    ["categories", "image,cover_image"],
    ["brands", "image"],
    ["banners", "image"],
    ["payment_methods", "icon"],
    ["store_settings", "logo,og_image,hero_image,store_image,ios_badge_image,android_badge_image,watermark"],
    ["themes", "thumbnail"],
    ["product_option_values", "images,swatch"],
    ["product_colors", "swatch_image_url"],
  ];

  const otherTables = await Promise.all(
    otherSpecs.map(([table, cols]) => fetchAllRows(a, table, cols)),
  );
  for (const rows of otherTables) {
    for (const row of rows) {
      Object.values(row).forEach((v) => addRef(refs, v));
    }
  }

  return { refs, products, productCount, productImageEntries };
}

export async function collectReferencedMediaPaths(a: Admin): Promise<Set<string>> {
  const { refs } = await referenced(a);
  return refs;
}

async function analyze(a: Admin) {
  const [privP, privT, pubP, pubT, ref] = await Promise.all([
    listDir(a, PRIVATE_BUCKET, "products"),
    listDir(a, PRIVATE_BUCKET, "products/thumbs"),
    listDir(a, PUBLIC_BUCKET, "products"),
    listDir(a, PUBLIC_BUCKET, "products/thumbs"),
    referenced(a),
  ]);

  const pNames = new Set([...privP.map((f) => f.name), ...pubP.map((f) => f.name)]);
  const tNames = new Set([...privT.map((f) => f.name), ...pubT.map((f) => f.name)]);

  // ندمج ملفات الحاويتين مع أخذ أحدث updatedAt لكل ملف لتطبيق فترة السماح 24 ساعة بأمان
  const mergeByName = (first: StoredFileEntry[], second: StoredFileEntry[]) => {
    const map = new Map<string, StoredFileEntry>();
    for (const item of [...first, ...second]) {
      const prev = map.get(item.name);
      if (!prev) {
        map.set(item.name, item);
      } else {
        const prevTs = prev.updatedAt ? Date.parse(prev.updatedAt) : 0;
        const nextTs = item.updatedAt ? Date.parse(item.updatedAt) : 0;
        map.set(item.name, {
          name: item.name,
          size: Math.max(prev.size, item.size),
          updatedAt: nextTs > prevTs ? item.updatedAt : prev.updatedAt,
        });
      }
    }
    return [...map.values()];
  };

  const mergedProducts = mergeByName(privP, pubP);
  const mergedThumbs = mergeByName(privT, pubT);
  const orphans = filterSafeOrphans(mergedProducts, mergedThumbs, ref.refs);

  const missing: { id: string; name: string; path: string; inThumbs: boolean }[] = [];
  let noImages = 0;
  const brokenProductIds: string[] = [];
  for (const p of ref.products) {
    const imgs = Array.isArray(p.images)
      ? (p.images as string[]).filter((x) => typeof x === "string" && x.trim())
      : [];
    let ok = 0;
    for (const rawPath of imgs) {
      const path = extractStoragePathFromRef(rawPath) || rawPath;
      if (!path.startsWith("products/")) {
        ok++;
        continue;
      }
      const name = path.split("/").pop()!;
      const exists = path.startsWith("products/thumbs/") ? tNames.has(name) : pNames.has(name);
      if (exists) ok++;
      else missing.push({ id: p.id, name: p.name, path, inThumbs: tNames.has(name) });
    }
    if (ok === 0) {
      noImages++;
      brokenProductIds.push(p.id);
    }
  }

  return {
    productCount: ref.productCount,
    productImageEntries: ref.productImageEntries,
    referencedPaths: ref.refs.size,
    productsFolder: mergedProducts.length,
    thumbsFolder: mergedThumbs.length,
    orphanCount: orphans.length,
    orphanBytes: orphans.reduce((s, o) => s + o.size, 0),
    productsWithoutWorkingImage: noImages,
    brokenProductIds,
    missing,
    orphans,
  };
}

export type MediaAudit = Awaited<ReturnType<typeof analyze>>;

export const fetchMediaAudit = createServerFn({ method: "POST" }).handler(async () => {
  await requireAdminCaller();
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  return analyze(supabaseAdmin);
});

/** يحذف فقط الملفات اليتيمة المؤكدة بعد إعادة الفحص الكامل وفترة السماح 24 ساعة من كلتا الحاويتين. */
export const deleteOrphanImages = createServerFn({ method: "POST" })
  .inputValidator((i: unknown) => z.object({ paths: z.array(z.string().max(500)).min(1).max(500) }).parse(i))
  .handler(async ({ data }) => {
    const caller = await requireAdminCaller();
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const fresh = await analyze(supabaseAdmin);
    const allowed = new Set(fresh.orphans.map((o) => o.path));
    const safe = [...new Set(data.paths.map((p) => normalizeMediaPath(p)))].filter(
      (p) => p && allowed.has(p) && p.startsWith("products/"),
    );
    if (!safe.length) return { deleted: 0, skipped: data.paths.length };

    const [privRes, pubRes] = await Promise.all([
      supabaseAdmin.storage.from(PRIVATE_BUCKET).remove(safe),
      supabaseAdmin.storage.from(PUBLIC_BUCKET).remove(safe),
    ]);
    if (privRes.error && pubRes.error) {
      throw new Error("تعذّر حذف الملفات");
    }

    void recordAdminAudit({
      actorId: caller.userId,
      actorEmail: caller.phone || null,
      action: "media_orphans_deleted",
      targetTable: "storage",
      details: { count: safe.length, sample: safe.slice(0, 10) },
    });

    return { deleted: safe.length, skipped: data.paths.length - safe.length };
  });

/** ينسخ صور المتجر الناقصة بين المخزن الخاص والعام (حتى 200 لكل ضغطة بأولوية الأقسام والماركات والمتغيرات) بالتوازي الآمن. */
export const syncPublicMedia = createServerFn({ method: "POST" }).handler(async () => {
  await requireAdminCaller();
  const s = await import("../drive-media.server");
  const a = await s.adminClient();
  const [src, dst] = await Promise.all([
    s.storageFiles(a, PRIVATE_BUCKET),
    s.storageFiles(a, PUBLIC_BUCKET),
  ]);
  const priority = (path: string) =>
    /^(categories|brands|banners|branding|settings|payments|themes|variants)\//.test(path) ? 0 : 1;
  const missing = [...src.keys()]
    .filter((p) => !dst.has(p))
    .sort((x, y) => priority(x) - priority(y));

  const batch = missing.slice(0, 200);
  let idx = 0;
  let copied = 0;
  let failed = 0;
  const startedAt = Date.now();
  const worker = async () => {
    while (idx < batch.length && Date.now() - startedAt < 20_000) {
      const path = batch[idx++];
      if (!path) continue;
      const row: import("../drive-media.server").MediaRow = {
        path,
        source: "private",
        privateOK: true,
        publicOK: false,
        status: "pending",
      };
      await s.repairRow(a, row, [src, dst]);
      if (row.status === "success") copied++;
      else failed++;
    }
  };
  await Promise.all([worker(), worker(), worker(), worker()]);

  return {
    total: src.size,
    missing: missing.length,
    copied,
    failed,
    remaining: Math.max(0, missing.length - copied),
  };
});
