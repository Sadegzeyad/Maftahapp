import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { IMAGE_PATH_CACHE_TTL, isAllowedStoreImage } from "@/lib/image-pipeline";

const inputSchema = z.object({
  paths: z.array(z.string().trim().min(1).max(500)).max(100),
  size: z.enum(["card", "detail"]).optional(),
});

const SIZE_WIDTH = { card: 300, detail: 900 } as const;
const SIGN_SECONDS = 60 * 60 * 24 * 7;
const sizedCache = new Map<string, { url: string; exp: number }>();

const PUBLIC_FOLDERS = new Set([
  "products",
  "variants",
  "categories",
  "banners",
  "branding",
  "brands",
  "payments",
  "settings",
  "themes",
]);

function normalizeAllowedPath(value: string): string {
  return value
    .trim()
    .replace(/^\/+/, "")
    .replace(/^(?:store-images|store-media)\//, "");
}

function addValue(allowed: Set<string>, value: unknown) {
  if (typeof value === "string" && value && !value.startsWith("http")) {
    const clean = normalizeAllowedPath(value);
    if (clean) allowed.add(clean);
  }
  if (Array.isArray(value)) value.forEach((item) => addValue(allowed, item));
}

type Admin = (typeof import("@/integrations/supabase/client.server"))["supabaseAdmin"];
const CACHE_TTL = IMAGE_PATH_CACHE_TTL;
let cache: { at: number; paths: Set<string> } | null = null;

/** يجمع مسارات الصور المعتمدة من الجداول التسعة (مكلف؛ لذلك يُخزَّن مؤقتاً). */
async function loadAllowed(admin: Admin): Promise<Set<string>> {
  const results = await Promise.all([
    admin.from("products").select("images").eq("status", true),
    admin.from("categories").select("image,cover_image").eq("is_active", true),
    admin.from("brands").select("image").eq("is_active", true),
    admin.from("banners").select("image").eq("is_active", true),
    admin.from("payment_methods").select("icon").eq("is_active", true),
    admin
      .from("store_settings")
      .select("logo,og_image,hero_image,store_image,ios_badge_image,android_badge_image")
      .limit(1),
    admin.from("themes").select("thumbnail"),
    admin.from("product_option_values").select("images,swatch"),
    admin.from("product_colors").select("swatch_image_url"),
  ]);
  const allowed = new Set<string>();
  for (const result of results) {
    for (const row of (result.data ?? []) as Record<string, unknown>[]) {
      Object.values(row).forEach((value) => addValue(allowed, value));
    }
  }
  return allowed;
}

/**
 * صلاحية 15 ثانية؛ تُراجع المسارات الجديدة فوراً دون توسيع الوصول للإيصالات.
 */
async function getAllowedPaths(admin: Admin, requested: string[]): Promise<Set<string>> {
  const now = Date.now();
  if (!cache || now - cache.at > CACHE_TTL) cache = { at: now, paths: await loadAllowed(admin) };
  let current = cache;
  const missing = [...new Set(requested)].filter((p) => !isAllowedStoreImage(p, current.paths));
  if (missing.length === 0) return current.paths;
  const prod = missing.filter((p) => p.startsWith("products/"));
  const cats = missing.filter((p) => p.startsWith("categories/") || p.startsWith("brands/"));
  if (prod.length) {
    const { data } = await admin.from("products").select("images").eq("status", true).overlaps("images", prod);
    (data ?? []).forEach((r) => addValue(current.paths, r.images));
  }
  if (cats.length) {
    const list = cats.map((c) => `"${c.replace(/"/g, "")}"`).join(",");
    const [{ data: catData }, { data: brandData }] = await Promise.all([
      admin
        .from("categories")
        .select("image,cover_image")
        .eq("is_active", true)
        .or(`image.in.(${list}),cover_image.in.(${list})`),
      admin.from("brands").select("image").eq("is_active", true).in("image", cats),
    ]);
    (catData ?? []).forEach((r) => Object.values(r).forEach((v) => addValue(current.paths, v)));
    (brandData ?? []).forEach((r) => addValue(current.paths, r.image));
  }
  // Includes new option images/swatches, branding and banners, not only product.images.
  if (missing.some((p) => !current.paths.has(p))) {
    current = { at: Date.now(), paths: await loadAllowed(admin) };
    cache = current;
  }
  return current.paths;
}

/** يمنح روابط مؤقتة لصور واجهة المتجر فقط، ولا يتيح الإيصالات أو صور الحسابات. */
export const signPublicStoreImages = createServerFn({ method: "POST" })
  .inputValidator((input: unknown) => inputSchema.parse(input))
  .handler(async ({ data }): Promise<Record<string, string>> => {
    const requested = [...new Set(data.paths.map(normalizeAllowedPath))].filter((path) => {
      const folder = path.split("/", 1)[0];
      return folder ? PUBLIC_FOLDERS.has(folder) : false;
    });
    if (requested.length === 0) return {};

    const { normalizeSupabaseRuntimeEnv } = await import("@/lib/supabase-runtime.server");
    const runtime = normalizeSupabaseRuntimeEnv();
    if (!runtime.url || !runtime.serviceRoleKey) {
      console.error("[public-images] إعدادات قاعدة البيانات غير متوفرة؛ تُعرض الصور الافتراضية");
      return {};
    }
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const allowed = await getAllowedPaths(supabaseAdmin, requested);

    // المصغر المسجل صراحة معتمد مباشرة؛ والمصغر القديم يتطلب اعتماد مسار الأصل.
    const safePaths = requested.filter((path) => isAllowedStoreImage(path, allowed));
    if (safePaths.length === 0) return {};
    const transformsEnabled =
      import.meta.env["VITE_SUPABASE_IMAGE_TRANSFORMS"] === "true" ||
      process.env["SUPABASE_IMAGE_TRANSFORMS"] === "true";
    if (data.size && transformsEnabled) {
      const width = SIZE_WIDTH[data.size];
      const now = Date.now();
      const out: Record<string, string> = {};
      await Promise.all(safePaths.map(async (path) => {
        const key = `${path}|${data.size}`;
        const hit = sizedCache.get(key);
        if (hit && hit.exp > now) { out[path] = hit.url; return; }
        const { data: one } = await supabaseAdmin.storage.from("store-images")
          .createSignedUrl(path, SIGN_SECONDS, { transform: { width, resize: "contain", quality: 75 } });
        if (one?.signedUrl) {
          out[path] = one.signedUrl;
          sizedCache.set(key, { url: one.signedUrl, exp: now + (SIGN_SECONDS - 3600) * 1000 });
        }
      }));
      if (sizedCache.size > 5000) sizedCache.clear();
      // Unsized fallback for paths the transform could not sign.
      const rest = safePaths.filter((path) => !out[path]);
      if (rest.length) {
        const { data: plain } = await supabaseAdmin.storage.from("store-images").createSignedUrls(rest, SIGN_SECONDS);
        (plain ?? []).forEach((i) => { if (i.path && i.signedUrl) out[i.path] = i.signedUrl; });
      }
      return out;
    }
    const { data: signed, error } = await supabaseAdmin.storage
      .from("store-images")
      .createSignedUrls(safePaths, 60 * 60 * 24 * 7);
    if (error) throw new Error("تعذّر تحميل صور المتجر");

    return Object.fromEntries(
      (signed ?? [])
        .filter((item) => item.path && item.signedUrl)
        .map((item) => [item.path as string, item.signedUrl as string]),
    );
  });
