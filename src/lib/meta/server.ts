import { resolveAllowedMetaOrigin } from "@/lib/security/p1-guards";
import { normalizeSupabaseRuntimeEnv } from "@/lib/supabase-runtime.server";
import { consumeOAuthStateFromMap, mergeOAuthStateMap } from "./helpers";
import type { MetaCatalog, MetaConfig } from "./types";

// Server-only Meta helpers. Settings are kept in site_settings (group "meta", hidden from the public).
export const GRAPH_BASE = "https://graph.facebook.com/v21.0";
const CONFIG_KEY = "meta_integration_config";
const CREDS_KEY = "meta_app_credentials";
const STATE_KEY = "meta_oauth_state";

async function admin() {
  normalizeSupabaseRuntimeEnv();
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  return supabaseAdmin;
}

export async function readSettingRaw(key: string): Promise<string | null> {
  const { data } = await (await admin())
    .from("site_settings")
    .select("value")
    .eq("key", key)
    .maybeSingle();
  return data?.value ?? null;
}

export async function writeSettingRaw(
  key: string,
  value: string,
  description?: string,
): Promise<void> {
  const { error } = await (await admin())
    .from("site_settings")
    .upsert({ key, value, group: "meta", description: description ?? null }, { onConflict: "key" });
  if (error) throw new Error(error.message);
}

export async function getStoredMetaConfig(): Promise<Partial<MetaConfig>> {
  const raw = await readSettingRaw(CONFIG_KEY);
  try {
    return raw ? (JSON.parse(raw) as Partial<MetaConfig>) : {};
  } catch {
    return {};
  }
}

export async function saveStoredMetaConfig(cfg: Partial<MetaConfig>): Promise<void> {
  await writeSettingRaw(CONFIG_KEY, JSON.stringify(cfg ?? {}), "إعدادات ربط Meta");
}

export async function getMetaAppCredentials(): Promise<{
  appId: string;
  appSecret: string;
  source: "env" | "db";
} | null> {
  const appId = process.env["META_APP_ID"]?.trim();
  const appSecret = process.env["META_APP_SECRET"]?.trim();
  if (appId && appSecret) return { appId, appSecret, source: "env" };
  const raw = await readSettingRaw(CREDS_KEY);
  try {
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { appId?: string | null; appSecret?: string | null };
    if (!parsed?.appId) return null;
    return {
      appId: parsed.appId,
      appSecret: parsed.appSecret ?? "",
      source: "db",
    };
  } catch {
    return null;
  }
}

export async function saveMetaAppCredentials(appId: string | null, appSecret: string | null) {
  const existing = await getMetaAppCredentials();
  const nextSecret = appSecret ?? (existing?.source === "db" ? existing.appSecret : null);
  await writeSettingRaw(
    CREDS_KEY,
    JSON.stringify({ appId, appSecret: nextSecret }),
    "بيانات تطبيق Meta (سرية)",
  );
  const cfg = await getStoredMetaConfig();
  await saveStoredMetaConfig({
    ...cfg,
    app_id: appId,
    has_secret: Boolean(nextSecret || (process.env["META_APP_SECRET"]?.trim())),
  });
  return { success: true, envOverrideActive: Boolean(process.env["META_APP_ID"] && process.env["META_APP_SECRET"]) };
}

export async function generateMetaAuthUrl(origin: string) {
  const creds = await getMetaAppCredentials();
  if (!creds?.appId) throw new Error("يرجى حفظ معرّف تطبيق Meta (App ID) والرمز السري أولاً");
  const safeOrigin = resolveAllowedMetaOrigin(origin, process.env["SITE_URL"]);
  const state = crypto.randomUUID();
  const existingStateRaw = await readSettingRaw(STATE_KEY);
  const nextStateRaw = mergeOAuthStateMap(existingStateRaw, state);
  await writeSettingRaw(STATE_KEY, nextStateRaw, "حالات ربط Meta المؤقتة (متعددة الجلسات)");
  const redirectUri = `${safeOrigin}/api/auth/meta/callback`;
  const scope = "ads_management,ads_read,business_management,catalog_management,pages_show_list";
  const url = `https://www.facebook.com/v21.0/dialog/oauth?client_id=${encodeURIComponent(creds.appId)}&redirect_uri=${encodeURIComponent(redirectUri)}&state=${state}&scope=${scope}`;
  return { url, redirectUri, state };
}

export async function consumeMetaOAuthState(state: string | null): Promise<boolean> {
  const raw = await readSettingRaw(STATE_KEY);
  const { valid, nextRaw } = consumeOAuthStateFromMap(raw, state);
  if (raw !== nextRaw) {
    await writeSettingRaw(STATE_KEY, nextRaw, "حالات ربط Meta المؤقتة (متعددة الجلسات)");
  }
  return valid;
}

export async function exchangeCodeForTokens(code: string, redirectUri: string) {
  const creds = await getMetaAppCredentials();
  if (!creds?.appId || !creds?.appSecret) throw new Error("META_APP_NOT_CONFIGURED");
  const q = new URLSearchParams({
    client_id: creds.appId,
    client_secret: creds.appSecret,
    redirect_uri: redirectUri,
    code,
  });
  const r = await fetch(`${GRAPH_BASE}/oauth/access_token?${q}`, { signal: AbortSignal.timeout(15000) });
  const j = (await r.json()) as { access_token?: string; expires_in?: number; error?: { message?: string } };
  if (!r.ok || !j.access_token) throw new Error(j?.error?.message || "TOKEN_EXCHANGE_FAILED");
  const q2 = new URLSearchParams({
    grant_type: "fb_exchange_token",
    client_id: creds.appId,
    client_secret: creds.appSecret,
    fb_exchange_token: j.access_token,
  });
  const r2 = await fetch(`${GRAPH_BASE}/oauth/access_token?${q2}`, { signal: AbortSignal.timeout(15000) });
  const j2 = (await r2.json()) as { access_token?: string; expires_in?: number };
  return {
    accessToken: j2.access_token ?? j.access_token,
    expiresIn: j2.expires_in ?? j.expires_in ?? null,
  };
}

export async function fetchLiveMetaAssets(token: string) {
  const getRaw = async (path: string) => {
    const r = await fetch(
      `${GRAPH_BASE}${path}${path.includes("?") ? "&" : "?"}access_token=${encodeURIComponent(token)}`,
      { signal: AbortSignal.timeout(15000) },
    );
    const j = (await r.json()) as Record<string, unknown>;
    if (!r.ok) {
      const errObj = j["error"] as { message?: string } | undefined;
      throw new Error(errObj?.message || "META_REQUEST_FAILED");
    }
    return j;
  };
  const getList = async <T = Record<string, unknown>>(path: string): Promise<T[]> => {
    const j = await getRaw(path);
    return Array.isArray(j["data"]) ? (j["data"] as T[]) : [];
  };

  const [meRaw, permissions, adAccounts, rawPages, businesses] = await Promise.all([
    getRaw("/me?fields=id,name,email,picture.type(large)").catch(() => null),
    getList<{ permission: string; status: "granted" | "declined" }>("/me/permissions").catch(() => []),
    getList<Record<string, unknown>>(
      "/me/adaccounts?fields=id,name,account_id,currency,account_status,amount_spent,business{id,name}",
    ),
    getList<Record<string, unknown>>(
      "/me/accounts?fields=id,name,category,tasks,followers_count,picture.type(large),instagram_business_account{id,username,profile_picture_url,followers_count}",
    ),
    getList<{ id: string; name: string; verification_status?: string; primary_page?: { id: string; name: string } }>(
      "/me/businesses?fields=id,name,verification_status,primary_page{id,name}",
    ).catch(() => []),
  ]);

  const picData = (meRaw?.["picture"] as { data?: { url?: string } } | undefined)?.data;
  const user = meRaw
    ? {
        id: String(meRaw["id"] ?? ""),
        name: String(meRaw["name"] ?? "حساب Meta"),
        email: typeof meRaw["email"] === "string" ? meRaw["email"] : null,
        picture_url: picData?.url ?? null,
      }
    : { id: "", name: "حساب Meta", email: null, picture_url: null };

  const pages = rawPages.map((p) => {
    const pagePic = (p["picture"] as { data?: { url?: string } } | undefined)?.data?.url;
    return {
      ...p,
      id: String(p["id"] ?? ""),
      name: String(p["name"] ?? ""),
      picture_url: pagePic ?? (typeof p["picture_url"] === "string" ? p["picture_url"] : null),
      instagram_account:
        (p["instagram_business_account"] as MetaConfig["discovered_pages"][number]["instagram_account"]) ??
        (p["instagram_account"] as MetaConfig["discovered_pages"][number]["instagram_account"]) ??
        null,
    };
  });

  // Fetch pixels and catalogs across discovered ad accounts & businesses in parallel
  const firstAccountId = typeof adAccounts[0]?.["id"] === "string" ? adAccounts[0]["id"] : null;
  const [pixels, catalogLists] = await Promise.all([
    firstAccountId
      ? getList<{ id: string; name: string }>(`/${firstAccountId}/adspixels?fields=id,name`).catch(() => [])
      : Promise.resolve([]),
    Promise.all(
      businesses.slice(0, 6).map((biz) =>
        getList<MetaCatalog>(`/${biz.id}/owned_product_catalogs?fields=id,name,product_count,vertical`).catch(
          () => [],
        ),
      ),
    ),
  ]);

  const catalogMap = new Map<string, MetaCatalog>();
  for (const list of catalogLists) {
    for (const c of list) {
      if (c?.id && !catalogMap.has(c.id)) catalogMap.set(c.id, c);
    }
  }
  const catalogs = Array.from(catalogMap.values());

  return { user, permissions, adAccounts, pages, businesses, pixels, catalogs };
}

export async function revokeMetaAccess(token?: string | null) {
  const current = await getStoredMetaConfig();
  const effectiveToken = token ?? current.access_token ?? null;
  if (effectiveToken) {
    await fetch(`${GRAPH_BASE}/me/permissions?access_token=${encodeURIComponent(effectiveToken)}`, {
      method: "DELETE",
      signal: AbortSignal.timeout(10000),
    }).catch(() => {});
  }
  await saveStoredMetaConfig({
    ...current,
    connected: false,
    status: "disconnected",
    status_message: "تم فصل حساب Meta بنجاح.",
    access_token: null,
    token_expires_at: null,
    user: null,
  });
  return { success: true };
}
