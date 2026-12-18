import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { resolvePublicMediaUrl } from "@/lib/media-url";
import { resolveAllowedMetaOrigin } from "@/lib/security/p1-guards";
import { assertMetaStaff, getActiveMetaAssets, metaGateway } from "./cloud.server";
import {
  getStoredMetaConfig,
  readSettingRaw,
  saveStoredMetaConfig,
  writeSettingRaw,
} from "./server";
import {
  mergeCatalogSyncMap,
  resolveGoogleProductCategory,
  resolveMetaRetailerId,
  type MetaCatalogSyncMap,
} from "./helpers";

const CATALOG_SYNC_STATE_KEY = "meta_catalog_sync_state";

async function readCatalogSyncMap(): Promise<MetaCatalogSyncMap> {
  try {
    const raw = await readSettingRaw(CATALOG_SYNC_STATE_KEY);
    return raw ? (JSON.parse(raw) as MetaCatalogSyncMap) : {};
  } catch {
    return {};
  }
}

async function writeCatalogSyncMap(map: MetaCatalogSyncMap): Promise<void> {
  await writeSettingRaw(
    CATALOG_SYNC_STATE_KEY,
    JSON.stringify(map),
    "حالة مزامنة منتجات Meta Catalog الفعلية لكل منتج",
  );
}

export function resolveMetaCatalogImages(
  images: string[] | undefined,
  origin: string,
  supabaseUrl?: string | null,
): { mainImage: string; additionalImages: string[] } {
  const cleanOrigin = origin.replace(/\/+$/, "");
  const resolved = (images ?? [])
    .map((img) =>
      resolvePublicMediaUrl(img, {
        supabaseUrl,
        fallbackOrigin: cleanOrigin,
        bucket: "store-media",
      }),
    )
    .filter((url): url is string => Boolean(url));

  const mainImage = resolved[0] ?? `${cleanOrigin}/icon-512.png`;
  const additionalImages = resolved.slice(1, 10);
  return { mainImage, additionalImages };
}

async function syncProducts(
  products: Array<{
    id: string;
    name: string;
    description?: string | null | undefined;
    price: number;
    discount_price?: number | null | undefined;
    slug?: string | undefined;
    images?: string[] | undefined;
    stock: number;
    sku?: string | null | undefined;
    status: boolean;
    brand?: string | undefined;
    category?: string | undefined;
    colors?: Array<{ name: string; swatch: string; images?: string[] }> | undefined;
  }>,
  origin: string,
): Promise<{
  success: boolean;
  synced_count: number;
  catalog_id?: string;
  error?: string;
  syncMap?: MetaCatalogSyncMap;
}> {
  const [config, active, existingSyncMap] = await Promise.all([
    getStoredMetaConfig(),
    getActiveMetaAssets(),
    readCatalogSyncMap(),
  ]);
  const catalogId = config.catalog_id || active.catalogId;
  const { normalizeSupabaseRuntimeEnv } = await import("@/lib/supabase-runtime.server");
  const supabaseUrl = normalizeSupabaseRuntimeEnv().url;
  const currency = (config.ad_account_currency || "SAR").toUpperCase();

  const mapped = products.map((p) => {
    const retailerId = resolveMetaRetailerId(p);
    const { mainImage: fullMainImg, additionalImages } = resolveMetaCatalogImages(
      p.images,
      origin,
      supabaseUrl,
    );
    const colorNames = p.colors?.map((c) => c.name).join(" / ");
    const tpl = config.product_description_template;
    const templated = tpl
      ? tpl
          .replace(/{name}/g, p.name)
          .replace(/{brand}/g, p.brand || "مفتاح الجمال")
          .replace(/{category}/g, p.category || "العناية والتجميل")
          .replace(/{store}/g, "مفتاح الجمال")
          .replace(/{price}/g, `${Number(p.discount_price || p.price).toFixed(0)} ${currency}`)
          .replace(/{description}/g, p.description || "")
          .trim()
      : "";

    const categoryPath = p.category
      ? `العناية والتجميل > ${p.category}${p.brand ? ` > ${p.brand}` : ""}`
      : "العناية والتجميل";
    const richDescription = [
      templated || p.description || p.name,
      p.brand ? `الماركة: ${p.brand}` : "",
      p.category ? `القسم: ${p.category}` : "",
      colorNames ? `الألوان المتوفرة: ${colorNames}` : "",
      "شحن سريع وضمان الأصلية من مفتاح الجمال.",
    ]
      .filter(Boolean)
      .join("\n");

    return {
      productId: p.id,
      retailerId,
      data: {
        id: retailerId,
        retailer_id: retailerId,
        title: p.brand ? `${p.name} — ${p.brand}` : p.name,
        description: richDescription,
        rich_text_description: richDescription.replace(/\n/g, "<br/>"),
        availability: p.stock > 0 && p.status ? "in stock" : "out of stock",
        condition: "new",
        price: `${Number(p.price).toFixed(2)} ${currency}`,
        sale_price:
          p.discount_price && Number(p.discount_price) > 0
            ? `${Number(p.discount_price).toFixed(2)} ${currency}`
            : undefined,
        link: `${origin}/product/${p.slug || p.id}?utm_source=facebook&utm_medium=catalog&utm_campaign=shop`,
        applink: {
          web: [{ url: `${origin}/product/${p.slug || p.id}`, app_name: "مفتاح الجمال" }],
          android: [
            {
              url: `${origin}/product/${p.slug || p.id}`,
              package: "app.ehabstore.twa",
              app_name: "مفتاح الجمال",
            },
          ],
        },
        image_link: fullMainImg,
        additional_image_link: additionalImages,
        brand: p.brand || "مفتاح الجمال",
        google_product_category: resolveGoogleProductCategory(p.category),
        product_type: categoryPath,
        custom_label_0: p.category || "العناية والتجميل",
        custom_label_1: p.discount_price && Number(p.discount_price) > 0 ? "عرض خاص" : "سعر عادي",
        color: colorNames || undefined,
        inventory: p.stock,
        status: p.status ? "active" : "archived",
      },
    };
  });

  if (!catalogId) {
    return {
      success: false,
      synced_count: 0,
      error: "يجب اختيار معرّف الكتالوج (Catalog ID) من صفحة إعدادات Meta قبل المزامنة",
    };
  }

  try {
    const requests = mapped.map((item) => ({
      method: "UPDATE",
      retailer_id: item.retailerId,
      data: item.data,
    }));

    await metaGateway(`/${catalogId}/items_batch`, "POST", { requests });
  } catch (error) {
    const errMsg = error instanceof Error ? error.message : "تعذر الاتصال بخوادم Meta";
    const nextMap = mergeCatalogSyncMap(
      existingSyncMap,
      mapped.map((m) => ({ productId: m.productId, retailerId: m.retailerId, ok: false, error: errMsg })),
    );
    await writeCatalogSyncMap(nextMap).catch(() => {});
    return { success: false, synced_count: 0, error: errMsg, syncMap: nextMap };
  }

  const nextMap = mergeCatalogSyncMap(
    existingSyncMap,
    mapped.map((m) => ({ productId: m.productId, retailerId: m.retailerId, ok: true })),
  );
  await Promise.all([
    writeCatalogSyncMap(nextMap),
    saveStoredMetaConfig({
      ...config,
      catalog_id: catalogId,
      last_sync_at: new Date().toISOString(),
    }),
  ]);

  return {
    success: true,
    synced_count: mapped.length,
    catalog_id: catalogId,
    syncMap: nextMap,
  };
}

/** قراءة حالة مزامنة منتجات الكتالوج المحفوظة على الخادم (مشتركة بين جميع المشرفين والأجهزة) */
export const getMetaCatalogSyncState = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await assertMetaStaff(context);
    const { readLastCatalogAutoSync } = await import("./attribution.server");
    const [syncMap, active, config, lastAutoSync] = await Promise.all([
      readCatalogSyncMap(),
      getActiveMetaAssets(),
      getStoredMetaConfig(),
      readLastCatalogAutoSync(),
    ]);
    return {
      syncMap,
      catalogId: config.catalog_id || active.catalogId || null,
      lastSyncAt: config.last_sync_at || null,
      autoSyncEnabled: config.auto_sync_enabled !== false,
      lastAutoSync,
    };
  });

/** تفعيل أو إيقاف المزامنة التلقائية الفورية مع Meta Catalog */
export const setMetaCatalogAutoSync = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(z.object({ enabled: z.boolean() }))
  .handler(async ({ data, context }) => {
    await assertMetaStaff(context, true);
    const config = await getStoredMetaConfig();
    await saveStoredMetaConfig({
      ...config,
      auto_sync_enabled: data.enabled,
      sync_frequency: data.enabled ? "realtime" : config.sync_frequency ?? "daily",
    });
    return { enabled: data.enabled };
  });

/** تشغيل المزامنة الفورية لمنتجات محددة بعد تعديلها أو تغيير مخزونها من لوحة التحكم */
export const triggerMetaEventAutoSync = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(
    z.object({
      productIds: z.array(z.string().uuid()).min(1).max(100),
      reason: z.enum(["product_saved", "status_toggled", "stock_updated", "bulk_restock"]),
    }),
  )
  .handler(async ({ data, context }) => {
    await assertMetaStaff(context, true);
    const { syncCatalogProductsOnServerEvent } = await import("./attribution.server");
    return syncCatalogProductsOnServerEvent(data.productIds, data.reason);
  });

export const syncMetaCatalog = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(
    z.object({
      origin: z
        .string()
        .url()
        .transform((v) => resolveAllowedMetaOrigin(v, process.env["SITE_URL"])),
      productIds: z.array(z.string().uuid()).min(1).max(500),
    }),
  )
  .handler(async ({ data, context }) => {
    await assertMetaStaff(context, true);
    const [productsRes, categoriesRes, brandsRes] = await Promise.all([
      context.supabase.from("products").select("*").in("id", data.productIds),
      context.supabase.from("categories").select("id,name"),
      context.supabase.from("brands").select("id,name"),
    ]);
    if (productsRes.error) throw new Error("تعذر قراءة المنتجات");

    const catById = new Map((categoriesRes.data ?? []).map((c) => [c.id, c.name]));
    const brandById = new Map((brandsRes.data ?? []).map((b) => [b.id, b.name]));

    const enriched = (productsRes.data ?? []).map((p) => ({
      id: p.id,
      name: p.name,
      description: p.description,
      price: Number(p.price),
      discount_price: p.discount_price ? Number(p.discount_price) : null,
      slug: p.slug,
      images: p.images ?? [],
      stock: Number(p.stock ?? 0),
      sku: p.sku,
      status: Boolean(p.status),
      category: p.category_id ? catById.get(p.category_id) : undefined,
      brand: p.brand_id ? brandById.get(p.brand_id) : undefined,
    }));

    return syncProducts(enriched, data.origin);
  });

export const syncMetaRating = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(
    z.object({
      productId: z.string().uuid(),
      avgRating: z.number().min(0).max(5),
      reviewCount: z.number().int().nonnegative(),
    }),
  )
  .handler(async ({ data, context }) => {
    await assertMetaStaff(context, true);
    const [config, active, prod] = await Promise.all([
      getStoredMetaConfig(),
      getActiveMetaAssets(),
      context.supabase.from("products").select("id,sku").eq("id", data.productId).maybeSingle(),
    ]);
    const catalogId = config.catalog_id || active.catalogId;
    if (!catalogId) return { success: false };
    const retailerId = resolveMetaRetailerId({
      id: data.productId,
      sku: prod.data?.sku ?? null,
    });
    await metaGateway(`/${catalogId}/items_batch`, "POST", {
      requests: [
        {
          method: "UPDATE",
          retailer_id: retailerId,
          data: {
            custom_label_2: `تقييم ${data.avgRating.toFixed(1)}/5`,
            custom_label_3: `${data.reviewCount} مراجعة`,
          },
        },
      ],
    });
    return { success: true };
  });
