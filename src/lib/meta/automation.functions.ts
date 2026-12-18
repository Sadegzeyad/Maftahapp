import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { assertMetaStaff, getActiveMetaAssets, metaGateway } from "./cloud.server";
import { readSettingRaw, writeSettingRaw } from "./server";
import { parseMetaInsight, type MetaInsight } from "./insights";
import { toMetaMinorUnits } from "./helpers";
import {
  DEFAULT_AD_TEMPLATES,
  DEFAULT_GUARDRAILS_CONFIG,
  evaluateAbTestWinner,
  segmentEligibleCustomers,
  type AbTestEvaluation,
  type AbVariantMetrics,
  type AudienceSegmentKey,
  type GuardrailRuleConfig,
  type MetaAbTestRecord,
  type MetaAdTemplate,
  type SavedMetaAudienceRecord,
} from "./automation";

const GUARDRAILS_KEY = "meta_ads_guardrails_config";
const AUDIENCES_REGISTRY_KEY = "meta_custom_audiences_registry";
const AD_TEMPLATES_KEY = "meta_ad_templates_library";
const AB_TESTS_REGISTRY_KEY = "meta_ab_tests_registry";

const metaIdSchema = z.string().regex(/^\d{5,25}$/, "معرّف Meta غير صالح");

const sha256 = async (v: string): Promise<string> => {
  if (!v) return "";
  const bytes = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(v));
  return Array.from(new Uint8Array(bytes))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
};

async function resolveSafeAdImageUrl(src: string): Promise<string> {
  const { isSafeExternalHttpsUrl, normalizeMediaPath } = await import("@/lib/media-url");
  if (src.startsWith("https://")) {
    if (!isSafeExternalHttpsUrl(src)) throw new Error("رابط صورة الإعلان غير صالح");
    return src;
  }
  const path = normalizeMediaPath(src);
  if (!path) throw new Error("مسار صورة الإعلان غير صالح");
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { data, error } = await supabaseAdmin.storage.from("store-media").createSignedUrl(path, 300);
  if (error || !data?.signedUrl) throw new Error("تعذر الوصول إلى صورة المنتج");
  return data.signedUrl;
}

async function readJsonSetting<T>(key: string, fallback: T): Promise<T> {
  try {
    const raw = await readSettingRaw(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

// ============================================================================
// 1. AUTOMATED GUARDRAILS CONFIG
// ============================================================================

const guardrailsSchema = z.object({
  enabled: z.boolean(),
  maxCpa: z.number().min(1).max(500),
  minSpendNoResults: z.number().min(1).max(200),
  scaleRoasThreshold: z.number().min(1).max(20),
  maxFrequency: z.number().min(1.5).max(15),
  minImpressions: z.number().int().min(50).max(10000),
});

export const getMetaGuardrailsConfig = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<GuardrailRuleConfig> => {
    await assertMetaStaff(context);
    const saved = await readJsonSetting<Partial<GuardrailRuleConfig>>(GUARDRAILS_KEY, {});
    return { ...DEFAULT_GUARDRAILS_CONFIG, ...saved };
  });

export const saveMetaGuardrailsConfig = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(guardrailsSchema)
  .handler(async ({ data, context }): Promise<GuardrailRuleConfig> => {
    await assertMetaStaff(context, true);
    await writeSettingRaw(
      GUARDRAILS_KEY,
      JSON.stringify(data),
      "قواعد التحسين والتنبيهات الذكية لحملات Meta",
    );
    return data;
  });

// ============================================================================
// 2. CUSTOM & LOOKALIKE AUDIENCES (CONSENT-VERIFIED + SERVER SHA-256)
// ============================================================================

const SEGMENT_LABELS: Record<AudienceSegmentKey, { name: string; description: string }> = {
  repeat_buyers: {
    name: "عملاء مفتاح الجمال — المشتريات المتكررات",
    description: "عملاء موافقين إعلانياً أتممن طلبين مدفوعين أو أكثر في المتجر",
  },
  top_20_spenders: {
    name: "عملاء مفتاح الجمال — أعلى 20% إنفاقاً (VIP)",
    description: "أعلى 20% من العملاء الموافقين إعلانياً من حيث إجمالي قيمة الطلبات المدفوعة",
  },
  abandoned_30d: {
    name: "عملاء مفتاح الجمال — السلات المتروكة (30 يوماً)",
    description: "عملاء موافقين إعلانياً تركوا سلات غير مكتملة خلال آخر 30 يوماً",
  },
};

async function loadConsentSegmentedCustomers() {
  const { getStoreSupabaseAdmin } = await import("@/lib/store-admin.server");
  const supabaseAdmin = getStoreSupabaseAdmin();
  const [ordersRes, cartsRes] = await Promise.all([
    supabaseAdmin
      .from("orders")
      .select("id,user_id,customer_name,phone,city,total,payment_status,advertising_consent,created_at" as "*")
      .eq("advertising_consent" as never, true)
      .limit(5000),
    supabaseAdmin
      .from("abandoned_carts")
      .select("id,customer_name,phone,city,total,status,last_updated")
      .neq("status", "recovered")
      .limit(2000),
  ]);

  const rawOrders = (ordersRes.data ?? []) as unknown as Array<{
    id: string;
    user_id?: string | null;
    customer_name?: string | null;
    phone?: string | null;
    city?: string | null;
    total: number;
    payment_status?: string | null;
    advertising_consent?: boolean | null;
    created_at?: string | null;
  }>;

  const rawCarts = (cartsRes.data ?? []) as Array<{
    id: string;
    customer_name?: string | null;
    phone?: string | null;
    city?: string | null;
    total?: number | null;
    status?: string | null;
    last_updated?: string | null;
  }>;

  return segmentEligibleCustomers(rawOrders, rawCarts);
}

export const getMetaAudienceSegmentsSummary = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await assertMetaStaff(context);
    const [segmented, savedAudiences] = await Promise.all([
      loadConsentSegmentedCustomers(),
      readJsonSetting<SavedMetaAudienceRecord[]>(AUDIENCES_REGISTRY_KEY, []),
    ]);

    return {
      totalConsentedCustomers: segmented.totalConsentedCustomers,
      abandoned30dTotalUnfiltered: segmented.abandoned30dTotalUnfiltered,
      segments: {
        repeat_buyers: {
          count: segmented.segments.repeat_buyers.length,
          defaultName: SEGMENT_LABELS.repeat_buyers.name,
          description: SEGMENT_LABELS.repeat_buyers.description,
        },
        top_20_spenders: {
          count: segmented.segments.top_20_spenders.length,
          defaultName: SEGMENT_LABELS.top_20_spenders.name,
          description: SEGMENT_LABELS.top_20_spenders.description,
        },
        abandoned_30d: {
          count: segmented.segments.abandoned_30d.length,
          defaultName: SEGMENT_LABELS.abandoned_30d.name,
          description: SEGMENT_LABELS.abandoned_30d.description,
        },
      },
      savedAudiences,
    };
  });

export const syncMetaCustomAudience = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(
    z.object({
      segment: z.enum(["repeat_buyers", "top_20_spenders", "abandoned_30d"]),
      name: z.string().trim().min(3).max(90).optional(),
      existingMetaAudienceId: metaIdSchema.optional(),
    }),
  )
  .handler(async ({ data, context }) => {
    await assertMetaStaff(context, true);
    const [{ accountId }, segmented, registry] = await Promise.all([
      getActiveMetaAssets(),
      loadConsentSegmentedCustomers(),
      readJsonSetting<SavedMetaAudienceRecord[]>(AUDIENCES_REGISTRY_KEY, []),
    ]);

    const contacts = segmented.segments[data.segment];
    if (contacts.length === 0) {
      throw new Error(
        "لا يوجد عملاء موافقون إعلانياً ضمن هذه الشريحة حالياً. يُضاف العملاء تلقائياً عند تفعيل خيار الموافقة الإعلانية في الطلب.",
      );
    }

    const audienceName = data.name || SEGMENT_LABELS[data.segment].name;
    let metaAudienceId = data.existingMetaAudienceId;

    if (!metaAudienceId) {
      const created = await metaGateway<{ id: string }>(`/act_${accountId}/customaudiences`, "POST", {
        name: audienceName,
        subtype: "CUSTOM",
        description: SEGMENT_LABELS[data.segment].description,
        customer_file_source: "USER_PROVIDED_ONLY",
      });
      metaAudienceId = created.id;
    }

    // Hash all PII strictly on the server before uploading to Meta
    const schema = ["PHONE", "EMAIL", "FN", "LN", "CT", "COUNTRY", "EXTERN_ID"];
    const hashedRows = await Promise.all(
      contacts.map((c) =>
        Promise.all([
          sha256(c.phone),
          sha256(c.email),
          sha256(c.firstName),
          sha256(c.lastName),
          sha256(c.city),
          sha256(c.country || "ye"),
          sha256(c.externalId),
        ]),
      ),
    );

    // Upload in safe chunks of 500
    for (let i = 0; i < hashedRows.length; i += 500) {
      const chunk = hashedRows.slice(i, i + 500);
      await metaGateway(`/${metaAudienceId}/users`, "POST", {
        payload: {
          schema,
          data: chunk,
        },
      });
    }

    const nowIso = new Date().toISOString();
    const record: SavedMetaAudienceRecord = {
      id: `aud_${metaAudienceId}`,
      metaAudienceId,
      name: audienceName,
      segment: data.segment,
      subtype: "CUSTOM",
      uploadedCount: contacts.length,
      lastSyncedAt: nowIso,
    };

    const nextRegistry = [
      record,
      ...registry.filter((r) => r.metaAudienceId !== metaAudienceId),
    ].slice(0, 40);

    await writeSettingRaw(
      AUDIENCES_REGISTRY_KEY,
      JSON.stringify(nextRegistry),
      "سجل الجماهير المخصصة والمشابهة المزامنة مع Meta",
    );

    return { record, uploadedCount: contacts.length };
  });

export const createMetaLookalikeAudience = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(
    z.object({
      sourceMetaAudienceId: metaIdSchema,
      name: z.string().trim().min(3).max(90),
      country: z.string().regex(/^[A-Z]{2}$/, "رمز الدولة يجب أن يكون حرفين مثل YE أو SA"),
      ratio: z.number().min(0.01).max(0.05),
    }),
  )
  .handler(async ({ data, context }) => {
    await assertMetaStaff(context, true);
    const [{ accountId }, registry] = await Promise.all([
      getActiveMetaAssets(),
      readJsonSetting<SavedMetaAudienceRecord[]>(AUDIENCES_REGISTRY_KEY, []),
    ]);

    const created = await metaGateway<{ id: string }>(`/act_${accountId}/customaudiences`, "POST", {
      name: data.name,
      subtype: "LOOKALIKE",
      origin_audience_id: data.sourceMetaAudienceId,
      lookalike_spec: {
        type: "similarity",
        country: data.country,
        ratio: Number(data.ratio.toFixed(2)),
      },
    });

    const record: SavedMetaAudienceRecord = {
      id: `lal_${created.id}`,
      metaAudienceId: created.id,
      name: data.name,
      segment: "lookalike",
      subtype: "LOOKALIKE",
      sourceAudienceId: data.sourceMetaAudienceId,
      country: data.country,
      ratio: Number(data.ratio.toFixed(2)),
      uploadedCount: 0,
      lastSyncedAt: new Date().toISOString(),
    };

    const nextRegistry = [record, ...registry.filter((r) => r.metaAudienceId !== created.id)].slice(
      0,
      40,
    );
    await writeSettingRaw(
      AUDIENCES_REGISTRY_KEY,
      JSON.stringify(nextRegistry),
      "سجل الجماهير المخصصة والمشابهة المزامنة مع Meta",
    );

    return { record };
  });

export const removeSavedMetaAudienceRecord = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(z.object({ metaAudienceId: metaIdSchema }))
  .handler(async ({ data, context }) => {
    await assertMetaStaff(context, true);
    const registry = await readJsonSetting<SavedMetaAudienceRecord[]>(AUDIENCES_REGISTRY_KEY, []);
    const next = registry.filter((r) => r.metaAudienceId !== data.metaAudienceId);
    await writeSettingRaw(AUDIENCES_REGISTRY_KEY, JSON.stringify(next));
    return { ok: true };
  });

// ============================================================================
// 3. REUSABLE AD TEMPLATES LIBRARY
// ============================================================================

export const getMetaAdTemplates = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<MetaAdTemplate[]> => {
    await assertMetaStaff(context);
    const custom = await readJsonSetting<MetaAdTemplate[]>(AD_TEMPLATES_KEY, []);
    return [...custom, ...DEFAULT_AD_TEMPLATES];
  });

export const saveMetaAdTemplate = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(
    z.object({
      name: z.string().trim().min(2).max(60),
      category: z.enum(["offer", "bestseller", "skincare", "trust", "custom"]).default("custom"),
      headline: z.string().trim().min(2).max(40),
      message: z.string().trim().min(5).max(125),
    }),
  )
  .handler(async ({ data, context }) => {
    await assertMetaStaff(context, true);
    const existing = await readJsonSetting<MetaAdTemplate[]>(AD_TEMPLATES_KEY, []);
    const tpl: MetaAdTemplate = {
      id: `tpl_${crypto.randomUUID().slice(0, 8)}`,
      name: data.name,
      category: data.category,
      headline: data.headline,
      message: data.message,
      isDefault: false,
      createdAt: new Date().toISOString(),
    };
    const next = [tpl, ...existing].slice(0, 50);
    await writeSettingRaw(AD_TEMPLATES_KEY, JSON.stringify(next), "مكتبة قوالب إعلانات Meta المخصصة");
    return tpl;
  });

export const deleteMetaAdTemplate = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(z.object({ id: z.string().min(3).max(60) }))
  .handler(async ({ data, context }) => {
    await assertMetaStaff(context, true);
    const existing = await readJsonSetting<MetaAdTemplate[]>(AD_TEMPLATES_KEY, []);
    const next = existing.filter((t) => t.id !== data.id);
    await writeSettingRaw(AD_TEMPLATES_KEY, JSON.stringify(next));
    return { ok: true };
  });

// ============================================================================
// 4. CREATIVE A/B TESTING STUDIO (1 CAMPAIGN + 1 ADSET + 2 ADS WITH ROLLBACK)
// ============================================================================

const variantInputSchema = z.object({
  label: z.string().trim().min(1).max(30),
  headline: z.string().trim().min(2).max(40),
  message: z.string().trim().min(5).max(125),
  imageUrl: z.string().trim().min(3).max(1000),
});

export const createMetaAbTest = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(
    z.object({
      name: z.string().trim().min(3).max(80),
      productId: z.string().uuid().optional().nullable(),
      productName: z.string().trim().max(100).optional().nullable(),
      dailyBudget: z.number().int().min(1).max(10),
      link: z.string().url().startsWith("https://"),
      countries: z.array(z.string().regex(/^[A-Z]{2}$/)).min(1).max(10).optional(),
      ageMin: z.number().int().min(18).max(65).optional(),
      ageMax: z.number().int().min(18).max(65).optional(),
      gender: z.enum(["all", "female", "male"]).optional(),
      platforms: z.array(z.enum(["facebook", "instagram"])).min(1).max(2).optional(),
      variantA: variantInputSchema,
      variantB: variantInputSchema,
      confirmed: z.literal(true),
    }),
  )
  .handler(async ({ data, context }) => {
    await assertMetaStaff(context, true);
    const { accountId, pixelId, pageId } = await getActiveMetaAssets();
    const act = `/act_${accountId}`;

    const accountInfo = await metaGateway<{ id: string; currency: string }>(`/act_${accountId}`, "GET", undefined, {
      fields: "id,currency",
    }).catch(() => ({ id: act, currency: "USD" }));
    const dailyBudgetMinor = toMetaMinorUnits(data.dailyBudget, accountInfo.currency);

    const countries = data.countries?.length ? data.countries : ["YE"];
    const ageMin = data.ageMin ?? 18;
    const ageMax = Math.max(ageMin, data.ageMax ?? 50);
    const genders = data.gender === "male" ? [1] : data.gender === "female" ? [2] : undefined;
    const publisherPlatforms = data.platforms?.length ? data.platforms : ["facebook", "instagram"];

    const targeting: Record<string, unknown> = {
      geo_locations: { countries },
      age_min: ageMin,
      age_max: ageMax,
      ...(genders ? { genders } : {}),
      publisher_platforms: publisherPlatforms,
      targeting_automation: { advantage_audience: 1 },
    };

    const buildUtmLink = (variantTag: string) => {
      const u = new URL(data.link);
      u.searchParams.set("utm_source", "facebook");
      u.searchParams.set("utm_medium", "paid_ab");
      u.searchParams.set("utm_campaign", data.name.slice(0, 40));
      u.searchParams.set("utm_content", variantTag);
      return u.toString();
    };

    const created: {
      campaignId?: string;
      adsetId?: string;
      creativeAId?: string;
      adAId?: string;
      creativeBId?: string;
      adBId?: string;
    } = {};

    try {
      const [imgA, imgB] = await Promise.all([
        metaGateway<{ images?: Record<string, { hash: string }> }>(`${act}/adimages`, "POST", {
          url: await resolveSafeAdImageUrl(data.variantA.imageUrl),
        }),
        metaGateway<{ images?: Record<string, { hash: string }> }>(`${act}/adimages`, "POST", {
          url: await resolveSafeAdImageUrl(data.variantB.imageUrl),
        }),
      ]);
      const hashA = Object.values(imgA.images ?? {})[0]?.hash;
      const hashB = Object.values(imgB.images ?? {})[0]?.hash;
      if (!hashA || !hashB) throw new Error("لم تُرجع Meta رموز صور النسختين A و B");

      created.campaignId = (
        await metaGateway<{ id: string }>(`${act}/campaigns`, "POST", {
          name: `[A/B] ${data.name}`,
          objective: "OUTCOME_SALES",
          special_ad_categories: [],
          status: "PAUSED",
          is_adset_budget_sharing_enabled: false,
        })
      ).id;

      created.adsetId = (
        await metaGateway<{ id: string }>(`${act}/adsets`, "POST", {
          name: `${data.name} — مجموعة اختبار A/B`,
          campaign_id: created.campaignId,
          daily_budget: dailyBudgetMinor,
          bid_strategy: "LOWEST_COST_WITHOUT_CAP",
          billing_event: "IMPRESSIONS",
          optimization_goal: "OFFSITE_CONVERSIONS",
          destination_type: "WEBSITE",
          promoted_object: { pixel_id: pixelId, custom_event_type: "PURCHASE" },
          targeting,
          status: "PAUSED",
        })
      ).id;

      const linkA = buildUtmLink("variant_a");
      created.creativeAId = (
        await metaGateway<{ id: string }>(`${act}/adcreatives`, "POST", {
          name: `${data.name} — Creative A`,
          object_story_spec: {
            page_id: pageId,
            link_data: {
              link: linkA,
              message: data.variantA.message,
              name: data.variantA.headline,
              image_hash: hashA,
              call_to_action: { type: "SHOP_NOW", value: { link: linkA } },
            },
          },
        })
      ).id;

      created.adAId = (
        await metaGateway<{ id: string }>(`${act}/ads`, "POST", {
          name: `${data.name} — ${data.variantA.label}`,
          adset_id: created.adsetId,
          creative: { creative_id: created.creativeAId },
          status: "PAUSED",
        })
      ).id;

      const linkB = buildUtmLink("variant_b");
      created.creativeBId = (
        await metaGateway<{ id: string }>(`${act}/adcreatives`, "POST", {
          name: `${data.name} — Creative B`,
          object_story_spec: {
            page_id: pageId,
            link_data: {
              link: linkB,
              message: data.variantB.message,
              name: data.variantB.headline,
              image_hash: hashB,
              call_to_action: { type: "SHOP_NOW", value: { link: linkB } },
            },
          },
        })
      ).id;

      created.adBId = (
        await metaGateway<{ id: string }>(`${act}/ads`, "POST", {
          name: `${data.name} — ${data.variantB.label}`,
          adset_id: created.adsetId,
          creative: { creative_id: created.creativeBId },
          status: "PAUSED",
        })
      ).id;
    } catch (e) {
      let rolledBack = false;
      if (created.campaignId) {
        try {
          await metaGateway(`/${created.campaignId}`, "DELETE");
          rolledBack = true;
        } catch {
          /* best-effort rollback */
        }
      }
      throw new Error(
        `تعذر إطلاق اختبار A/B: ${e instanceof Error ? e.message : ""}${
          created.campaignId && rolledBack ? " (تم تنظيف الحملة غير المكتملة تلقائياً)" : ""
        }`,
      );
    }

    const record: MetaAbTestRecord = {
      id: `ab_${crypto.randomUUID().slice(0, 8)}`,
      name: data.name,
      productId: data.productId ?? null,
      productName: data.productName ?? null,
      campaignId: created.campaignId,
      adsetId: created.adsetId,
      dailyBudget: data.dailyBudget,
      currency: accountInfo.currency,
      countries,
      variantA: {
        adId: created.adAId,
        creativeId: created.creativeAId,
        label: data.variantA.label,
        headline: data.variantA.headline,
        message: data.variantA.message,
        imageUrl: data.variantA.imageUrl,
        status: "PAUSED",
      },
      variantB: {
        adId: created.adBId,
        creativeId: created.creativeBId,
        label: data.variantB.label,
        headline: data.variantB.headline,
        message: data.variantB.message,
        imageUrl: data.variantB.imageUrl,
        status: "PAUSED",
      },
      createdAt: new Date().toISOString(),
    };

    const existing = await readJsonSetting<MetaAbTestRecord[]>(AB_TESTS_REGISTRY_KEY, []);
    await writeSettingRaw(
      AB_TESTS_REGISTRY_KEY,
      JSON.stringify([record, ...existing].slice(0, 30)),
      "سجل اختبارات A/B الإعلانية المنظمة على Meta",
    );

    return {
      record,
      managerUrl: `https://adsmanager.facebook.com/adsmanager/manage/ads?act=${accountId}&selected_campaign_ids=${created.campaignId}`,
    };
  });

export type HydratedMetaAbTest = MetaAbTestRecord & {
  metricsA: AbVariantMetrics;
  metricsB: AbVariantMetrics;
  evaluation: AbTestEvaluation;
};

const EMPTY_METRICS = (adId: string): AbVariantMetrics => ({
  adId,
  impressions: 0,
  clicks: 0,
  ctr: null,
  cpc: null,
  spend: 0,
  purchases: 0,
  purchaseValue: 0,
  costPerPurchase: null,
  roas: null,
});

export const getMetaAbTests = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<HydratedMetaAbTest[]> => {
    await assertMetaStaff(context);
    const [tests, active] = await Promise.all([
      readJsonSetting<MetaAbTestRecord[]>(AB_TESTS_REGISTRY_KEY, []),
      getActiveMetaAssets(),
    ]);
    if (tests.length === 0) return [];

    const allAdIds = Array.from(
      new Set(tests.flatMap((t) => [t.variantA.adId, t.variantB.adId]).filter(Boolean)),
    ).slice(0, 60);

    const metricsByAd = new Map<string, AbVariantMetrics>();
    const statusByAd = new Map<string, string>();

    if (allAdIds.length > 0 && active.accountId) {
      const [insightsRes, statusRes] = await Promise.allSettled([
        metaGateway<{ data?: Array<MetaInsight & { ad_id?: string }> }>(
          `/act_${active.accountId}/insights`,
          "GET",
          undefined,
          {
            level: "ad",
            date_preset: "last_30d",
            fields:
              "ad_id,spend,impressions,clicks,inline_link_clicks,ctr,cpc,actions,action_values,purchase_roas",
            filtering: JSON.stringify([{ field: "ad.id", operator: "IN", value: allAdIds }]),
            limit: "100",
          },
        ),
        metaGateway<Record<string, { id: string; status?: string; effective_status?: string }>>(
          "/",
          "GET",
          undefined,
          {
            ids: allAdIds.join(","),
            fields: "status,effective_status",
          },
        ),
      ]);

      if (insightsRes.status === "fulfilled") {
        for (const row of insightsRes.value.data ?? []) {
          const adId = row.ad_id;
          if (!adId) continue;
          const parsed = parseMetaInsight(row);
          metricsByAd.set(adId, {
            adId,
            impressions: Number(parsed.impressions ?? 0),
            clicks: Number(parsed.linkClicks ?? row.clicks ?? 0),
            ctr: parsed.ctr ?? null,
            cpc: parsed.cpc ?? null,
            spend: Number(parsed.spend ?? 0),
            purchases: Number(parsed.purchases ?? 0),
            purchaseValue: Number(parsed.purchaseValue ?? 0),
            costPerPurchase: parsed.costPerPurchase ?? null,
            roas: parsed.roas ?? null,
          });
        }
      }

      if (statusRes.status === "fulfilled" && statusRes.value) {
        for (const [adId, info] of Object.entries(statusRes.value)) {
          if (info?.effective_status || info?.status) {
            statusByAd.set(adId, info.effective_status || info.status || "PAUSED");
          }
        }
      }
    }

    return tests.map((t) => {
      const metricsA = metricsByAd.get(t.variantA.adId) ?? EMPTY_METRICS(t.variantA.adId);
      const metricsB = metricsByAd.get(t.variantB.adId) ?? EMPTY_METRICS(t.variantB.adId);
      return {
        ...t,
        variantA: { ...t.variantA, status: statusByAd.get(t.variantA.adId) ?? t.variantA.status ?? "PAUSED" },
        variantB: { ...t.variantB, status: statusByAd.get(t.variantB.adId) ?? t.variantB.status ?? "PAUSED" },
        metricsA,
        metricsB,
        evaluation: evaluateAbTestWinner(metricsA, metricsB),
      };
    });
  });

export const pauseMetaAd = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(z.object({ adId: metaIdSchema, confirmed: z.literal(true) }))
  .handler(async ({ data, context }) => {
    await assertMetaStaff(context, true);
    await metaGateway(`/${data.adId}`, "POST", { status: "PAUSED" });
    return { adId: data.adId, status: "PAUSED" as const };
  });

export const deleteMetaAbTestRecord = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(z.object({ id: z.string().min(3).max(60) }))
  .handler(async ({ data, context }) => {
    await assertMetaStaff(context, true);
    const existing = await readJsonSetting<MetaAbTestRecord[]>(AB_TESTS_REGISTRY_KEY, []);
    await writeSettingRaw(
      AB_TESTS_REGISTRY_KEY,
      JSON.stringify(existing.filter((t) => t.id !== data.id)),
    );
    return { ok: true };
  });
