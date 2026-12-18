import { syncMetaCatalog, syncMetaRating } from "./catalog.functions";
import type { MetaCatalogSyncMap } from "./helpers";

/** Browser compatibility adapters; credentials and Meta requests stay server-side. */
export async function syncProductsToMeta<T extends { id: string }>(products: T[], origin: string) {
  if (!products.length) {
    return {
      success: true,
      synced_count: 0,
      error: undefined as string | undefined,
      syncMap: undefined as MetaCatalogSyncMap | undefined,
    };
  }
  const ids = products.map((p) => p.id);
  let synced = 0;
  let lastError: string | undefined;
  let lastSyncMap: MetaCatalogSyncMap | undefined;

  for (let i = 0; i < ids.length; i += 200) {
    const r = await syncMetaCatalog({ data: { productIds: ids.slice(i, i + 200), origin } });
    if (r.syncMap) lastSyncMap = r.syncMap;
    if (!r.success) {
      lastError = r.error || "تعذرت مزامنة بعض المنتجات مع Meta";
      return { success: false, synced_count: synced, error: lastError, syncMap: lastSyncMap };
    }
    synced += r.synced_count ?? 0;
  }

  return {
    success: true,
    synced_count: synced,
    error: lastError,
    syncMap: lastSyncMap,
  };
}

export async function syncProductRatingToMeta(
  productId: string,
  avgRating: number,
  reviewCount: number,
) {
  return syncMetaRating({ data: { productId, avgRating, reviewCount } });
}
