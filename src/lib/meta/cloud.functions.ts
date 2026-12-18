import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import {
  assertMetaStaff,
  metaGateway,
  metaGatewayPaginated,
  getActiveMetaAssets,
  saveActiveMetaAssetsRaw,
} from "./cloud.server";
import { aggregateParsedInsights, parseMetaInsight, type MetaInsight, type ParsedMetaInsight } from "./insights";
import { resolveMetaRetailerId, toMetaMinorUnits } from "./helpers";

export type CloudCampaign = {
  id: string;
  name: string;
  status: string;
  effective_status?: string;
  objective?: string;
  budget_remaining?: string;
  daily_budget?: string;
  lifetime_budget?: string;
  start_time?: string;
  stop_time?: string;
};
export type CloudAccount = {
  id: string;
  name: string;
  currency: string;
  account_status?: number;
  timezone_name?: string;
};
export type CloudPage = { id: string; name: string; link?: string };
type Named = { id: string; name: string };
const msg = (r: PromiseSettledResult<unknown>) =>
  r.status === "rejected" ? [r.reason instanceof Error ? r.reason.message : "تعذر جلب بيانات Meta"] : [];

export const getMetaCloudStatus = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await assertMetaStaff(context);
    const active = await getActiveMetaAssets();
    const results = await Promise.allSettled([
      metaGateway<CloudAccount>(`/act_${active.accountId}`, "GET", undefined, {
        fields: "id,name,currency,account_status,timezone_name",
      }),
      metaGateway<{ data: CloudPage[]; paging?: { next?: string } }>("/me/accounts", "GET", undefined, {
        fields: "id,name,link",
        limit: "50",
      }),
      metaGateway<{ data: CloudCampaign[]; paging?: { next?: string } }>(
        `/act_${active.accountId}/campaigns`,
        "GET",
        undefined,
        {
          fields:
            "id,name,status,effective_status,objective,budget_remaining,daily_budget,lifetime_budget,start_time,stop_time",
          limit: "100",
        },
      ),
      metaGateway<Named>(`/${active.pixelId}`, "GET", undefined, { fields: "id,name" }),
      active.catalogId
        ? metaGateway<Named>(`/${active.catalogId}`, "GET", undefined, { fields: "id,name" })
        : Promise.resolve(null),
    ]);
    const [account, pages, campaigns, pixel, catalog] = results;
    return {
      connected: account.status === "fulfilled",
      active,
      account: account.status === "fulfilled" ? account.value : null,
      pages: pages.status === "fulfilled" ? pages.value.data : [],
      campaigns:
        campaigns.status === "fulfilled"
          ? campaigns.value.data.filter((c) => c.status !== "ARCHIVED" && c.status !== "DELETED")
          : [],
      campaignsVerified: campaigns.status === "fulfilled",
      pixelId: active.pixelId,
      pixelName: pixel.status === "fulfilled" ? pixel.value.name : null,
      pixelVerified: pixel.status === "fulfilled",
      catalogId: active.catalogId ?? null,
      catalogName: catalog.status === "fulfilled" ? catalog.value?.name ?? null : null,
      catalogVerified: Boolean(active.catalogId && catalog.status === "fulfilled" && catalog.value),
      partial:
        (pages.status === "fulfilled" && Boolean(pages.value.paging?.next)) ||
        (campaigns.status === "fulfilled" && Boolean(campaigns.value.paging?.next)),
      error: results.slice(0, 4).flatMap(msg).join(" • ") || null,
    };
  });

const INSIGHT_FIELDS =
  "spend,impressions,reach,frequency,inline_link_clicks,clicks,cpc,cpm,ctr,actions,action_values,purchase_roas";

export const getMetaLiveInsights = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator(
    z.object({
      period: z.enum(["today", "last_7d", "last_30d", "custom"]),
      since: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
      until: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
    }),
  )
  .handler(async ({ data, context }) => {
    await assertMetaStaff(context);
    const active = await getActiveMetaAssets();

    const dateQuery: Record<string, string> =
      data.period === "custom" && data.since && data.until
        ? { time_range: JSON.stringify({ since: data.since, until: data.until }) }
        : { date_preset: data.period === "custom" ? "last_7d" : data.period };

    const rangeSinceIso = (() => {
      if (data.period === "custom" && data.since) return `${data.since}T00:00:00.000Z`;
      const days = data.period === "today" ? 1 : data.period === "last_30d" ? 30 : 7;
      return new Date(Date.now() - days * 86_400_000).toISOString();
    })();
    const rangeUntilIso =
      data.period === "custom" && data.until
        ? `${data.until}T23:59:59.999Z`
        : new Date().toISOString();

    const [account, accountReport, dailyReport, campaignReport, ordersRes] = await Promise.all([
      metaGateway<CloudAccount>(`/act_${active.accountId}`, "GET", undefined, {
        fields: "id,name,currency",
      }),
      metaGatewayPaginated<MetaInsight>(
        `/act_${active.accountId}/insights`,
        { ...dateQuery, level: "account", fields: INSIGHT_FIELDS, limit: "50" },
        4,
      ),
      metaGatewayPaginated<MetaInsight>(
        `/act_${active.accountId}/insights`,
        { ...dateQuery, level: "account", time_increment: "1", fields: INSIGHT_FIELDS, limit: "90" },
        4,
      ).catch(() => ({ data: [] as MetaInsight[], truncated: false })),
      metaGatewayPaginated<MetaInsight>(
        `/act_${active.accountId}/insights`,
        {
          ...dateQuery,
          level: "campaign",
          fields: `campaign_id,campaign_name,${INSIGHT_FIELDS}`,
          limit: "100",
        },
        4,
      ).catch(() => ({ data: [] as MetaInsight[], truncated: false })),
      context.supabase
        .from("orders")
        .select("id,total,currency,payment_status,created_at")
        .eq("payment_status", "paid")
        .gte("created_at", rangeSinceIso)
        .lte("created_at", rangeUntilIso)
        .limit(1000),
    ]);

    const summary: ParsedMetaInsight = aggregateParsedInsights(
      accountReport.data.map((row) => parseMetaInsight(row)),
    );
    const daily = dailyReport.data
      .map((row) => parseMetaInsight(row))
      .sort((a, b) => (a.dateStart ?? "").localeCompare(b.dateStart ?? ""));
    const campaigns = campaignReport.data
      .map((row) => parseMetaInsight(row))
      .sort((a, b) => (b.spend ?? 0) - (a.spend ?? 0));

    const paidOrders = ordersRes.data ?? [];
    const storeRevenue = Number(
      paidOrders.reduce((acc, o) => acc + Number(o.total || 0), 0).toFixed(2),
    );
    const storeCurrency = paidOrders[0]?.currency || account.currency;

    return {
      ...summary,
      currency: account.currency,
      accountId: active.accountId,
      daily,
      campaigns,
      truncated: accountReport.truncated || campaignReport.truncated,
      storeOrders: {
        paidCount: paidOrders.length,
        paidRevenue: storeRevenue,
        currency: storeCurrency,
        trueRoas:
          summary.spend && summary.spend > 0 && storeCurrency === account.currency
            ? Number((storeRevenue / summary.spend).toFixed(2))
            : null,
      },
    };
  });

export const getAvailableMetaAssets = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator(z.object({ accountId: z.string().regex(/^\d{5,25}$/).optional() }))
  .handler(async ({ data, context }) => {
    await assertMetaStaff(context, true);
    const accountId = data.accountId ?? (await getActiveMetaAssets()).accountId;
    const results = await Promise.allSettled([
      metaGateway<{ data: { account_id: string; name: string }[] }>("/me/adaccounts", "GET", undefined, {
        fields: "account_id,name",
        limit: "50",
      }),
      metaGateway<{ data: Named[] }>(`/act_${accountId}/adspixels`, "GET", undefined, {
        fields: "id,name",
        limit: "50",
      }),
      metaGateway<{ data: Named[] }>("/me/accounts", "GET", undefined, {
        fields: "id,name",
        limit: "50",
      }),
      metaGateway<{ data: Named[] }>("/me/businesses", "GET", undefined, {
        fields: "id,name",
        limit: "25",
      }),
    ]);
    const [accounts, pixels, pages, businesses] = results;

    let catalogs: Named[] = [];
    if (businesses.status === "fulfilled" && businesses.value.data.length > 0) {
      const catResults = await Promise.allSettled(
        businesses.value.data.slice(0, 5).map((b) =>
          metaGateway<{ data: Named[] }>(`/${b.id}/owned_product_catalogs`, "GET", undefined, {
            fields: "id,name",
            limit: "25",
          }),
        ),
      );
      const seen = new Map<string, Named>();
      for (const r of catResults) {
        if (r.status === "fulfilled") {
          for (const c of r.value.data ?? []) {
            if (c?.id && !seen.has(c.id)) seen.set(c.id, c);
          }
        }
      }
      catalogs = Array.from(seen.values());
    }

    return {
      accounts:
        accounts.status === "fulfilled"
          ? accounts.value.data.map((a) => ({ id: a.account_id, name: a.name }))
          : [],
      pixels: pixels.status === "fulfilled" ? pixels.value.data : [],
      pages: pages.status === "fulfilled" ? pages.value.data : [],
      catalogs,
      error: results.slice(0, 3).flatMap(msg).join(" • ") || null,
    };
  });

const idSchema = z.string().regex(/^\d{5,25}$/, "معرّف غير صالح");
export const saveActiveMetaAssets = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(
    z.object({
      accountId: idSchema,
      pixelId: idSchema,
      pageId: idSchema,
      catalogId: idSchema.nullable().optional(),
    }),
  )
  .handler(async ({ data, context }) => {
    await assertMetaStaff(context, true);
    const checks: Promise<unknown>[] = [
      metaGateway(`/act_${data.accountId}`, "GET", undefined, { fields: "id" }),
      metaGateway(`/${data.pixelId}`, "GET", undefined, { fields: "id" }),
      metaGateway(`/${data.pageId}`, "GET", undefined, { fields: "id" }),
    ];
    if (data.catalogId) {
      checks.push(metaGateway(`/${data.catalogId}`, "GET", undefined, { fields: "id" }));
    }
    await Promise.all(checks);
    return saveActiveMetaAssetsRaw({
      accountId: data.accountId,
      pixelId: data.pixelId,
      pageId: data.pageId,
      catalogId: data.catalogId ?? null,
    });
  });

/** البحث الحي في اهتمامات Meta Targeting API لإرجاع معرّفات حقيقية (Interest IDs) */
export const searchMetaInterests = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator(z.object({ query: z.string().trim().min(2).max(80) }))
  .handler(async ({ data, context }) => {
    await assertMetaStaff(context);
    const res = await metaGateway<{
      data?: Array<{
        id: string;
        name: string;
        audience_size_lower_bound?: number;
        audience_size_upper_bound?: number;
        topic?: string;
      }>;
    }>("/search", "GET", undefined, {
      type: "adinterest",
      q: data.query,
      limit: "15",
      locale: "ar_AR",
    });
    return (res.data ?? []).map((item) => ({
      id: item.id,
      name: item.name,
      topic: item.topic ?? null,
      audienceMin: item.audience_size_lower_bound ?? null,
      audienceMax: item.audience_size_upper_bound ?? null,
    }));
  });

const sha256 = async (v: string) =>
  Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(v))))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");

export const normalizePhone = (p: string) => {
  const d = p.replace(/\D/g, "").replace(/^00/, "");
  if (!d) return "";
  if (d.startsWith("967")) return d;
  return `967${d.replace(/^0/, "")}`;
};

// Creates campaign → ad set → creative → ad, all PAUSED; rolls back orphaned campaign if any step fails.
export const createMetaWebsiteAd = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(
    z.object({
      name: z.string().trim().min(3).max(80),
      dailyBudget: z.number().int().min(1).max(10),
      link: z.string().url().startsWith("https://"),
      imageUrl: z.string().trim().min(3).max(1000),
      message: z.string().trim().min(5).max(125),
      headline: z.string().trim().min(2).max(40),
      confirmed: z.literal(true),
      destinationType: z.enum(["website", "whatsapp"]).optional(),
      whatsappNumber: z.string().trim().max(25).optional(),
      countries: z.array(z.string().regex(/^[A-Z]{2}$/)).min(1).max(10).optional(),
      ageMin: z.number().int().min(18).max(65).optional(),
      ageMax: z.number().int().min(18).max(65).optional(),
      gender: z.enum(["all", "female", "male"]).optional(),
      platforms: z.array(z.enum(["facebook", "instagram"])).min(1).max(2).optional(),
      interestIds: z.array(z.object({ id: z.string().regex(/^\d{5,25}$/), name: z.string().max(80) })).max(15).optional(),
      cards: z
        .array(
          z.object({
            link: z.string().url().startsWith("https://"),
            imageUrl: z.string().trim().min(3).max(1000),
            name: z.string().trim().min(1).max(40),
            price: z.string().max(20).optional(),
          }),
        )
        .min(2)
        .max(5)
        .optional(),
    }),
  )
  .handler(async ({ data, context }) => {
    await assertMetaStaff(context, true);
    const { accountId, pixelId, pageId } = await getActiveMetaAssets();
    const act = `/act_${accountId}`;
    const isWhatsApp = data.destinationType === "whatsapp";

    const accountInfo = await metaGateway<CloudAccount>(`/act_${accountId}`, "GET", undefined, {
      fields: "id,currency",
    }).catch(() => ({ id: act, name: "", currency: "USD" }));
    const dailyBudgetMinor = toMetaMinorUnits(data.dailyBudget, accountInfo.currency);

    const countries = data.countries?.length ? data.countries : ["YE"];
    const ageMin = data.ageMin ?? 18;
    const ageMax = Math.max(ageMin, data.ageMax ?? 65);
    const genders = data.gender === "male" ? [1] : data.gender === "female" ? [2] : undefined;
    const publisherPlatforms = data.platforms?.length ? data.platforms : ["facebook", "instagram"];

    const targeting: Record<string, unknown> = {
      geo_locations: { countries },
      age_min: ageMin,
      age_max: ageMax,
      ...(genders ? { genders } : {}),
      publisher_platforms: publisherPlatforms,
      ...(data.interestIds?.length
        ? { flexible_spec: [{ interests: data.interestIds.map((i) => ({ id: i.id, name: i.name })) }] }
        : {}),
      targeting_automation: { advantage_audience: data.interestIds?.length ? 0 : 1 },
    };

    const targetLink = new URL(
      isWhatsApp && data.whatsappNumber
        ? `https://wa.me/${normalizePhone(data.whatsappNumber)}?text=${encodeURIComponent(`مرحباً، أود الاستفسار عن ${data.headline}`)}`
        : data.link,
    );
    if (!isWhatsApp) {
      targetLink.searchParams.set("utm_source", "facebook");
      targetLink.searchParams.set("utm_medium", "paid");
      targetLink.searchParams.set("utm_campaign", data.name.slice(0, 50));
    }

    const created: { campaignId?: string; adsetId?: string; creativeId?: string; adId?: string } = {};
    try {
      const img = await metaGateway<{ images?: Record<string, { hash: string }> }>(`${act}/adimages`, "POST", {
        url: await resolveAdImageUrl(data.imageUrl),
      });
      const imageHash = Object.values(img.images ?? {})[0]?.hash;
      if (!imageHash) throw new Error("لم تُرجع Meta رمز الصورة");

      created.campaignId = (
        await metaGateway<{ id: string }>(`${act}/campaigns`, "POST", {
          name: data.name,
          objective: isWhatsApp ? "OUTCOME_ENGAGEMENT" : "OUTCOME_SALES",
          special_ad_categories: [],
          status: "PAUSED",
          is_adset_budget_sharing_enabled: false,
        })
      ).id;

      const adsetBody: Record<string, unknown> = isWhatsApp
        ? {
            name: `${data.name} — واتساب`,
            campaign_id: created.campaignId,
            daily_budget: dailyBudgetMinor,
            bid_strategy: "LOWEST_COST_WITHOUT_CAP",
            billing_event: "IMPRESSIONS",
            optimization_goal: "CONVERSATIONS",
            destination_type: "WHATSAPP",
            promoted_object: { page_id: pageId },
            targeting,
            status: "PAUSED",
          }
        : {
            name: `${data.name} — ${countries.join("/")}`,
            campaign_id: created.campaignId,
            daily_budget: dailyBudgetMinor,
            bid_strategy: "LOWEST_COST_WITHOUT_CAP",
            billing_event: "IMPRESSIONS",
            optimization_goal: "OFFSITE_CONVERSIONS",
            destination_type: "WEBSITE",
            promoted_object: { pixel_id: pixelId, custom_event_type: "PURCHASE" },
            targeting,
            status: "PAUSED",
          };

      created.adsetId = (await metaGateway<{ id: string }>(`${act}/adsets`, "POST", adsetBody)).id;

      const utm = (u: string) => {
        const x = new URL(u);
        targetLink.searchParams.forEach((v, k) => x.searchParams.set(k, v));
        return x.toString();
      };

      const children =
        !isWhatsApp && data.cards
          ? await Promise.all(
              data.cards.map(async (c) => {
                const r = await metaGateway<{ images?: Record<string, { hash: string }> }>(
                  `${act}/adimages`,
                  "POST",
                  { url: await resolveAdImageUrl(c.imageUrl) },
                );
                const hash = Object.values(r.images ?? {})[0]?.hash;
                if (!hash) throw new Error(`لم تُرجع Meta رمز صورة «${c.name}»`);
                const l = utm(c.link);
                return {
                  link: l,
                  name: c.name,
                  ...(c.price ? { description: `${c.price} — تسوق الآن` } : {}),
                  image_hash: hash,
                  call_to_action: { type: "SHOP_NOW", value: { link: l } },
                };
              }),
            )
          : null;

      const linkData = children
        ? {
            link: targetLink.toString(),
            message: data.message,
            child_attachments: children,
            multi_share_optimized: true,
            multi_share_end_card: false,
          }
        : {
            link: targetLink.toString(),
            message: data.message,
            name: data.headline,
            image_hash: imageHash,
            call_to_action: isWhatsApp
              ? { type: "WHATSAPP_MESSAGE", value: { app_destination: "WHATSAPP" } }
              : { type: "SHOP_NOW", value: { link: targetLink.toString() } },
          };

      created.creativeId = (
        await metaGateway<{ id: string }>(`${act}/adcreatives`, "POST", {
          name: data.name,
          object_story_spec: { page_id: pageId, link_data: linkData },
        })
      ).id;

      created.adId = (
        await metaGateway<{ id: string }>(`${act}/ads`, "POST", {
          name: data.name,
          adset_id: created.adsetId,
          creative: { creative_id: created.creativeId },
          status: "PAUSED",
        })
      ).id;
    } catch (e) {
      const step = !created.campaignId
        ? "الحملة"
        : !created.adsetId
          ? "المجموعة الإعلانية"
          : !created.creativeId
            ? "المحتوى"
            : "الإعلان";

      // Automatic rollback: delete partially-created PAUSED campaign so no orphaned resources remain
      let rolledBack = false;
      if (created.campaignId) {
        try {
          await metaGateway(`/${created.campaignId}`, "DELETE");
          rolledBack = true;
        } catch {
          /* rollback best-effort */
        }
      }

      throw new Error(
        `توقف الإنشاء عند ${step}: ${e instanceof Error ? e.message : ""}${
          created.campaignId
            ? rolledBack
              ? " (تم تنظيف الحملة غير المكتملة تلقائياً)"
              : ` (أُنشئت الحملة ${created.campaignId} متوقفة)`
            : ""
        }`,
      );
    }

    let previewHtml: string | null = null;
    try {
      previewHtml =
        (
          await metaGateway<{ data?: { body: string }[] }>(`/${created.adId}/previews`, "GET", undefined, {
            ad_format: "DESKTOP_FEED_STANDARD",
          })
        ).data?.[0]?.body ?? null;
    } catch {
      /* preview optional */
    }
    const previewUrl = previewHtml?.match(/src="([^"]+)"/)?.[1]?.replace(/&amp;/g, "&") ?? null;
    return {
      ...created,
      previewUrl,
      managerUrl: `https://adsmanager.facebook.com/adsmanager/manage/ads?act=${accountId}&selected_campaign_ids=${created.campaignId}`,
    };
  });

// Sends an enriched server Purchase only for a paid order; event_id = order id for browser/server dedup.
export const sendMetaPaidPurchase = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(
    z.object({
      orderId: z.string().uuid(),
      fbp: z.string().max(200).optional(),
      fbc: z.string().max(300).optional(),
      userAgent: z.string().max(400).optional(),
    }),
  )
  .handler(async ({ data, context }) => {
    await assertMetaStaff(context, true);
    const { data: order, error } = await context.supabase
      .from("orders")
      .select(
        "id,user_id,customer_name,phone,city,total,currency,payment_status,created_at,advertising_consent,meta_capi_sent_at" as "*",
      )
      .eq("id", data.orderId)
      .single();
    if (error || !order) throw new Error("الطلب غير موجود");
    const o = order as unknown as {
      id: string;
      user_id: string | null;
      customer_name: string | null;
      phone: string | null;
      city: string | null;
      total: number;
      currency: string | null;
      payment_status: string;
      created_at: string;
      advertising_consent: boolean;
      meta_capi_sent_at: string | null;
    };
    if (o.payment_status !== "paid") throw new Error("لا يُرسل الشراء إلا بعد تأكيد الدفع");
    if (!o.advertising_consent) return { sent: false, reason: "no_consent" };
    if (o.meta_capi_sent_at) return { sent: false, reason: "already_sent" };
    const eventTime = Math.floor(new Date(o.created_at).getTime() / 1000);
    if (Date.now() / 1000 - eventTime > 7 * 86400) return { sent: false, reason: "too_old" };

    const [{ readOrderMetaAttribution }, { sanitizeFbc, sanitizeFbp, sanitizeUserAgent }] =
      await Promise.all([import("./attribution.server"), import("./automation")]);

    const [{ pixelId }, orderItemsRes, storedAttr] = await Promise.all([
      getActiveMetaAssets(),
      context.supabase
        .from("order_items")
        .select("product_id,quantity,price,products(sku)")
        .eq("order_id", o.id),
      readOrderMetaAttribution(o.id),
    ]);

    const phone = normalizePhone(o.phone ?? "");
    const nameParts = (o.customer_name ?? "").trim().toLowerCase().split(/\s+/).filter(Boolean);
    const firstName = nameParts[0] ?? "";
    const lastName = nameParts.length > 1 ? nameParts.slice(1).join(" ") : "";
    const cityNorm = (o.city ?? "").trim().toLowerCase().replace(/\s+/g, "");

    let emailNorm = "";
    if (o.user_id) {
      try {
        const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
        const u = await supabaseAdmin.auth.admin.getUserById(o.user_id);
        emailNorm = (u.data?.user?.email ?? "").trim().toLowerCase();
      } catch {
        /* optional */
      }
    }

    const resolvedFbp = sanitizeFbp(data.fbp) ?? storedAttr?.fbp;
    const resolvedFbc = sanitizeFbc(data.fbc) ?? storedAttr?.fbc;
    const resolvedUa = sanitizeUserAgent(data.userAgent) ?? storedAttr?.userAgent;

    const userData: Record<string, unknown> = {
      country: [await sha256("ye")],
      external_id: [await sha256(o.user_id || o.id)],
    };
    if (phone) userData["ph"] = [await sha256(phone)];
    if (emailNorm) userData["em"] = [await sha256(emailNorm)];
    if (firstName) userData["fn"] = [await sha256(firstName)];
    if (lastName) userData["ln"] = [await sha256(lastName)];
    if (cityNorm) userData["ct"] = [await sha256(cityNorm)];
    if (resolvedFbp) userData["fbp"] = resolvedFbp;
    if (resolvedFbc) userData["fbc"] = resolvedFbc;
    if (resolvedUa) userData["client_user_agent"] = resolvedUa;

    const rawItems = (orderItemsRes.data ?? []) as Array<{
      product_id: string | null;
      quantity: number;
      price: number;
      products?: { sku?: string | null } | null;
    }>;
    const contents = rawItems
      .filter((it) => Boolean(it.product_id))
      .map((it) => ({
        id: resolveMetaRetailerId({ id: it.product_id!, sku: it.products?.sku ?? null }),
        quantity: Number(it.quantity || 1),
        item_price: Number(it.price || 0),
      }));

    await metaGateway(`/${pixelId}/events`, "POST", {
      data: [
        {
          event_name: "Purchase",
          event_time: eventTime,
          event_id: o.id,
          event_source_url: "https://ehabstore.com/checkout",
          action_source: "website",
          user_data: userData,
          custom_data: {
            value: Number(o.total),
            currency: (o.currency || "USD").toUpperCase(),
            order_id: o.id,
            content_type: "product",
            ...(contents.length > 0
              ? {
                  content_ids: contents.map((c) => c.id),
                  contents,
                  num_items: contents.reduce((sum, c) => sum + c.quantity, 0),
                }
              : {}),
          },
        },
      ],
      partner_agent: "lovable",
    });
    await context.supabase
      .from("orders")
      .update({ meta_capi_sent_at: new Date().toISOString() } as never)
      .eq("id", o.id);
    return { sent: true };
  });

async function resolveAdImageUrl(src: string): Promise<string> {
  const { isSafeExternalHttpsUrl, normalizeMediaPath } = await import("@/lib/media-url");
  if (src.startsWith("https://")) {
    if (!isSafeExternalHttpsUrl(src)) throw new Error("رابط صورة الإعلان غير صالح");
    return src;
  }
  const path = normalizeMediaPath(src);
  if (!path || !/\.(webp|jpe?g|png|gif|avif)$/i.test(path)) {
    throw new Error("مسار صورة المنتج غير صالح");
  }
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const candidatePaths = path.startsWith("products/")
    ? [path, path.replace(/^products\//, "products/thumbs/")]
    : [path];
  for (const bucket of ["store-media", "store-images", "product-images"] as const) {
    for (const candidate of candidatePaths) {
      const r = await supabaseAdmin.storage.from(bucket).createSignedUrl(candidate, 3600);
      if (r.data?.signedUrl) return r.data.signedUrl;
    }
  }
  throw new Error("تعذر الوصول لصورة المنتج");
}
