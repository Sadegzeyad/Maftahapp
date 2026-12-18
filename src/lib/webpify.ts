import { supabase } from "@/integrations/supabase/client";
import { webpifyStoredImage } from "@/lib/image-optimize";
import { isStorageMediaPath, type PublicMediaFolder } from "@/lib/media-url";

/**
 * تحويل جماعي لكل صور المتجر المخزّنة إلى صيغة WebP المضغوطة.
 * يتخطى الصور المحوّلة مسبقاً والروابط الخارجية، ويحدّث كل سجل فور انتهائه دون حذف الملفات القديمة.
 */
export type WebpProgress = { done: number; total: number; converted: number; failed?: number };

export type WebpTable =
  | "products"
  | "categories"
  | "banners"
  | "brands"
  | "product_option_values"
  | "product_colors"
  | "store_settings"
  | "themes"
  | "payment_methods";

export type WebpJob = {
  table: WebpTable;
  id: string;
  column: string;
  /** مسار مفرد، أو فهرس داخل مصفوفة الصور */
  index?: number;
  path: string;
  folder: PublicMediaFolder;
  all?: string[];
};

export type WebpSnapshot = {
  products?: Array<{ id: string; images?: string[] | null | undefined }> | null | undefined;
  categories?:
    | Array<{ id: string; image?: string | null | undefined; cover_image?: string | null | undefined }>
    | null
    | undefined;
  banners?: Array<{ id: string; image?: string | null | undefined }> | null | undefined;
  brands?: Array<{ id: string; image?: string | null | undefined }> | null | undefined;
  product_option_values?:
    | Array<{ id: string; images?: string[] | null | undefined; swatch?: string | null | undefined }>
    | null
    | undefined;
  product_colors?:
    | Array<{ id: string; swatch_image_url?: string | null | undefined }>
    | null
    | undefined;
  store_settings?:
    | Array<{
        id: string;
        logo?: string | null | undefined;
        hero_image?: string | null | undefined;
        og_image?: string | null | undefined;
        store_image?: string | null | undefined;
        ios_badge_image?: string | null | undefined;
        android_badge_image?: string | null | undefined;
      }>
    | null
    | undefined;
  themes?: Array<{ id: string; thumbnail?: string | null | undefined }> | null | undefined;
  payment_methods?: Array<{ id: string; icon?: string | null | undefined }> | null | undefined;
};

/**
 * يجمع مهام التحويل بشكل نقي وقابل للاختبار من كل الجداول والأعمدة المرجعية الحقيقية.
 */
export function buildWebpJobsFromSnapshot(snapshot: WebpSnapshot): WebpJob[] {
  const jobs: WebpJob[] = [];

  const pushArray = (
    table: WebpTable,
    rows: Array<{ id: string; images?: string[] | null | undefined }> | null | undefined,
    folder: PublicMediaFolder,
  ) => {
    for (const row of rows ?? []) {
      const all = Array.isArray(row.images) ? row.images : [];
      all.forEach((p, index) => {
        if (typeof p === "string" && isStorageMediaPath(p)) {
          jobs.push({ table, id: row.id, column: "images", index, path: p, folder, all });
        }
      });
    }
  };

  const pushSingle = (
    table: WebpTable,
    rows: Array<Record<string, unknown>> | null | undefined,
    column: string,
    folder: PublicMediaFolder,
  ) => {
    for (const row of rows ?? []) {
      const p = row[column];
      if (typeof p === "string" && isStorageMediaPath(p)) {
        jobs.push({ table, id: String(row["id"]), column, path: p, folder });
      }
    }
  };

  pushArray("products", snapshot.products, "products");
  pushArray("product_option_values", snapshot.product_option_values, "products");
  pushSingle("product_option_values", snapshot.product_option_values as never, "swatch", "products");
  pushSingle("product_colors", snapshot.product_colors as never, "swatch_image_url", "products");
  pushSingle("categories", snapshot.categories as never, "image", "categories");
  pushSingle("categories", snapshot.categories as never, "cover_image", "categories");
  pushSingle("banners", snapshot.banners as never, "image", "banners");
  pushSingle("brands", snapshot.brands as never, "image", "brands");
  pushSingle("store_settings", snapshot.store_settings as never, "logo", "branding");
  pushSingle("store_settings", snapshot.store_settings as never, "hero_image", "settings");
  pushSingle("store_settings", snapshot.store_settings as never, "og_image", "settings");
  pushSingle("store_settings", snapshot.store_settings as never, "store_image", "settings");
  pushSingle("store_settings", snapshot.store_settings as never, "ios_badge_image", "settings");
  pushSingle("store_settings", snapshot.store_settings as never, "android_badge_image", "settings");
  pushSingle("themes", snapshot.themes as never, "thumbnail", "themes");
  pushSingle("payment_methods", snapshot.payment_methods as never, "icon", "payments");
  return jobs;
}

async function collect(): Promise<WebpJob[]> {
  const [products, categories, banners, brands, values, colors, settings, themes, payments] =
    await Promise.all([
      supabase.from("products").select("id, images"),
      supabase.from("categories").select("id, image, cover_image"),
      supabase.from("banners").select("id, image"),
      supabase.from("brands").select("id, image"),
      supabase.from("product_option_values").select("id, images, swatch"),
      supabase.from("product_colors").select("id, swatch_image_url"),
      supabase
        .from("store_settings")
        .select("id, logo, hero_image, og_image, store_image, ios_badge_image, android_badge_image"),
      supabase.from("themes").select("id, thumbnail"),
      supabase.from("payment_methods").select("id, icon"),
    ]);

  return buildWebpJobsFromSnapshot({
    products: products.data as WebpSnapshot["products"],
    categories: categories.data as WebpSnapshot["categories"],
    banners: banners.data as WebpSnapshot["banners"],
    brands: brands.data as WebpSnapshot["brands"],
    product_option_values: values.data as WebpSnapshot["product_option_values"],
    product_colors: colors.data as WebpSnapshot["product_colors"],
    store_settings: settings.data as WebpSnapshot["store_settings"],
    themes: themes.data as WebpSnapshot["themes"],
    payment_methods: payments.data as WebpSnapshot["payment_methods"],
  });
}

export async function convertAllImagesToWebp(
  onProgress?: (p: WebpProgress) => void,
): Promise<WebpProgress> {
  const jobs = await collect();
  const state: WebpProgress = { done: 0, total: jobs.length, converted: 0, failed: 0 };
  onProgress?.({ ...state });

  // تجميع مهام المصفوفات حسب (الجدول + السجل) لحفظ كل سجل فوراً بعد تحويل صوره
  const arrayGroups = new Map<string, WebpJob[]>();
  const singleJobs: WebpJob[] = [];
  for (const job of jobs) {
    if (job.index != null) {
      const key = `${job.table}:${job.id}`;
      const list = arrayGroups.get(key) ?? [];
      list.push(job);
      arrayGroups.set(key, list);
    } else {
      singleJobs.push(job);
    }
  }

  // 1) الأعمدة المفردة: كل صورة تُحوّل وتُحفظ في قاعدة البيانات فوراً
  for (const job of singleJobs) {
    try {
      const next = await webpifyStoredImage(job.path, job.folder);
      if (next !== job.path) {
        const { error } = await supabase
          .from(job.table)
          .update({ [job.column]: next } as never)
          .eq("id", job.id);
        if (error) {
          state.failed = (state.failed ?? 0) + 1;
        } else {
          state.converted += 1;
        }
      }
    } catch {
      state.failed = (state.failed ?? 0) + 1;
    }
    state.done += 1;
    onProgress?.({ ...state });
  }

  // 2) مصفوفات الصور: تحويل صور كل سجل ثم حفظ السجل فوراً لتفادي فقدان التقدم عند انقطاع الجلسة
  for (const group of arrayGroups.values()) {
    const first = group[0];
    if (!first) continue;
    const nextList = [...(first.all ?? [])];
    let changedCount = 0;

    for (const job of group) {
      try {
        const next = await webpifyStoredImage(job.path, job.folder);
        if (next !== job.path && job.index != null) {
          nextList[job.index] = next;
          changedCount += 1;
        }
      } catch {
        state.failed = (state.failed ?? 0) + 1;
      }
      state.done += 1;
      onProgress?.({ ...state });
    }

    if (changedCount > 0) {
      const { error } = await supabase
        .from(first.table)
        .update({ images: nextList } as never)
        .eq("id", first.id);
      if (error) {
        state.failed = (state.failed ?? 0) + changedCount;
      } else {
        state.converted += changedCount;
        onProgress?.({ ...state });
      }
    }
  }

  return state;
}
