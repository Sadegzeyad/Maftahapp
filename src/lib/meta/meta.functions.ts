import { createServerFn } from "@tanstack/react-start";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import type { MetaCatalog, MetaConfig, MetaConnectionStatus } from "./types";
import {
  getStoredMetaConfig,
  saveStoredMetaConfig,
  generateMetaAuthUrl,
  saveMetaAppCredentials,
  getMetaAppCredentials,
  fetchLiveMetaAssets,
  revokeMetaAccess,
  readSettingRaw,
  writeSettingRaw,
  GRAPH_BASE,
} from "./server";
import {
  getActiveMetaAssets,
  isMetaGatewayConfigured,
  metaGateway,
  saveActiveMetaAssetsRaw,
} from "./cloud.server";
import { DEFAULT_META_CONFIG } from "./storage";
import { normalizeMetaAccountId, normalizeMetaNumericId } from "./helpers";

const CONFIG_KEY = "meta_integration_config";
const CAMPAIGNS_KEY = "meta_campaigns_list";

async function assertAdmin(context: { supabase: SupabaseClient<Database>; userId: string }) {
  for (const role of ["admin", "super_admin"] as const) {
    const { data } = await context.supabase.rpc("has_role", {
      _user_id: context.userId,
      _role: role,
    });
    if (data) return;
  }
  throw new Error("غير مصرح لك بالوصول لإعدادات Meta");
}

function hydrateConfig(raw: Partial<MetaConfig>): MetaConfig {
  return {
    ...DEFAULT_META_CONFIG,
    ...raw,
    discovered_pages: Array.isArray(raw.discovered_pages) ? raw.discovered_pages : [],
    discovered_ad_accounts: Array.isArray(raw.discovered_ad_accounts) ? raw.discovered_ad_accounts : [],
    discovered_businesses: Array.isArray(raw.discovered_businesses) ? raw.discovered_businesses : [],
    discovered_catalogs: Array.isArray(raw.discovered_catalogs) ? raw.discovered_catalogs : [],
    permissions: Array.isArray(raw.permissions) ? raw.permissions : [],
  };
}

function sanitizeConfigForClient(c: MetaConfig, envOverrideActive = false): MetaConfig {
  return {
    ...c,
    access_token: null, // عدم إرسال التوكن للواجهة أبداً
    capi_token: null,
    has_capi_token: Boolean(c.capi_token),
    env_override_active: envOverrideActive,
    discovered_pages: (c.discovered_pages || []).map((p) => ({ ...p, access_token: null })),
  };
}

const sha256Hex = async (v: string) =>
  Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(v))))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");

/** الإعدادات العامة الآمنة فقط (معرّف البيكسل وخيارات التتبع) — متاحة للزوار */
export const getMetaPublicConfig = createServerFn({ method: "GET" }).handler(async () => {
  try {
    const [raw, active] = await Promise.all([
      readSettingRaw(CONFIG_KEY),
      getActiveMetaAssets().catch(() => null),
    ]);
    const c = raw ? (JSON.parse(raw) as Record<string, unknown>) : {};
    const pixelId =
      normalizeMetaNumericId(c["pixel_id"] as string | null) ??
      normalizeMetaNumericId(active?.pixelId) ??
      null;
    return {
      pixel_id: pixelId,
      track_purchases: c["track_purchases"] !== false,
      track_add_to_cart: c["track_add_to_cart"] !== false,
      track_view_content: c["track_view_content"] !== false,
    };
  } catch {
    return {
      pixel_id: null as string | null,
      track_purchases: true,
      track_add_to_cart: true,
      track_view_content: true,
    };
  }
});

/** إعدادات Meta الكاملة والمأمونة — للوحة التحكم */
export const getMetaAdminConfig = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await assertAdmin(context);
    const [rawCfg, creds, active] = await Promise.all([
      getStoredMetaConfig(),
      getMetaAppCredentials(),
      getActiveMetaAssets().catch(() => null),
    ]);
    const cfg = hydrateConfig(rawCfg);
    // Keep unified active assets visible even before OAuth is completed
    const synced: MetaConfig = {
      ...cfg,
      app_id: creds?.appId ?? cfg.app_id,
      has_secret: Boolean(creds?.appSecret || cfg.has_secret),
      pixel_id: cfg.pixel_id || active?.pixelId || null,
      page_id: cfg.page_id || active?.pageId || null,
      ad_account_id: cfg.ad_account_id || (active?.accountId ? `act_${active.accountId}` : null),
      catalog_id: cfg.catalog_id || active?.catalogId || null,
    };
    return { value: JSON.stringify(sanitizeConfigForClient(synced, creds?.source === "env")) };
  });

/** حفظ إعدادات Meta العامة مثل Pixel وخيارات التتبع */
export const saveMetaAdminConfig = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: { value: string }) => {
    if (!input?.value) throw new Error("لا توجد بيانات للحفظ");
    return { value: input.value.slice(0, 300_000) };
  })
  .handler(async ({ data, context }) => {
    await assertAdmin(context);
    const current = hydrateConfig(await getStoredMetaConfig());
    const raw = JSON.parse(data.value) as Record<string, unknown>;
    // قبول المفاتيح المعروفة فقط ومنع تعديل الحقول الحساسة
    const blocked = new Set([
      "access_token",
      "app_secret",
      "has_secret",
      "has_capi_token",
      "env_override_active",
      "token_expires_at",
    ]);
    const allowed = new Set(Object.keys(current));
    const incoming = Object.fromEntries(
      Object.entries(raw && typeof raw === "object" ? raw : {}).filter(
        ([k]) => allowed.has(k) && !blocked.has(k),
      ),
    ) as Partial<MetaConfig>;

    const incomingCapi =
      typeof incoming.capi_token === "string" && incoming.capi_token.trim().length > 0
        ? incoming.capi_token.trim()
        : current.capi_token ?? null;

    const merged: MetaConfig = {
      ...current,
      ...incoming,
      // الحفاظ على الأسرار والتوكنات المخزنة سلفاً
      access_token: current.access_token ?? null,
      capi_token: incomingCapi,
      app_id: incoming.app_id || current.app_id,
      has_secret: current.has_secret,
    };

    await saveStoredMetaConfig(merged);
    await saveActiveMetaAssetsRaw(
      {
        accountId: normalizeMetaAccountId(merged.ad_account_id) ?? undefined,
        pixelId: normalizeMetaNumericId(merged.pixel_id) ?? undefined,
        pageId: normalizeMetaNumericId(merged.page_id) ?? undefined,
        catalogId: normalizeMetaNumericId(merged.catalog_id),
      },
      { skipConfigSync: true },
    );
    return { ok: true };
  });

/** حفظ بيانات اعتماد تطبيق Meta (App ID و App Secret) */
export const saveMetaAppKeys = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: { appId: string; appSecret?: string | null }) => {
    const id = (input?.appId ?? "").trim();
    if (!id || !/^\d{6,30}$/.test(id)) {
      throw new Error("معرّف التطبيق (App ID) يجب أن يتكون من أرقام فقط");
    }
    return {
      appId: id,
      appSecret: (input.appSecret ?? "").trim() || null,
    };
  })
  .handler(async ({ data, context }) => {
    await assertAdmin(context);
    return saveMetaAppCredentials(data.appId, data.appSecret);
  });

/** إنشاء رابط تسجيل الدخول الرسمي عبر Meta Dialog */
export const getMetaAuthUrl = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: { origin?: string }) => {
    const origin = (input?.origin ?? "").trim() || "https://ehabstore.com";
    return { origin: origin.replace(/\/+$/, "") };
  })
  .handler(async ({ data, context }) => {
    await assertAdmin(context);
    return generateMetaAuthUrl(data.origin);
  });

/** مزامنة الأصول فورياً من Meta Graph API */
export const syncMetaAssetsNow = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await assertAdmin(context);
    const current = hydrateConfig(await getStoredMetaConfig());
    const creds = await getMetaAppCredentials();

    if (!current.access_token) {
      return {
        ok: false,
        status: "disconnected" as MetaConnectionStatus,
        message: "حساب Meta غير متصل عبر OAuth. يمكنك الربط أو استخدام الموصّل السحابي في الأعلى.",
      };
    }

    try {
      const assets = await fetchLiveMetaAssets(current.access_token);

      const essentialPermissions = ["pages_show_list", "ads_read", "public_profile"];
      const granted = new Set(
        assets.permissions.filter((p) => p.status === "granted").map((p) => p.permission),
      );
      const missingEssential = essentialPermissions.some((ep) => !granted.has(ep));

      const newStatus: MetaConnectionStatus = missingEssential
        ? "insufficient_permissions"
        : "connected";

      let selectedPage = assets.pages.find((p) => p.id === current.page_id) || null;
      if (!selectedPage && assets.pages.length === 1) {
        selectedPage = assets.pages[0] ?? null;
      }

      const typedAdAccounts = assets.adAccounts as unknown as MetaConfig["discovered_ad_accounts"];
      let selectedAdAccount = typedAdAccounts.find((a) => a.id === current.ad_account_id) || null;
      if (!selectedAdAccount && typedAdAccounts.length === 1) {
        selectedAdAccount = typedAdAccounts[0] ?? null;
      }

      const typedCatalogs: MetaCatalog[] = assets.catalogs ?? [];
      let selectedCatalog = typedCatalogs.find((c) => c.id === current.catalog_id) || null;
      if (!selectedCatalog && typedCatalogs.length === 1) {
        selectedCatalog = typedCatalogs[0] ?? null;
      }

      const firstPixel = assets.pixels[0]?.id ?? null;

      const updated: MetaConfig = {
        ...current,
        connected: true,
        status: newStatus,
        status_message: missingEssential
          ? "تم الاتصال ولكن هناك بعض الصلاحيات الناقصة. يمكنك مراجعتها في قسم الصلاحيات."
          : "تم الاتصال بحسابك وبكافة الأصول بنجاح.",
        user: assets.user,
        discovered_pages: assets.pages as unknown as MetaConfig["discovered_pages"],
        discovered_ad_accounts: typedAdAccounts,
        discovered_businesses: assets.businesses as unknown as MetaConfig["discovered_businesses"],
        discovered_catalogs: typedCatalogs,
        permissions: assets.permissions,
        page_id: selectedPage?.id || current.page_id,
        page_name: selectedPage?.name || current.page_name,
        page_picture: selectedPage?.picture_url || current.page_picture,
        instagram_id: selectedPage?.instagram_account?.id || current.instagram_id,
        instagram_username: selectedPage?.instagram_account?.username || current.instagram_username,
        instagram_picture:
          selectedPage?.instagram_account?.profile_picture_url || current.instagram_picture,
        ad_account_id: selectedAdAccount?.id || current.ad_account_id,
        ad_account_name: selectedAdAccount?.name || current.ad_account_name,
        ad_account_currency: selectedAdAccount?.currency || current.ad_account_currency,
        catalog_id: selectedCatalog?.id || current.catalog_id,
        catalog_name: selectedCatalog?.name || current.catalog_name,
        pixel_id: current.pixel_id || firstPixel,
        last_sync_at: new Date().toISOString(),
      };

      await saveStoredMetaConfig(updated);
      await saveActiveMetaAssetsRaw(
        {
          accountId: normalizeMetaAccountId(updated.ad_account_id) ?? undefined,
          pageId: normalizeMetaNumericId(updated.page_id) ?? undefined,
          pixelId: normalizeMetaNumericId(updated.pixel_id) ?? undefined,
          catalogId: normalizeMetaNumericId(updated.catalog_id),
        },
        { skipConfigSync: true },
      );

      return {
        ok: true,
        status: newStatus,
        message: `تم تحديث البيانات بنجاح: ${assets.pages.length} صفحة، ${typedAdAccounts.length} حساب إعلاني، و ${typedCatalogs.length} كتالوج`,
        config: sanitizeConfigForClient(updated, creds?.source === "env"),
      };
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "فشلت المزامنة مع Meta";
      const isExpired =
        msg.includes("Session has expired") || msg.includes("Error validating access token");

      const errorConfig: MetaConfig = {
        ...current,
        status: isExpired ? "needs_reauth" : current.status,
        status_message: isExpired
          ? "انتهت صلاحية جلسة التفويض. يرجى الضغط على «إعادة التفويض» لتجديد الاتصال."
          : `خطأ أثناء المزامنة: ${msg}`,
      };
      await saveStoredMetaConfig(errorConfig);

      return {
        ok: false,
        status: errorConfig.status,
        message: errorConfig.status_message || msg,
        config: sanitizeConfigForClient(errorConfig, creds?.source === "env"),
      };
    }
  });

/** اختيار صفحة كصفحة رئيسية للمتجر */
export const selectMetaPageAction = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: { pageId: string }) => {
    const id = (input?.pageId ?? "").trim();
    if (!id) throw new Error("معرّف الصفحة مطلوب");
    return { pageId: id };
  })
  .handler(async ({ data, context }) => {
    await assertAdmin(context);
    const current = hydrateConfig(await getStoredMetaConfig());
    const page = current.discovered_pages.find((p) => p.id === data.pageId);
    if (!page) {
      throw new Error("الصفحة المحددة غير موجودة في قائمة صفحاتك");
    }

    const updated: MetaConfig = {
      ...current,
      page_id: page.id,
      page_name: page.name,
      page_picture: page.picture_url || null,
      instagram_id: page.instagram_account?.id || null,
      instagram_username: page.instagram_account?.username || null,
      instagram_picture: page.instagram_account?.profile_picture_url || null,
      last_sync_at: new Date().toISOString(),
    };

    await saveStoredMetaConfig(updated);
    await saveActiveMetaAssetsRaw({ pageId: page.id }, { skipConfigSync: true });
    return { ok: true, page: sanitizeConfigForClient(updated) };
  });

/** اختيار حساب إعلاني للمتجر */
export const selectMetaAdAccountAction = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: { adAccountId: string }) => {
    const id = (input?.adAccountId ?? "").trim();
    if (!id) throw new Error("معرّف الحساب الإعلاني مطلوب");
    return { adAccountId: id };
  })
  .handler(async ({ data, context }) => {
    await assertAdmin(context);
    const current = hydrateConfig(await getStoredMetaConfig());
    const account = current.discovered_ad_accounts.find((a) => a.id === data.adAccountId);
    if (!account) {
      throw new Error("الحساب الإعلاني المحدد غير موجود");
    }

    const updated: MetaConfig = {
      ...current,
      ad_account_id: account.id,
      ad_account_name: account.name,
      ad_account_currency: account.currency,
      last_sync_at: new Date().toISOString(),
    };

    await saveStoredMetaConfig(updated);
    await saveActiveMetaAssetsRaw(
      { accountId: normalizeMetaAccountId(account.id) ?? undefined },
      { skipConfigSync: true },
    );
    return { ok: true, config: sanitizeConfigForClient(updated) };
  });

/** اختيار أو ربط كتالوج منتجات Meta للمتجر */
export const selectMetaCatalogAction = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: { catalogId: string; catalogName?: string | null }) => {
    const id = normalizeMetaNumericId(input?.catalogId);
    if (!id) throw new Error("معرّف الكتالوج يجب أن يتكون من أرقام صالحة (5 إلى 25 رقماً)");
    return { catalogId: id, catalogName: (input?.catalogName ?? "").trim().slice(0, 120) || null };
  })
  .handler(async ({ data, context }) => {
    await assertAdmin(context);
    const current = hydrateConfig(await getStoredMetaConfig());
    const discovered = (current.discovered_catalogs ?? []).find((c) => c.id === data.catalogId);
    const updated: MetaConfig = {
      ...current,
      catalog_id: data.catalogId,
      catalog_name: data.catalogName || discovered?.name || `كتالوج #${data.catalogId}`,
      last_sync_at: new Date().toISOString(),
    };
    await saveStoredMetaConfig(updated);
    await saveActiveMetaAssetsRaw({ catalogId: data.catalogId }, { skipConfigSync: true });
    return { ok: true, config: sanitizeConfigForClient(updated) };
  });

/** فصل حساب Meta وإلغاء الصلاحيات */
export const disconnectMetaAction = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await assertAdmin(context);
    await revokeMetaAccess();
    return { ok: true };
  });

/**
 * نقطة استقبال أحداث الزوار — تحمي من إرسال أحداث شراء غير موثقة من المتصفح.
 * أحداث الشراء الفعلية تُرسل حصراً من الخادم عبر `sendMetaPaidPurchase` بعد تأكيد الدفع والموافقة.
 */
export const sendMetaCapiEvent = createServerFn({ method: "POST" })
  .inputValidator(
    (input: {
      event_name: string;
      event_id: string;
      event_source_url?: string;
      user_agent?: string;
      fbp?: string;
      fbc?: string;
      email?: string;
      phone?: string;
      custom_data?: Record<string, unknown>;
    }) => {
      const name = (input?.event_name ?? "").trim();
      if (!name) throw new Error("اسم الحدث مطلوب");
      return {
        event_name: name.slice(0, 60),
        event_id: (input.event_id ?? "").slice(0, 80),
        event_source_url: (input.event_source_url ?? "").slice(0, 500),
        user_agent: (input.user_agent ?? "").slice(0, 400),
        fbp: (input.fbp ?? "").slice(0, 200),
        fbc: (input.fbc ?? "").slice(0, 300),
        email: (input.email ?? "").trim().toLowerCase().slice(0, 200),
        phone: (input.phone ?? "").replace(/\D/g, "").slice(0, 20),
        custom_data: input.custom_data ?? {},
      };
    },
  )
  .handler(async ({ data }) => {
    // Allow non-PII storefront browsing events only when CAPI is explicitly enabled and configured;
    // Purchase events MUST go through verified server-side paid order confirmation (`sendMetaPaidPurchase`).
    if (data.event_name === "Purchase") {
      return {
        ok: false,
        message: "أحداث الشراء تُرسل تلقائياً من الخادم فور تأكيد الدفع والموافقة الإعلانية فقط.",
      };
    }
    const allowedStorefrontEvents = new Set(["ViewContent", "AddToCart", "InitiateCheckout", "Search"]);
    if (!allowedStorefrontEvents.has(data.event_name)) {
      return { ok: false, message: "يُكتفى بتتبع هذا الحدث عبر Meta Pixel في المتصفح." };
    }
    const cfg = hydrateConfig(await getStoredMetaConfig());
    const active = await getActiveMetaAssets();
    const pixelId = normalizeMetaNumericId(cfg.pixel_id) ?? active.pixelId;
    if (!pixelId) return { ok: false, message: "معرّف Meta Pixel غير مضبوط" };

    const eventPayload = {
      event_name: data.event_name,
      event_time: Math.floor(Date.now() / 1000),
      event_id: data.event_id || `evt_${Date.now()}`,
      event_source_url: data.event_source_url || "https://ehabstore.com",
      action_source: "website",
      user_data: {
        ...(data.user_agent ? { client_user_agent: data.user_agent } : {}),
        ...(data.fbp ? { fbp: data.fbp } : {}),
        ...(data.fbc ? { fbc: data.fbc } : {}),
      },
      custom_data: data.custom_data,
    };

    const token = cfg.capi_token || cfg.access_token;
    try {
      if (token) {
        const res = await fetch(
          `${GRAPH_BASE}/${pixelId}/events?access_token=${encodeURIComponent(token)}`,
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              data: [eventPayload],
              ...(cfg.test_event_code ? { test_event_code: cfg.test_event_code } : {}),
            }),
            signal: AbortSignal.timeout(10000),
          },
        );
        if (!res.ok) return { ok: false, message: "تعذر إرسال الحدث إلى Meta CAPI" };
        return { ok: true, message: "تم الإرسال عبر Conversions API" };
      }
      if (isMetaGatewayConfigured()) {
        await metaGateway(`/${pixelId}/events`, "POST", {
          data: [eventPayload],
          ...(cfg.test_event_code ? { test_event_code: cfg.test_event_code } : {}),
          partner_agent: "lovable",
        });
        return { ok: true, message: "تم الإرسال عبر الموصّل السحابي" };
      }
      return { ok: false, message: "لم يُضبط رمز Conversions API بعد" };
    } catch {
      return { ok: false, message: "تعذر الاتصال بخادم Meta CAPI" };
    }
  });

/** إرسال حدث اختبار حقيقي من المشرف إلى Meta Events Manager (Test Events) */
export const sendMetaAdminTestEvent = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(
    (input: {
      event_name: "Purchase" | "AddToCart" | "ViewContent" | "InitiateCheckout";
      event_id: string;
      amount: number;
      currency: string;
      test_event_code?: string | null;
      event_source_url?: string;
      user_agent?: string;
      fbp?: string;
      fbc?: string;
    }) => {
      const allowed = new Set(["Purchase", "AddToCart", "ViewContent", "InitiateCheckout"]);
      if (!allowed.has(input?.event_name)) throw new Error("نوع الحدث الاختباري غير مدعوم");
      return {
        event_name: input.event_name,
        event_id: (input.event_id || `test_${Date.now()}`).slice(0, 80),
        amount: Number.isFinite(Number(input.amount)) && Number(input.amount) >= 0 ? Number(input.amount) : 100,
        currency: (input.currency || "SAR").trim().toUpperCase().slice(0, 6),
        test_event_code: (input.test_event_code ?? "").trim().slice(0, 64) || null,
        event_source_url: (input.event_source_url ?? "https://ehabstore.com/admin/meta").slice(0, 500),
        user_agent: (input.user_agent ?? "").slice(0, 400),
        fbp: (input.fbp ?? "").slice(0, 200),
        fbc: (input.fbc ?? "").slice(0, 300),
      };
    },
  )
  .handler(async ({ data, context }) => {
    await assertAdmin(context);
    const current = hydrateConfig(await getStoredMetaConfig());
    const active = await getActiveMetaAssets();
    const pixelId = normalizeMetaNumericId(current.pixel_id) ?? active.pixelId;
    if (!pixelId) throw new Error("يرجى ضبط معرّف Meta Pixel أولاً");

    const testCode = data.test_event_code ?? current.test_event_code ?? null;
    const hashedExternalId = await sha256Hex(context.userId);
    const eventPayload = {
      event_name: data.event_name,
      event_time: Math.floor(Date.now() / 1000),
      event_id: data.event_id,
      event_source_url: data.event_source_url,
      action_source: "website",
      user_data: {
        external_id: [hashedExternalId],
        ...(data.user_agent ? { client_user_agent: data.user_agent } : {}),
        ...(data.fbp ? { fbp: data.fbp } : {}),
        ...(data.fbc ? { fbc: data.fbc } : {}),
      },
      custom_data: {
        value: data.amount,
        currency: data.currency,
        content_name: "اختبار Conversions API — مفتاح الجمال",
        content_type: "product",
        content_ids: ["EHAB-TEST-001"],
      },
    };

    const body: Record<string, unknown> = {
      data: [eventPayload],
      ...(testCode ? { test_event_code: testCode } : {}),
    };

    const directToken = current.capi_token || current.access_token;
    let eventsReceived = 0;
    let fbtraceId: string | null = null;
    let via: "capi_token" | "oauth_token" | "cloud_gateway" = "cloud_gateway";

    if (directToken) {
      via = current.capi_token ? "capi_token" : "oauth_token";
      const res = await fetch(
        `${GRAPH_BASE}/${pixelId}/events?access_token=${encodeURIComponent(directToken)}`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
          signal: AbortSignal.timeout(15000),
        },
      );
      const json = (await res.json().catch(() => ({}))) as {
        events_received?: number;
        fbtrace_id?: string;
        error?: { message?: string; error_user_msg?: string };
      };
      if (!res.ok || json.error) {
        const errMsg = json.error?.error_user_msg || json.error?.message || "رفض خادم Meta الحدث الاختباري";
        await saveStoredMetaConfig({
          ...current,
          last_capi_event_at: new Date().toISOString(),
          last_capi_status: `فشل: ${errMsg}`,
        });
        return { ok: false, message: errMsg, eventsReceived: 0, fbtraceId: null, via };
      }
      eventsReceived = json.events_received ?? 1;
      fbtraceId = json.fbtrace_id ?? null;
    } else if (isMetaGatewayConfigured()) {
      const json = await metaGateway<{ events_received?: number; fbtrace_id?: string }>(
        `/${pixelId}/events`,
        "POST",
        { ...body, partner_agent: "lovable" },
      );
      eventsReceived = json.events_received ?? 1;
      fbtraceId = json.fbtrace_id ?? null;
    } else {
      return {
        ok: false,
        message: "لا يوجد رمز Conversions API ولا موصّل سحابي مربوط لإرسال الحدث التجريبي.",
        eventsReceived: 0,
        fbtraceId: null,
        via,
      };
    }

    const statusLabel = `نجح (${data.event_name} — استلمت Meta ${eventsReceived} حدث${testCode ? ` · ${testCode}` : ""})`;
    await saveStoredMetaConfig({
      ...current,
      last_capi_event_at: new Date().toISOString(),
      last_capi_status: statusLabel,
    });

    return {
      ok: true,
      message: `تم إرسال الحدث ${data.event_name} واستلمته Meta بنجاح (${eventsReceived} حدث)${fbtraceId ? ` · Trace: ${fbtraceId.slice(0, 12)}` : ""}`,
      eventsReceived,
      fbtraceId,
      via,
    };
  });

/** فحص تشخيصي شامل لتكامل Meta */
export const runMetaDiagnostics = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await assertAdmin(context);
    const [rawCfg, creds, active] = await Promise.all([
      getStoredMetaConfig(),
      getMetaAppCredentials(),
      getActiveMetaAssets(),
    ]);
    const current = hydrateConfig(rawCfg);
    const gatewayReady = isMetaGatewayConfigured();

    const results = {
      hasAppId: Boolean(creds?.appId),
      hasSecret: Boolean(creds?.appSecret),
      credentialSource: creds?.source ?? null,
      cloudGatewayConnected: gatewayReady,
      tokenValid: false,
      pixelConfigured: Boolean(current.pixel_id || active.pixelId),
      catalogConfigured: Boolean(current.catalog_id || active.catalogId),
      capiConfigured: Boolean(current.capi_token || current.access_token || gatewayReady),
      pagesCount: current.discovered_pages.length,
      adAccountsCount: current.discovered_ad_accounts.length,
      catalogsCount: (current.discovered_catalogs ?? []).length,
      issues: [] as string[],
      recommendations: [] as string[],
    };

    if (!results.hasAppId && !gatewayReady) {
      results.issues.push("معرّف تطبيق Meta (App ID) غير مضبوط والموصّل السحابي غير مفعّل");
      results.recommendations.push("أدخل App ID و App Secret أو فعّل الموصّل السحابي.");
    }

    if (current.access_token) {
      try {
        const checkRes = await fetch(
          `${GRAPH_BASE}/me?fields=id,name&access_token=${encodeURIComponent(current.access_token)}`,
          { signal: AbortSignal.timeout(10000) },
        );
        const checkData = (await checkRes.json().catch(() => ({}))) as {
          id?: string;
          error?: { message?: string };
        };
        if (checkData.id) {
          results.tokenValid = true;
        } else {
          results.issues.push(`رمز وصول OAuth غير صالح أو منتهي: ${checkData.error?.message || ""}`);
          results.recommendations.push("اضغط على «إعادة التفويض» لتجديد جلسة OAuth.");
        }
      } catch {
        results.issues.push("تعذر فحص رمز الوصول عبر الإنترنت");
      }
    } else if (!gatewayReady) {
      results.issues.push("الحساب غير متصل برمز وصول OAuth صالح");
    }

    if (!results.pixelConfigured) {
      results.issues.push("معرّف Meta Pixel مفقود");
      results.recommendations.push("أدخل Pixel / Dataset ID من Events Manager.");
    }

    if (!results.catalogConfigured) {
      results.issues.push("معرّف الكتالوج (Catalog ID) غير محدد بعد");
      results.recommendations.push(
        "اختر كتالوجك في تبويب «محافظ الأعمال والكتالوج» أو استخدم رابط خلاصة XML المجدول في Commerce Manager.",
      );
    }

    return results;
  });

/** قائمة الحملات الإعلانية المخزنة */
export const getMetaAdminCampaigns = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await assertAdmin(context);
    const raw = await readSettingRaw(CAMPAIGNS_KEY);
    return { value: raw };
  });

export const saveMetaAdminCampaigns = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: { value: string }) => {
    if (typeof input?.value !== "string") throw new Error("لا توجد بيانات للحفظ");
    return { value: input.value.slice(0, 500_000) };
  })
  .handler(async ({ data, context }) => {
    await assertAdmin(context);
    await writeSettingRaw(CAMPAIGNS_KEY, data.value, "قائمة حملات Meta الإعلانية");
    return { ok: true };
  });

/** حفظ روابط متجر ميتا */
export const saveMetaShopLinks = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: { facebook_shop_url?: string; instagram_shop_url?: string }) => ({
    facebook_shop_url: (input?.facebook_shop_url ?? "").trim().slice(0, 500),
    instagram_shop_url: (input?.instagram_shop_url ?? "").trim().slice(0, 500),
  }))
  .handler(async ({ data, context }) => {
    await assertAdmin(context);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: row } = await supabaseAdmin
      .from("store_settings")
      .select("id")
      .limit(1)
      .maybeSingle();
    const payload = {
      meta_shop_url: data.facebook_shop_url || null,
      instagram_shop_url: data.instagram_shop_url || null,
      updated_at: new Date().toISOString(),
    };
    if (row?.id) {
      await supabaseAdmin.from("store_settings").update(payload).eq("id", row.id);
    }
    return { ok: true };
  });

/** تحديث صفحة فيسبوك بمعلومات المتجر الحالية */
export const syncMetaPageProfile = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: { origin?: string }) => ({
    origin: (input?.origin ?? "https://ehabstore.com").replace(/\/+$/, "").slice(0, 200),
  }))
  .handler(async ({ data, context }) => {
    await assertAdmin(context);
    const current = hydrateConfig(await getStoredMetaConfig());
    const token = current.access_token;
    const pageId = current.page_id;
    if (!token || !pageId) {
      return { ok: false, message: "اربط حساب Meta واختر الصفحة الرئيسية أولاً" };
    }

    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: s } = await supabaseAdmin
      .from("store_settings")
      .select(
        "store_name,about,description,seo_description,logo,store_image,og_image,phone,email,address",
      )
      .limit(1)
      .maybeSingle();
    const settings = (s ?? {}) as Record<string, string | null>;

    const storeName = settings["store_name"] || "مفتاح الجمال";
    const about = settings["about"] || settings["description"] || storeName;

    try {
      const page = current.discovered_pages.find((p) => p.id === pageId);
      const pageToken = page?.access_token || token;

      const res = await fetch(
        `${GRAPH_BASE}/${pageId}?access_token=${encodeURIComponent(pageToken)}`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            about: about.slice(0, 200),
            website: data.origin,
            description: `${about}\n${data.origin}`.slice(0, 4500),
          }),
          signal: AbortSignal.timeout(15000),
        },
      );
      const json = (await res.json().catch(() => ({}))) as {
        success?: boolean;
        error?: { message?: string };
      };
      if (json.error?.message) return { ok: false, message: `خطأ Meta: ${json.error.message}` };

      current.last_page_update_at = new Date().toISOString();
      await saveStoredMetaConfig(current);

      return { ok: true, message: `تم تحديث صفحة ${current.page_name || storeName} بنجاح` };
    } catch {
      return { ok: false, message: "تعذر الاتصال بخوادم Meta لتحديث الصفحة" };
    }
  });
