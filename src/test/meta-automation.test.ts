import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  DEFAULT_AD_TEMPLATES,
  DEFAULT_GUARDRAILS_CONFIG,
  buildFbcFromFbclid,
  evaluateAbTestWinner,
  evaluateCampaignGuardrails,
  mergeOrderAttributionMap,
  normalizeAudiencePhone,
  sanitizeFbc,
  sanitizeFbp,
  sanitizeUserAgent,
  segmentEligibleCustomers,
  shouldAutoSyncProductToMeta,
} from "../lib/meta/automation";
import type { ParsedMetaInsight } from "../lib/meta/insights";

function makeCampaignInsight(overrides: Partial<ParsedMetaInsight>): ParsedMetaInsight {
  return {
    empty: false,
    spend: 0,
    impressions: 1000,
    reach: 800,
    frequency: 1.25,
    linkClicks: 20,
    allClicks: 25,
    cpc: 0.25,
    cpm: 5,
    ctr: 2,
    viewContent: 15,
    addToCart: 0,
    initiateCheckout: 0,
    purchases: 0,
    purchaseValue: 0,
    roas: null,
    costPerPurchase: null,
    dateStart: null,
    campaignId: "camp_1",
    campaignName: "حملة اختبار",
    ...overrides,
  };
}

describe("1. Event-Driven Catalog Sync diff helper", () => {
  it("detects out-of-stock transition immediately", () => {
    const res = shouldAutoSyncProductToMeta(
      { price: 50, discount_price: null, stock: 3, status: true, name: "سيروم" },
      { price: 50, discount_price: null, stock: 0, status: true, name: "سيروم" },
    );
    assert.equal(res.sync, true);
    assert.equal(res.reason, "out_of_stock");
  });

  it("detects restock transition and ignores identical snapshots", () => {
    const restock = shouldAutoSyncProductToMeta(
      { price: 50, stock: 0, status: true },
      { price: 50, stock: 12, status: true },
    );
    assert.equal(restock.sync, true);
    assert.equal(restock.reason, "restocked");

    const same = shouldAutoSyncProductToMeta(
      { price: 50, discount_price: 40, stock: 10, status: true, name: "A", sku: "SKU1", images: ["a.jpg"] },
      { price: 50, discount_price: 40, stock: 10, status: true, name: "A", sku: "SKU1", images: ["a.jpg"] },
    );
    assert.equal(same.sync, false);
    assert.equal(same.reason, "unchanged");
  });
});

describe("2. Automated Campaign Guardrails engine", () => {
  it("flags spend without add-to-cart or purchases as critical pause", () => {
    const alerts = evaluateCampaignGuardrails(
      [makeCampaignInsight({ campaignId: "c1", spend: 7.5, purchases: 0, addToCart: 0 })],
      DEFAULT_GUARDRAILS_CONFIG,
      { currency: "USD" },
    );
    assert.equal(alerts.length, 1);
    assert.equal(alerts[0]?.severity, "critical");
    assert.equal(alerts[0]?.rule, "spend_no_results");
    assert.equal(alerts[0]?.recommendedAction, "pause");
  });

  it("recommends scaling budget +20% (clamped to max 10) for high-ROAS winners", () => {
    const alerts = evaluateCampaignGuardrails(
      [makeCampaignInsight({ campaignId: "c_win", spend: 10, purchases: 4, roas: 3.8, costPerPurchase: 2.5 })],
      DEFAULT_GUARDRAILS_CONFIG,
      { currency: "USD", dailyBudgetsById: { c_win: 5 } },
    );
    assert.equal(alerts.length, 1);
    assert.equal(alerts[0]?.rule, "scale_winner");
    assert.equal(alerts[0]?.recommendedAction, "scale_budget");
    assert.equal(alerts[0]?.suggestedDailyBudget, 6);

    const capped = evaluateCampaignGuardrails(
      [makeCampaignInsight({ campaignId: "c_cap", spend: 10, purchases: 5, roas: 4.5, costPerPurchase: 2 })],
      DEFAULT_GUARDRAILS_CONFIG,
      { currency: "USD", dailyBudgetsById: { c_cap: 9 } },
    );
    assert.equal(capped[0]?.suggestedDailyBudget, 10);
  });

  it("flags high CPA and ad frequency fatigue, while ignoring paused campaigns for pause alerts", () => {
    const alerts = evaluateCampaignGuardrails(
      [
        makeCampaignInsight({ campaignId: "c_cpa", spend: 20, purchases: 2, costPerPurchase: 10, frequency: 4.1 }),
        makeCampaignInsight({ campaignId: "c_paused", spend: 20, purchases: 0, addToCart: 0 }),
      ],
      DEFAULT_GUARDRAILS_CONFIG,
      { currency: "USD", statusById: { c_cpa: "ACTIVE", c_paused: "PAUSED" } },
    );
    assert.ok(alerts.some((a) => a.campaignId === "c_cpa" && a.rule === "high_cpa"));
    assert.ok(alerts.some((a) => a.campaignId === "c_cpa" && a.rule === "high_frequency"));
    assert.ok(!alerts.some((a) => a.campaignId === "c_paused"));
  });
});

describe("3. Consent-verified Audience segmentation", () => {
  it("excludes non-consented customers and accurately builds repeat, top 20%, and abandoned 30d segments", () => {
    const now = Date.parse("2026-12-08T12:00:00Z");
    const orders = [
      // Consented repeat high spender
      { id: "o1", phone: "770111222", customer_name: "سارة أحمد", city: "صنعاء", total: 200, payment_status: "paid", advertising_consent: true },
      { id: "o2", phone: "967770111222", customer_name: "سارة أحمد", city: "صنعاء", total: 150, payment_status: "paid", advertising_consent: true },
      // Consented single buyer
      { id: "o3", phone: "770333444", customer_name: "منى علي", city: "عدن", total: 50, payment_status: "paid", advertising_consent: true },
      { id: "o4", phone: "770555666", customer_name: "ريم خالد", city: "تعز", total: 40, payment_status: "paid", advertising_consent: true },
      { id: "o5", phone: "770777888", customer_name: "هند ناصر", city: "إب", total: 30, payment_status: "paid", advertising_consent: true },
      { id: "o6", phone: "770999000", customer_name: "أمل سعيد", city: "صنعاء", total: 20, payment_status: "paid", advertising_consent: true },
      // Non-consented whale — MUST be excluded
      { id: "o7", phone: "771000000", customer_name: "غير موافق", city: "صنعاء", total: 9999, payment_status: "paid", advertising_consent: false },
      { id: "o8", phone: "771000000", customer_name: "غير موافق", city: "صنعاء", total: 9999, payment_status: "paid", advertising_consent: false },
    ];
    const carts = [
      // Recent abandoned cart of consented customer
      { id: "c1", phone: "770333444", customer_name: "منى علي", status: "pending", last_updated: "2026-12-01T10:00:00Z" },
      // Recent abandoned cart of non-consented user -> MUST be excluded
      { id: "c2", phone: "771000000", customer_name: "غير موافق", status: "pending", last_updated: "2026-12-05T10:00:00Z" },
      // Old abandoned cart (>30d) -> excluded
      { id: "c3", phone: "770555666", customer_name: "ريم خالد", status: "pending", last_updated: "2026-09-01T10:00:00Z" },
      // Recovered cart -> excluded
      { id: "c4", phone: "770777888", customer_name: "هند ناصر", status: "recovered", last_updated: "2026-12-06T10:00:00Z" },
    ];

    const res = segmentEligibleCustomers(orders, carts, now);
    assert.equal(res.totalConsentedCustomers, 5);
    assert.equal(res.segments.repeat_buyers.length, 1);
    assert.equal(res.segments.repeat_buyers[0]?.phone, "967770111222");
    assert.equal(res.segments.top_20_spenders.length, 1);
    assert.equal(res.segments.top_20_spenders[0]?.phone, "967770111222");
    assert.equal(res.segments.abandoned_30d.length, 1);
    assert.equal(res.segments.abandoned_30d[0]?.phone, "967770333444");
    assert.equal(res.abandoned30dTotalUnfiltered, 2);
    assert.equal(normalizeAudiencePhone("0770-111-222"), "967770111222");
  });
});

describe("4. Creative A/B Testing Studio evaluator", () => {
  it("returns collecting_data below minimum impressions", () => {
    const ev = evaluateAbTestWinner(
      { adId: "ad_a", impressions: 120, clicks: 4, ctr: 3.3, cpc: 0.2, spend: 1, purchases: 0, purchaseValue: 0, costPerPurchase: null, roas: null },
      { adId: "ad_b", impressions: 250, clicks: 5, ctr: 2.0, cpc: 0.3, spend: 1.5, purchases: 0, purchaseValue: 0, costPerPurchase: null, roas: null },
    );
    assert.equal(ev.status, "collecting_data");
    assert.equal(ev.winner, null);
  });

  it("picks lower CPA winner when both variants generate purchases, and higher CTR otherwise", () => {
    const byCpa = evaluateAbTestWinner(
      { adId: "ad_a", impressions: 600, clicks: 18, ctr: 3.0, cpc: 0.2, spend: 8, purchases: 4, purchaseValue: 100, costPerPurchase: 2.0, roas: 12.5 },
      { adId: "ad_b", impressions: 600, clicks: 15, ctr: 2.5, cpc: 0.25, spend: 8, purchases: 2, purchaseValue: 50, costPerPurchase: 4.0, roas: 6.25 },
    );
    assert.equal(byCpa.status, "variant_a_wins");
    assert.equal(byCpa.winnerAdId, "ad_a");
    assert.equal(byCpa.loserAdId, "ad_b");
    assert.equal(byCpa.cpaSavingsPct, 50);

    const byCtr = evaluateAbTestWinner(
      { adId: "ad_a", impressions: 500, clicks: 8, ctr: 1.6, cpc: 0.3, spend: 2.4, purchases: 0, purchaseValue: 0, costPerPurchase: null, roas: null },
      { adId: "ad_b", impressions: 500, clicks: 16, ctr: 3.2, cpc: 0.15, spend: 2.4, purchases: 0, purchaseValue: 0, costPerPurchase: null, roas: null },
    );
    assert.equal(byCtr.status, "variant_b_wins");
    assert.equal(byCtr.loserAdId, "ad_a");
    assert.ok(DEFAULT_AD_TEMPLATES.length >= 4);
  });
});

describe("5. Order Attribution sanitization & bounded map", () => {
  it("validates _fbp/_fbc formats, builds fbc from fbclid, strips control chars from UA, and prunes expired entries", () => {
    assert.equal(sanitizeFbp("fb.1.1700000000123.987654321"), "fb.1.1700000000123.987654321");
    assert.equal(sanitizeFbp("invalid_cookie"), undefined);
    assert.equal(sanitizeFbc("fb.1.1700000000123.IwAR0_abcDEF-123"), "fb.1.1700000000123.IwAR0_abcDEF-123");
    assert.equal(sanitizeFbc("fb.1.bad.<script>"), undefined);
    assert.equal(buildFbcFromFbclid("IwAR12345_abc", 1700000000000), "fb.1.1700000000000.IwAR12345_abc");
    assert.equal(sanitizeUserAgent("Mozilla/5.0\r\n(iPhone)"), "Mozilla/5.0(iPhone)");

    const now = Date.parse("2026-12-08T12:00:00Z");
    const existing = {
      expired_order: { fbp: "fb.1.1700000000123.11111", capturedAt: "2026-10-01T00:00:00Z" },
      recent_order: { fbp: "fb.1.1700000000123.22222", capturedAt: "2026-12-07T00:00:00Z" },
    };
    const merged = mergeOrderAttributionMap(
      existing,
      "new_order",
      {
        fbp: "fb.1.1700000000123.33333",
        fbc: "fb.1.1700000000123.IwAR_valid",
        userAgent: "Mozilla/5.0 (Linux; Android 14)",
      },
      now,
      2,
    );
    assert.equal(merged["expired_order"], undefined);
    assert.ok(merged["recent_order"]);
    assert.equal(merged["new_order"]?.fbp, "fb.1.1700000000123.33333");
    assert.equal(merged["new_order"]?.fbc, "fb.1.1700000000123.IwAR_valid");
  });
});
