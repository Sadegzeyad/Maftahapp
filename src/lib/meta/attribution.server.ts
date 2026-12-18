/**
 * Server-only Meta automation helpers:
 * - Persistent bounded order attribution map (_fbp, _fbc, userAgent) for EMQ 8.5+/10 CAPI Purchase
 * - Event-driven catalog sync triggered automatically on product update, stock edit, or out-of-stock order
 */

import { resolvePublicMediaUrl } from "@/lib/media-url";
import { getStoreSupabaseAdmin } from "@/lib/store-admin.server";
import { getActiveMetaAssets, metaGateway } from "./cloud.server";
import {
  mergeCatalogSyncMap,
  resolveGoogleProductCategory,
  resolveMetaRetailerId,
  type MetaCatalogSyncMap,
} from "./helpers";
import {
  mergeOrderAttributionMap,
  type OrderAttributionMap,
  type OrderMetaAttribution,
} from "./automation";
import {
  getStoredMetaConfig,
  readSettingRaw,
  saveStoredMetaConfig,
  writeSettingRaw,
} from "./server";

const ORDER_ATTRIBUTION_KEY = "meta_order_attribution_map";
const CATALOG_SYNC_STATE_KEY = "meta_catalog_sync_state";
const CATALOG_LAST_AUTO_SYNC_KEY = "meta_catalog_last_auto_sync";

export type CatalogAutoSyncLog = {
  at: string;
  reason: string;
  productIds: string[];
  syncedCount: number;
  ok: boolean;
  error?: string | undefined;
};

async function readAttributionMap(): Promise<OrderAttributionMap> {
  try {
    const raw = await readSettingRaw(ORDER_ATTRIBUTION_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    return parsed && typeof parsed === "object" ? (parsed as OrderAttributionMap) : {};
  } catch {
    return {};
  }
}

export async function saveOrderMetaAttribution(
  orderId: string,
  input: {
    fbp?: string | null | undefined;
    fbc?: string | null | undefined;
    userAgent?: string | null | undefined;
  },
): Promise<void> {
  try {
    const existing = await readAttributionMap();
    const next = mergeOrderAttributionMap(existing, orderId, input);
    await writeSettingRaw(
      ORDER_ATTRIBUTION_KEY,
      JSON.stringify(next),
      "معرّفات إسناد Meta للطلبات الموافق عليها إعلانياً (محذوفة تلقائياً بعد 14 يوماً)",
    );
  } catch {
    // Non-blocking: attribution persistence must never block checkout
  }
}

export async function readOrderMetaAttribution(
  orderId: string,
): Promise<OrderMetaAttribution | null> {
  try {
    const map = await readAttributionMap();
    return map[orderId] ?? null;
  } catch {
    return null;
  }
}

export async function readLastCatalogAutoSync(): Promise<CatalogAutoSyncLog | null> {
  try {
    const raw = await readSettingRaw(CATALOG_LAST_AUTO_SYNC_KEY);
    return raw ? (JSON.parse(raw) as CatalogAutoSyncLog) : null;
  } catch {
    return null;
  }
}

/**
 * Syncs specific products directly to Meta Catalog on server events (product edit, inventory update,
 * or order reducing stock to 0). Strictly non-blocking & safe when Meta isn't configured.
 */
export async function syncCatalogProductsOnServerEvent(
  productIds: string[],
  reason: string,
): Promise<{
  skipped?: boolean | undefined;
  success: boolean;
  syncedCount: number;
  error?: string | undefined;
}> {
  const uniqueIds = Array.from(new Set(productIds.filter(Boolean))).slice(0, 100);
  if (uniqueIds.length === 0) return { skipped: true, success: true, syncedCount: 0 };

  const [config, active] = await Promise.all([getStoredMetaConfig(), getActiveMetaAssets()]);
  if (config.auto_sync_enabled === false) {
    return { skipped: true, success: true, syncedCount: 0 };
  }

  const catalogId = config.catalog_id || active.catalogId;
  if (!catalogId) {
    return { skipped: true, success: false, syncedCount: 0, error: "Catalog ID غير مهيأ" };
  }

  const supabaseAdmin = getStoreSupabaseAdmin();
  const [productsRes, categoriesRes, brandsRes, existingSyncRaw] = await Promise.all([
    supabaseAdmin.from("products").select("*").in("id", uniqueIds),
    supabaseAdmin.from("categories").select("id,name"),
    supabaseAdmin.from("brands").select("id,name"),
    readSettingRaw(CATALOG_SYNC_STATE_KEY),
  ]);

  if (productsRes.error || !productsRes.data?.length) {
    return { skipped: true, success: false, syncedCount: 0, error: "تعذر جلب المنتجات للمزامنة" };
  }

  const existingSyncMap: MetaCatalogSyncMap = (() => {
    try {
      return existingSyncRaw ? (JSON.parse(existingSyncRaw) as MetaCatalogSyncMap) : {};
    } catch {
      return {};
    }
  })();

  const catById = new Map((categoriesRes.data ?? []).map((c) => [c.id, c.name]));
  const brandById = new Map((brandsRes.data ?? []).map((b) => [b.id, b.name]));
  const { normalizeSupabaseRuntimeEnv } = await import("@/lib/supabase-runtime.server");
  const supabaseUrl = normalizeSupabaseRuntimeEnv().url;
  const origin = (process.env["SITE_URL"] || "https://ehabstore.com").replace(/\/+$/, "");
  const currency = (config.ad_account_currency || "SAR").toUpperCase();

  const mapped = productsRes.data.map((p) => {
    const retailerId = resolveMetaRetailerId({ id: p.id, sku: p.sku });
    const imgs = (Array.isArray(p.images) ? p.images : [])
      .map((img) =>
        resolvePublicMediaUrl(String(img), {
          supabaseUrl,
          fallbackOrigin: origin,
          bucket: "store-media",
        }),
      )
      .filter((u): u is string => Boolean(u));
    const mainImage = imgs[0] ?? `${origin}/icon-512.png`;
    const additionalImages = imgs.slice(1, 10);
    const category = p.category_id ? catById.get(p.category_id) : undefined;
    const brand = p.brand_id ? brandById.get(p.brand_id) : undefined;
    const stock = Number(p.stock ?? 0);
    const activeStatus = Boolean(p.status);
    const price = Number(p.price ?? 0);
    const discountPrice = p.discount_price ? Number(p.discount_price) : null;
    const desc = [
      p.description || p.name,
      brand ? `الماركة: ${brand}` : "",
      category ? `القسم: ${category}` : "",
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
        title: brand ? `${p.name} — ${brand}` : p.name,
        description: desc,
        availability: stock > 0 && activeStatus ? "in stock" : "out of stock",
        condition: "new",
        price: `${price.toFixed(2)} ${currency}`,
        sale_price:
          discountPrice && discountPrice > 0 ? `${discountPrice.toFixed(2)} ${currency}` : undefined,
        link: `${origin}/product/${p.slug || p.id}?utm_source=facebook&utm_medium=catalog&utm_campaign=shop`,
        image_link: mainImage,
        additional_image_link: additionalImages,
        brand: brand || "مفتاح الجمال",
        google_product_category: resolveGoogleProductCategory(category),
        product_type: category ? `العناية والتجميل > ${category}` : "العناية والتجميل",
        inventory: stock,
        status: activeStatus ? "active" : "archived",
      },
    };
  });

  const nowIso = new Date().toISOString();
  try {
    await metaGateway(`/${catalogId}/items_batch`, "POST", {
      requests: mapped.map((m) => ({
        method: "UPDATE",
        retailer_id: m.retailerId,
        data: m.data,
      })),
    });

    const nextMap = mergeCatalogSyncMap(
      existingSyncMap,
      mapped.map((m) => ({ productId: m.productId, retailerId: m.retailerId, ok: true })),
    );
    const logEntry: CatalogAutoSyncLog = {
      at: nowIso,
      reason,
      productIds: uniqueIds,
      syncedCount: mapped.length,
      ok: true,
    };

    await Promise.all([
      writeSettingRaw(
        CATALOG_SYNC_STATE_KEY,
        JSON.stringify(nextMap),
        "حالة مزامنة منتجات Meta Catalog الفعلية لكل منتج",
      ),
      writeSettingRaw(
        CATALOG_LAST_AUTO_SYNC_KEY,
        JSON.stringify(logEntry),
        "آخر عملية مزامنة تلقائية فورية للكتالوج",
      ),
      saveStoredMetaConfig({
        ...config,
        catalog_id: catalogId,
        last_sync_at: nowIso,
      }),
    ]);

    return { success: true, syncedCount: mapped.length };
  } catch (err) {
    const errMsg = err instanceof Error ? err.message : "تعذرت المزامنة التلقائية مع Meta";
    const nextMap = mergeCatalogSyncMap(
      existingSyncMap,
      mapped.map((m) => ({
        productId: m.productId,
        retailerId: m.retailerId,
        ok: false,
        error: errMsg,
      })),
    );
    const logEntry: CatalogAutoSyncLog = {
      at: nowIso,
      reason,
      productIds: uniqueIds,
      syncedCount: 0,
      ok: false,
      error: errMsg,
    };
    await Promise.all([
      writeSettingRaw(CATALOG_SYNC_STATE_KEY, JSON.stringify(nextMap)).catch(() => {}),
      writeSettingRaw(CATALOG_LAST_AUTO_SYNC_KEY, JSON.stringify(logEntry)).catch(() => {}),
    ]);
    return { success: false, syncedCount: 0, error: errMsg };
  }
}
