/**
 * Pure, decoupled automation engines for Meta Ads & Catalog:
 * 1. Event-Driven Catalog Sync diff helpers
 * 2. Campaign Guardrails & Optimization Rules engine
 * 3. Consent-verified Custom & Lookalike Audience segmentation
 * 4. Creative A/B Testing Studio evaluator & starter Arabic templates
 * 5. Order Attribution (_fbp / _fbc / userAgent) sanitization & bounded map
 */

import type { ParsedMetaInsight } from "./insights";

// ============================================================================
// 1. EVENT-DRIVEN CATALOG SYNC DIFF HELPER
// ============================================================================

export type CatalogProductSnapshot = {
  price: number;
  discount_price?: number | null | undefined;
  stock: number;
  status: boolean;
  name?: string | undefined;
  sku?: string | null | undefined;
  images?: string[] | undefined;
};

export function shouldAutoSyncProductToMeta(
  prev: CatalogProductSnapshot | null | undefined,
  next: CatalogProductSnapshot,
): { sync: boolean; reason: "new_product" | "out_of_stock" | "restocked" | "price_or_details" | "unchanged" } {
  if (!prev) return { sync: true, reason: "new_product" };
  if (prev.stock > 0 && next.stock <= 0) return { sync: true, reason: "out_of_stock" };
  if (prev.stock <= 0 && next.stock > 0) return { sync: true, reason: "restocked" };
  if (
    Number(prev.price) !== Number(next.price) ||
    Number(prev.discount_price ?? 0) !== Number(next.discount_price ?? 0) ||
    Number(prev.stock) !== Number(next.stock) ||
    Boolean(prev.status) !== Boolean(next.status) ||
    (prev.name ?? "") !== (next.name ?? "") ||
    (prev.sku ?? "") !== (next.sku ?? "") ||
    JSON.stringify(prev.images ?? []) !== JSON.stringify(next.images ?? [])
  ) {
    return { sync: true, reason: "price_or_details" };
  }
  return { sync: false, reason: "unchanged" };
}

// ============================================================================
// 2. AUTOMATED CAMPAIGN GUARDRAILS & ALERTS ENGINE
// ============================================================================

export type GuardrailRuleConfig = {
  enabled: boolean;
  /** الحد الأقصى لتكلفة الشراء (CPA) بعملة الحساب الإعلاني */
  maxCpa: number;
  /** الحد الأقصى للإنفاق دون أي إضافة للسلة أو شراء قبل التنبيه للإيقاف */
  minSpendNoResults: number;
  /** عتبة ROAS لاقتراح رفع الميزانية +20% (مثلاً 3x) */
  scaleRoasThreshold: number;
  /** حد التكرار (Frequency) لاقتراح تجديد التصميم الإعلاني */
  maxFrequency: number;
  /** الحد الأدنى لمرات الظهور قبل إصدار حكم */
  minImpressions: number;
};

export const DEFAULT_GUARDRAILS_CONFIG: GuardrailRuleConfig = {
  enabled: true,
  maxCpa: 8,
  minSpendNoResults: 5,
  scaleRoasThreshold: 3,
  maxFrequency: 3.5,
  minImpressions: 300,
};

export type GuardrailAlert = {
  id: string;
  campaignId: string;
  campaignName: string;
  severity: "critical" | "warning" | "opportunity";
  rule: "spend_no_results" | "high_cpa" | "scale_winner" | "high_frequency";
  title: string;
  message: string;
  metricLabel: string;
  recommendedAction: "pause" | "scale_budget" | "refresh_creative";
  suggestedDailyBudget?: number | undefined;
};

export type CampaignGuardrailContext = {
  /** خريطة الميزانية اليومية الحالية بالوحدة الكاملة (مثلاً 2$) لكل campaignId */
  dailyBudgetsById?: Record<string, number> | undefined;
  /** حالة الحملة الحالية لتجاهل الحملات المتوقفة عند اقتراح الإيقاف */
  statusById?: Record<string, string> | undefined;
  /** عملة الحساب الإعلاني */
  currency?: string | undefined;
  /** True ROAS الفعلي للحساب (اختياري لدعم التوصيات) */
  accountTrueRoas?: number | null | undefined;
};

const SEVERITY_RANK: Record<GuardrailAlert["severity"], number> = {
  critical: 0,
  opportunity: 1,
  warning: 2,
};

export function evaluateCampaignGuardrails(
  campaigns: ParsedMetaInsight[],
  config: GuardrailRuleConfig = DEFAULT_GUARDRAILS_CONFIG,
  ctx: CampaignGuardrailContext = {},
): GuardrailAlert[] {
  if (!config.enabled || campaigns.length === 0) return [];

  const cur = (ctx.currency || "USD").toUpperCase();
  const alerts: GuardrailAlert[] = [];

  for (const c of campaigns) {
    const campaignId = c.campaignId;
    if (!campaignId) continue;

    const status = (ctx.statusById?.[campaignId] ?? "ACTIVE").toUpperCase();
    const isPaused = status === "PAUSED" || status === "ARCHIVED" || status === "DELETED";
    const name = c.campaignName || campaignId;
    const spend = Number(c.spend ?? 0);
    const impressions = Number(c.impressions ?? 0);
    const purchases = Number(c.purchases ?? 0);
    const addToCart = Number(c.addToCart ?? 0);
    const cpa = c.costPerPurchase != null ? Number(c.costPerPurchase) : null;
    const roas = c.roas != null ? Number(c.roas) : null;
    const frequency = c.frequency != null ? Number(c.frequency) : null;

    if (impressions < config.minImpressions && spend < config.minSpendNoResults) {
      continue;
    }

    // Rule 1: Spend without AddToCart or Purchases → Pause recommendation
    if (!isPaused && spend >= config.minSpendNoResults && purchases === 0 && addToCart === 0) {
      alerts.push({
        id: `${campaignId}:spend_no_results`,
        campaignId,
        campaignName: name,
        severity: "critical",
        rule: "spend_no_results",
        title: "إنفاق دون إضافات للسلة أو مبيعات",
        message: `أنفقت الحملة ${spend.toFixed(2)} ${cur} دون أي إضافة للسلة أو عملية شراء. يُوصى بإيقافها مؤقتاً ومراجعة التصميم أو الجمهور.`,
        metricLabel: `الإنفاق ${spend.toFixed(2)} ${cur} · 0 سلة · 0 شراء`,
        recommendedAction: "pause",
      });
    } else if (!isPaused && spend >= config.maxCpa && purchases === 0 && addToCart > 0) {
      alerts.push({
        id: `${campaignId}:spend_no_results`,
        campaignId,
        campaignName: name,
        severity: "warning",
        rule: "spend_no_results",
        title: "تجاوز حد CPA دون شراء مؤكد",
        message: `سجّلت الحملة ${addToCart} إضافة للسلة بإنفاق ${spend.toFixed(2)} ${cur} دون إتمام شراء. راجع صفحة الدفع والسعر أو أوقف الحملة.`,
        metricLabel: `الإنفاق ${spend.toFixed(2)} ${cur} · ${addToCart} إضافة للسلة`,
        recommendedAction: "pause",
      });
    }

    // Rule 2: CPA exceeds configured threshold
    if (!isPaused && purchases > 0 && cpa !== null && cpa > config.maxCpa) {
      alerts.push({
        id: `${campaignId}:high_cpa`,
        campaignId,
        campaignName: name,
        severity: "critical",
        rule: "high_cpa",
        title: "ارتفاع تكلفة الشراء (CPA) فوق الحد المسموح",
        message: `تكلفة الشراء الحالية ${cpa.toFixed(2)} ${cur} تتجاوز الحد المحدد (${config.maxCpa} ${cur}). يُوصى بتقليل الإنفاق أو اختبار إعلان بديل.`,
        metricLabel: `CPA: ${cpa.toFixed(2)} ${cur} (الحد ${config.maxCpa} ${cur})`,
        recommendedAction: "pause",
      });
    }

    // Rule 3: High ROAS winning campaign → Scale budget +20% (clamped 1..10)
    const effectiveRoas = roas ?? (purchases > 0 ? ctx.accountTrueRoas ?? null : null);
    if (purchases > 0 && effectiveRoas !== null && effectiveRoas >= config.scaleRoasThreshold) {
      const currentBudget = ctx.dailyBudgetsById?.[campaignId];
      const nextBudget =
        currentBudget && currentBudget > 0
          ? Math.min(10, Math.max(currentBudget + 1, Math.round(currentBudget * 1.2)))
          : undefined;
      if (!currentBudget || currentBudget < 10) {
        alerts.push({
          id: `${campaignId}:scale_winner`,
          campaignId,
          campaignName: name,
          severity: "opportunity",
          rule: "scale_winner",
          title: "فرصة توسع: عائد إعلاني ممتاز",
          message: `حققت الحملة عائداً ${effectiveRoas.toFixed(2)}× (${purchases} شراء) متجاوزاً عتبة ${config.scaleRoasThreshold}×. يُوصى برفع الميزانية تدريجياً (+20%).`,
          metricLabel: `ROAS: ${effectiveRoas.toFixed(2)}× · ${purchases} مبيعات`,
          recommendedAction: "scale_budget",
          ...(nextBudget ? { suggestedDailyBudget: nextBudget } : {}),
        });
      }
    }

    // Rule 4: Ad fatigue (Frequency too high)
    if (!isPaused && frequency !== null && frequency >= config.maxFrequency) {
      alerts.push({
        id: `${campaignId}:high_frequency`,
        campaignId,
        campaignName: name,
        severity: "warning",
        rule: "high_frequency",
        title: "تشبّع إعلاني (ارتفاع التكرار)",
        message: `وصل متوسط تكرار الإعلان إلى ${frequency.toFixed(2)}× لكل مستخدم (الحد ${config.maxFrequency}×). جرّب صورة أو نصاً جديداً عبر استوديو A/B.`,
        metricLabel: `التكرار: ${frequency.toFixed(2)}×`,
        recommendedAction: "refresh_creative",
      });
    }
  }

  return alerts.sort((a, b) => SEVERITY_RANK[a.severity] - SEVERITY_RANK[b.severity]);
}

// ============================================================================
// 3. CONSENT-VERIFIED CUSTOM & LOOKALIKE AUDIENCES SEGMENTATION
// ============================================================================

export type AudienceSegmentKey = "repeat_buyers" | "top_20_spenders" | "abandoned_30d";

export type AudienceOrderInput = {
  id: string;
  user_id?: string | null | undefined;
  customer_name?: string | null | undefined;
  phone?: string | null | undefined;
  email?: string | null | undefined;
  city?: string | null | undefined;
  total: number;
  payment_status?: string | null | undefined;
  advertising_consent?: boolean | null | undefined;
  created_at?: string | null | undefined;
};

export type AudienceAbandonedCartInput = {
  id: string;
  customer_name?: string | null | undefined;
  phone?: string | null | undefined;
  city?: string | null | undefined;
  total?: number | null | undefined;
  status?: string | null | undefined;
  last_updated?: string | null | undefined;
};

export type NormalizedAudienceContact = {
  key: string;
  phone: string;
  email: string;
  firstName: string;
  lastName: string;
  city: string;
  country: string;
  externalId: string;
  ordersCount: number;
  totalSpend: number;
};

export type SavedMetaAudienceRecord = {
  id: string;
  metaAudienceId: string;
  name: string;
  segment: AudienceSegmentKey | "lookalike";
  subtype: "CUSTOM" | "LOOKALIKE";
  sourceAudienceId?: string | null | undefined;
  country?: string | undefined;
  ratio?: number | undefined;
  uploadedCount: number;
  lastSyncedAt: string;
};

export function normalizeAudiencePhone(raw: string | null | undefined): string {
  const d = (raw ?? "").replace(/\D/g, "").replace(/^00/, "");
  if (d.length < 7) return "";
  if (d.startsWith("967")) return d;
  return `967${d.replace(/^0/, "")}`;
}

function splitNameParts(fullName: string | null | undefined): { fn: string; ln: string } {
  const parts = (fullName ?? "").trim().toLowerCase().split(/\s+/).filter(Boolean);
  return {
    fn: parts[0] ?? "",
    ln: parts.length > 1 ? parts.slice(1).join(" ") : "",
  };
}

export function segmentEligibleCustomers(
  orders: AudienceOrderInput[],
  abandonedCarts: AudienceAbandonedCartInput[],
  nowMs = Date.now(),
): {
  totalConsentedCustomers: number;
  segments: Record<AudienceSegmentKey, NormalizedAudienceContact[]>;
  abandoned30dTotalUnfiltered: number;
} {
  // Strictly enforce advertising_consent === true on all customer records
  const consentedOrders = orders.filter((o) => o.advertising_consent === true);
  const byCustomer = new Map<string, NormalizedAudienceContact>();
  const consentedPhones = new Set<string>();

  for (const o of consentedOrders) {
    const phone = normalizeAudiencePhone(o.phone);
    const email = (o.email ?? "").trim().toLowerCase();
    const key = phone || email || o.user_id || "";
    if (!key) continue;
    if (phone) consentedPhones.add(phone);

    const isPaid = o.payment_status === "paid";
    const { fn, ln } = splitNameParts(o.customer_name);
    const city = (o.city ?? "").trim().toLowerCase().replace(/\s+/g, "");
    const existing = byCustomer.get(key);
    if (!existing) {
      byCustomer.set(key, {
        key,
        phone,
        email,
        firstName: fn,
        lastName: ln,
        city,
        country: "ye",
        externalId: o.user_id || o.id,
        ordersCount: isPaid ? 1 : 0,
        totalSpend: isPaid ? Number(o.total || 0) : 0,
      });
    } else {
      if (isPaid) {
        existing.ordersCount += 1;
        existing.totalSpend += Number(o.total || 0);
      }
      if (!existing.email && email) existing.email = email;
      if (!existing.firstName && fn) existing.firstName = fn;
      if (!existing.lastName && ln) existing.lastName = ln;
      if (!existing.city && city) existing.city = city;
    }
  }

  const allCustomers = Array.from(byCustomer.values());

  // 1. Repeat buyers: >= 2 paid orders
  const repeatBuyers = allCustomers
    .filter((c) => c.ordersCount >= 2)
    .sort((a, b) => b.ordersCount - a.ordersCount || b.totalSpend - a.totalSpend);

  // 2. Top 20% spenders among consented paying customers
  const payingCustomers = allCustomers
    .filter((c) => c.totalSpend > 0)
    .sort((a, b) => b.totalSpend - a.totalSpend);
  const topCount = payingCustomers.length > 0 ? Math.max(1, Math.ceil(payingCustomers.length * 0.2)) : 0;
  const top20Spenders = payingCustomers.slice(0, topCount);

  // 3. Abandoned carts within last 30 days whose phone belongs to a consent-verified customer
  const thirtyDaysAgo = nowMs - 30 * 86_400_000;
  const recentAbandoned = abandonedCarts.filter((cart) => {
    if (cart.status === "recovered") return false;
    const ts = cart.last_updated ? new Date(cart.last_updated).getTime() : 0;
    return Number.isFinite(ts) && ts >= thirtyDaysAgo;
  });

  const abandonedMap = new Map<string, NormalizedAudienceContact>();
  for (const cart of recentAbandoned) {
    const phone = normalizeAudiencePhone(cart.phone);
    if (!phone || !consentedPhones.has(phone)) continue;
    if (abandonedMap.has(phone)) continue;
    const matched = byCustomer.get(phone);
    const { fn, ln } = splitNameParts(cart.customer_name);
    abandonedMap.set(phone, {
      key: phone,
      phone,
      email: matched?.email ?? "",
      firstName: matched?.firstName || fn,
      lastName: matched?.lastName || ln,
      city: matched?.city || (cart.city ?? "").trim().toLowerCase().replace(/\s+/g, ""),
      country: "ye",
      externalId: matched?.externalId || cart.id,
      ordersCount: matched?.ordersCount ?? 0,
      totalSpend: matched?.totalSpend ?? 0,
    });
  }

  return {
    totalConsentedCustomers: allCustomers.length,
    segments: {
      repeat_buyers: repeatBuyers,
      top_20_spenders: top20Spenders,
      abandoned_30d: Array.from(abandonedMap.values()),
    },
    abandoned30dTotalUnfiltered: recentAbandoned.length,
  };
}

// ============================================================================
// 4. CREATIVE A/B TESTING STUDIO & AD TEMPLATES
// ============================================================================

export type MetaAdTemplate = {
  id: string;
  name: string;
  category: "offer" | "bestseller" | "skincare" | "trust" | "custom";
  headline: string;
  message: string;
  isDefault?: boolean | undefined;
  createdAt: string;
};

export const DEFAULT_AD_TEMPLATES: MetaAdTemplate[] = [
  {
    id: "tpl-offer-flash",
    name: "عرض خصم فوري",
    category: "offer",
    headline: "خصم حصري لفترة محدودة ✨",
    message: "تألق بأصالة مع منتجاتنا المختارة بعناية — توصيل سريع والدفع عند الاستلام. اطلب الآن قبل نفاد الكمية!",
    isDefault: true,
    createdAt: "2026-01-01T00:00:00.000Z",
  },
  {
    id: "tpl-bestseller-proof",
    name: "الأكثر مبيعاً (إثبات اجتماعي)",
    category: "bestseller",
    headline: "الأكثر طلباً لدى عملائنا 💖",
    message: "المنتج الذي أحبه مئات العملاء بفضل نتائجه الواضحة وجودته الأصلية 100%. احجز نسختك اليوم من مفتاح الجمال.",
    isDefault: true,
    createdAt: "2026-01-01T00:00:00.000Z",
  },
  {
    id: "tpl-skincare-benefit",
    name: "حل ونتيجة للعناية بالبشرة",
    category: "skincare",
    headline: "روتين عناية يمنحك إشراقة طبيعية",
    message: "ودّعي الجفاف وبهتان البشرة مع تركيبة لطيفة وفعّالة تمنحك ترطيباً ونعومة تدوم طوال اليوم. متوفر الآن!",
    isDefault: true,
    createdAt: "2026-01-01T00:00:00.000Z",
  },
  {
    id: "tpl-cod-trust",
    name: "ثقة وضمان + الدفع عند الاستلام",
    category: "trust",
    headline: "أصلي 100% والدفع عند الاستلام",
    message: "تسوق براحة بال من مفتاح الجمال — منتجات أصلية مضمونة، تغليف فاخر، وتوصيل لباب منزلك في جميع المحافظات.",
    isDefault: true,
    createdAt: "2026-01-01T00:00:00.000Z",
  },
];

export type AbVariantConfig = {
  adId: string;
  creativeId: string;
  label: string;
  headline: string;
  message: string;
  imageUrl: string;
  status?: string | undefined;
};

export type MetaAbTestRecord = {
  id: string;
  name: string;
  productId?: string | null | undefined;
  productName?: string | null | undefined;
  campaignId: string;
  adsetId: string;
  dailyBudget: number;
  currency: string;
  countries: string[];
  variantA: AbVariantConfig;
  variantB: AbVariantConfig;
  createdAt: string;
};

export type AbVariantMetrics = {
  adId: string;
  impressions: number;
  clicks: number;
  ctr: number | null;
  cpc: number | null;
  spend: number;
  purchases: number;
  purchaseValue: number;
  costPerPurchase: number | null;
  roas: number | null;
};

export type AbTestEvaluation = {
  status: "collecting_data" | "variant_a_wins" | "variant_b_wins" | "tie";
  winner: "A" | "B" | null;
  winnerAdId: string | null;
  loserAdId: string | null;
  ctrLiftPct: number | null;
  cpaSavingsPct: number | null;
  reason: string;
};

export function evaluateAbTestWinner(
  a: AbVariantMetrics,
  b: AbVariantMetrics,
  minImpressions = 200,
): AbTestEvaluation {
  if (a.impressions < minImpressions || b.impressions < minImpressions) {
    return {
      status: "collecting_data",
      winner: null,
      winnerAdId: null,
      loserAdId: null,
      ctrLiftPct: null,
      cpaSavingsPct: null,
      reason: `قيد جمع البيانات — يُفضّل وصول كل نسخة إلى ${minImpressions} ظهور على الأقل قبل الحسم.`,
    };
  }

  const aCtr = a.ctr ?? (a.impressions > 0 ? (a.clicks / a.impressions) * 100 : 0);
  const bCtr = b.ctr ?? (b.impressions > 0 ? (b.clicks / b.impressions) * 100 : 0);
  const baseCtr = Math.min(aCtr, bCtr);
  const ctrLiftPct =
    baseCtr > 0 ? Number((((Math.max(aCtr, bCtr) - baseCtr) / baseCtr) * 100).toFixed(1)) : null;

  // Primary criterion: Confirmed Purchases & lower CPA
  if (a.purchases > 0 && b.purchases === 0) {
    return {
      status: "variant_a_wins",
      winner: "A",
      winnerAdId: a.adId,
      loserAdId: b.adId,
      ctrLiftPct,
      cpaSavingsPct: null,
      reason: `النسخة A تتفوق بتحقيق ${a.purchases} شراء مقابل 0 للنسخة B.`,
    };
  }
  if (b.purchases > 0 && a.purchases === 0) {
    return {
      status: "variant_b_wins",
      winner: "B",
      winnerAdId: b.adId,
      loserAdId: a.adId,
      ctrLiftPct,
      cpaSavingsPct: null,
      reason: `النسخة B تتفوق بتحقيق ${b.purchases} شراء مقابل 0 للنسخة A.`,
    };
  }
  if (a.purchases > 0 && b.purchases > 0) {
    const aCpa = a.costPerPurchase ?? (a.spend > 0 ? a.spend / a.purchases : 0);
    const bCpa = b.costPerPurchase ?? (b.spend > 0 ? b.spend / b.purchases : 0);
    const maxCpa = Math.max(aCpa, bCpa);
    const savingsPct = maxCpa > 0 ? Number((((maxCpa - Math.min(aCpa, bCpa)) / maxCpa) * 100).toFixed(1)) : 0;

    if (savingsPct >= 8) {
      const aWins = aCpa < bCpa;
      return {
        status: aWins ? "variant_a_wins" : "variant_b_wins",
        winner: aWins ? "A" : "B",
        winnerAdId: aWins ? a.adId : b.adId,
        loserAdId: aWins ? b.adId : a.adId,
        ctrLiftPct,
        cpaSavingsPct: savingsPct,
        reason: aWins
          ? `النسخة A رابحة بتكلفة شراء أقل بنسبة ${savingsPct}% (${aCpa.toFixed(2)} مقابل ${bCpa.toFixed(2)}).`
          : `النسخة B رابحة بتكلفة شراء أقل بنسبة ${savingsPct}% (${bCpa.toFixed(2)} مقابل ${aCpa.toFixed(2)}).`,
      };
    }
  }

  // Secondary criterion when purchases are tied/zero: CTR lift >= 10%
  if (Math.abs(aCtr - bCtr) >= 0.15 && (ctrLiftPct === null || ctrLiftPct >= 10)) {
    const aWins = aCtr > bCtr;
    return {
      status: aWins ? "variant_a_wins" : "variant_b_wins",
      winner: aWins ? "A" : "B",
      winnerAdId: aWins ? a.adId : b.adId,
      loserAdId: aWins ? b.adId : a.adId,
      ctrLiftPct,
      cpaSavingsPct: null,
      reason: aWins
        ? `النسخة A تتصدر بنسبة نقر CTR أعلى (${aCtr.toFixed(2)}% مقابل ${bCtr.toFixed(2)}%).`
        : `النسخة B تتصدر بنسبة نقر CTR أعلى (${bCtr.toFixed(2)}% مقابل ${aCtr.toFixed(2)}%).`,
    };
  }

  return {
    status: "tie",
    winner: null,
    winnerAdId: null,
    loserAdId: null,
    ctrLiftPct,
    cpaSavingsPct: null,
    reason: "الأداء متقارب بين النسختين حالياً — استمر في التشغيل لمزيد من الدقة الإحصائية.",
  };
}

// ============================================================================
// 5. ORDER ATTRIBUTION (_fbp, _fbc, userAgent) SANITIZATION & BOUNDED MAP
// ============================================================================

export type OrderMetaAttribution = {
  fbp?: string | undefined;
  fbc?: string | undefined;
  userAgent?: string | undefined;
  capturedAt: string;
};

export type OrderAttributionMap = Record<string, OrderMetaAttribution>;

const FBP_REGEX = /^fb\.\d+\.\d{8,16}\.\d{5,30}$/;
const FBC_REGEX = /^fb\.\d+\.\d{8,16}\.[A-Za-z0-9_-]{4,220}$/;
const FBCLID_REGEX = /^[A-Za-z0-9_-]{4,200}$/;

export function sanitizeFbp(raw: string | null | undefined): string | undefined {
  if (!raw) return undefined;
  const trimmed = raw.trim();
  return FBP_REGEX.test(trimmed) ? trimmed : undefined;
}

export function sanitizeFbc(raw: string | null | undefined): string | undefined {
  if (!raw) return undefined;
  const trimmed = raw.trim();
  return FBC_REGEX.test(trimmed) ? trimmed : undefined;
}

export function buildFbcFromFbclid(fbclid: string | null | undefined, nowMs = Date.now()): string | undefined {
  if (!fbclid) return undefined;
  const clean = fbclid.trim();
  if (!FBCLID_REGEX.test(clean)) return undefined;
  return `fb.1.${Math.floor(nowMs)}.${clean}`;
}

export function sanitizeUserAgent(raw: string | null | undefined): string | undefined {
  if (!raw) return undefined;
  // Strip ASCII control chars and cap length safely
  let clean = "";
  for (let i = 0; i < raw.length; i += 1) {
    const code = raw.charCodeAt(i);
    if (code >= 32 && code !== 127) clean += raw[i];
  }
  const trimmed = clean.trim().slice(0, 350);
  return trimmed.length >= 8 ? trimmed : undefined;
}

export function mergeOrderAttributionMap(
  existing: OrderAttributionMap,
  orderId: string,
  input: { fbp?: string | null | undefined; fbc?: string | null | undefined; userAgent?: string | null | undefined },
  nowMs = Date.now(),
  maxEntries = 500,
  ttlMs = 14 * 86_400_000,
): OrderAttributionMap {
  const fbp = sanitizeFbp(input.fbp);
  const fbc = sanitizeFbc(input.fbc);
  const userAgent = sanitizeUserAgent(input.userAgent);

  // Prune stale entries beyond TTL
  const cutoff = nowMs - ttlMs;
  const entries = Object.entries(existing).filter(([, v]) => {
    const ts = v?.capturedAt ? new Date(v.capturedAt).getTime() : 0;
    return Number.isFinite(ts) && ts >= cutoff;
  });

  if (fbp || fbc || userAgent) {
    const filtered = entries.filter(([id]) => id !== orderId);
    filtered.push([
      orderId,
      {
        ...(fbp ? { fbp } : {}),
        ...(fbc ? { fbc } : {}),
        ...(userAgent ? { userAgent } : {}),
        capturedAt: new Date(nowMs).toISOString(),
      },
    ]);
    // Keep only the newest maxEntries records
    const bounded = filtered
      .sort((a, b) => new Date(a[1].capturedAt).getTime() - new Date(b[1].capturedAt).getTime())
      .slice(-maxEntries);
    return Object.fromEntries(bounded);
  }

  return Object.fromEntries(entries.slice(-maxEntries));
}
