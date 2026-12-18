import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import { getStoredMetaConfig, readSettingRaw, saveStoredMetaConfig, writeSettingRaw } from "./server";
import type { MetaConfig } from "./types";
import { normalizeMetaAccountId, normalizeMetaNumericId, toMetaActId } from "./helpers";

const GATEWAY_URL = "https://connector-gateway.lovable.dev/meta_ads/v26.0";
const ASSETS_KEY = "meta_cloud_assets";

export type ActiveMetaAssets = {
  accountId: string;
  pixelId: string;
  pageId: string;
  catalogId?: string | null;
};

// Verified fallback for the currently linked connection, used until an admin saves a choice.
export const DEFAULT_META_ASSETS: ActiveMetaAssets = {
  accountId: "1522775396346455",
  pixelId: "1647564650499713",
  pageId: "726469890551502",
  catalogId: null,
};

/**
 * Unified Single Source of Truth for active Meta assets.
 * Reads `meta_cloud_assets` and reconciles any missing asset (like `catalogId`)
 * from `meta_integration_config` before falling back to defaults.
 */
export async function getActiveMetaAssets(): Promise<ActiveMetaAssets> {
  try {
    const [rawCloud, cfg] = await Promise.all([
      readSettingRaw(ASSETS_KEY),
      getStoredMetaConfig().catch((): Partial<MetaConfig> => ({})),
    ]);
    const v = rawCloud ? (JSON.parse(rawCloud) as Partial<ActiveMetaAssets>) : {};

    const accountId =
      normalizeMetaAccountId(v.accountId) ??
      normalizeMetaAccountId(cfg.ad_account_id) ??
      DEFAULT_META_ASSETS.accountId;
    const pixelId =
      normalizeMetaNumericId(v.pixelId) ??
      normalizeMetaNumericId(cfg.pixel_id) ??
      DEFAULT_META_ASSETS.pixelId;
    const pageId =
      normalizeMetaNumericId(v.pageId) ??
      normalizeMetaNumericId(cfg.page_id) ??
      DEFAULT_META_ASSETS.pageId;
    const catalogId =
      normalizeMetaNumericId(v.catalogId) ??
      normalizeMetaNumericId(cfg.catalog_id) ??
      null;

    return { accountId, pixelId, pageId, catalogId };
  } catch {
    return DEFAULT_META_ASSETS;
  }
}

/**
 * Persists active Meta assets AND synchronizes them back into `meta_integration_config`
 * so `/admin/meta`, `/admin/ads`, `/admin/ad-products`, Pixel, CAPI, and Catalog
 * always share the exact same selected assets.
 */
export async function saveActiveMetaAssetsRaw(
  partial: {
    accountId?: string | null | undefined;
    pixelId?: string | null | undefined;
    pageId?: string | null | undefined;
    catalogId?: string | null | undefined;
  },
  opts?: { skipConfigSync?: boolean },
): Promise<ActiveMetaAssets> {
  const current = await getActiveMetaAssets();
  const next: ActiveMetaAssets = {
    accountId: normalizeMetaAccountId(partial.accountId) ?? current.accountId,
    pixelId: normalizeMetaNumericId(partial.pixelId) ?? current.pixelId,
    pageId: normalizeMetaNumericId(partial.pageId) ?? current.pageId,
    catalogId:
      partial.catalogId === null
        ? null
        : (normalizeMetaNumericId(partial.catalogId) ?? current.catalogId ?? null),
  };

  await writeSettingRaw(
    ASSETS_KEY,
    JSON.stringify(next),
    "أصول Meta النشطة الموحدة (الحساب والبكسل والصفحة والكتالوج)",
  );

  if (!opts?.skipConfigSync) {
    try {
      const cfg = await getStoredMetaConfig();
      const actId = toMetaActId(next.accountId);
      await saveStoredMetaConfig({
        ...cfg,
        ad_account_id: actId ?? cfg.ad_account_id ?? null,
        pixel_id: next.pixelId,
        page_id: next.pageId,
        catalog_id: next.catalogId ?? cfg.catalog_id ?? null,
      });
    } catch {
      /* best-effort mirror to OAuth config */
    }
  }

  return next;
}

export async function assertMetaStaff(
  context: { supabase: SupabaseClient<Database>; userId: string },
  write = false,
) {
  const { data, error } = await context.supabase.rpc("is_staff", { _uid: context.userId });
  if (error || data !== true) throw new Error("غير مصرح لك بإدارة الإعلانات");
  if (write) {
    const roles = await Promise.all(
      (["admin", "super_admin"] as const).map((role) =>
        context.supabase.rpc("has_role", { _user_id: context.userId, _role: role }),
      ),
    );
    if (!roles.some((role) => !role.error && role.data === true)) {
      throw new Error("هذه العملية تتطلب صلاحية المشرف");
    }
  }
}

export function isMetaGatewayConfigured(): boolean {
  return Boolean(process.env["LOVABLE_API_KEY"] && process.env["META_ADS_API_KEY"]);
}

export async function metaGateway<T>(
  path: string,
  method = "GET",
  body?: Record<string, unknown>,
  query?: Record<string, string>,
): Promise<T> {
  const apiKey = process.env["LOVABLE_API_KEY"];
  const connectionKey = process.env["META_ADS_API_KEY"];
  if (!apiKey || !connectionKey) throw new Error("موصل Meta غير مربوط بالمتجر");
  const url = new URL(`${GATEWAY_URL}${path}`);
  for (const [key, value] of Object.entries(query ?? {})) url.searchParams.set(key, value);
  const response = await fetch(url, {
    method,
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "X-Connection-Api-Key": connectionKey,
      "Content-Type": "application/json",
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
    signal: AbortSignal.timeout(15000),
  });
  const raw = await response.text();
  if (!response.ok) {
    console.error(`Meta request failed [${response.status}]: ${raw}`);
    let message = "تعذر إكمال طلب Meta";
    try {
      const parsed = JSON.parse(raw) as { error?: { error_user_msg?: string; message?: string } };
      message = parsed.error?.error_user_msg || parsed.error?.message || message;
    } catch {
      /* non-JSON error */
    }
    throw new Error(`[${response.status}] ${message}`);
  }
  const parsed = JSON.parse(raw) as { error?: { error_user_msg?: string; message?: string } };
  if (parsed.error) {
    throw new Error(parsed.error.error_user_msg || parsed.error.message || "تعذر إكمال طلب Meta");
  }
  return parsed as T;
}

/**
 * Fetches paginated Graph API edge collections cleanly via `paging.cursors.after`,
 * bounded by `maxPages` to avoid runaway loops on very large accounts.
 */
export async function metaGatewayPaginated<T>(
  path: string,
  query: Record<string, string>,
  maxPages = 8,
): Promise<{ data: T[]; truncated: boolean }> {
  const all: T[] = [];
  let after: string | undefined;
  let truncated = false;

  for (let page = 0; page < maxPages; page++) {
    const pageQuery = after ? { ...query, after } : query;
    const res = await metaGateway<{
      data?: T[];
      paging?: { cursors?: { after?: string }; next?: string };
    }>(path, "GET", undefined, pageQuery);

    if (Array.isArray(res.data)) all.push(...res.data);

    const nextCursor = res.paging?.cursors?.after;
    if (res.paging?.next && nextCursor) {
      after = nextCursor;
      if (page === maxPages - 1) truncated = true;
    } else {
      break;
    }
  }

  return { data: all, truncated };
}

export async function assertAccountCampaign(id: string) {
  const [{ accountId }, campaign] = await Promise.all([
    getActiveMetaAssets(),
    metaGateway<{ account_id: string }>(`/${id}`, "GET", undefined, { fields: "account_id" }),
  ]);
  if (campaign.account_id !== accountId) throw new Error("الحملة لا تنتمي للحساب الإعلاني النشط");
}
