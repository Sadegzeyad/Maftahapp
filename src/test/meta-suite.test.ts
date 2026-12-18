import test from "node:test";
import assert from "node:assert/strict";
import {
  resolveMetaRetailerId,
  normalizeMetaAccountId,
  toMetaActId,
  toMetaMinorUnits,
  fromMetaMinorUnits,
  resolveGoogleProductCategory,
  mergeOAuthStateMap,
  consumeOAuthStateFromMap,
  mergeCatalogSyncMap,
  isProductSyncedInCatalog,
  evaluateCapiMatchReadiness,
  buildMetaCatalogRssXml,
} from "../lib/meta/helpers";
import { parseMetaInsight, aggregateParsedInsights } from "../lib/meta/insights";

test("resolveMetaRetailerId returns identical ID for Pixel and Catalog", () => {
  assert.equal(resolveMetaRetailerId({ id: "12345678-aaaa-bbbb", sku: "SKU-99" }), "SKU-99");
  assert.equal(resolveMetaRetailerId({ id: "12345678-aaaa-bbbb", sku: "  " }), "EHAB-12345678");
  assert.equal(resolveMetaRetailerId({ id: "abcdef12-3456-7890", sku: null }), "EHAB-abcdef12");
});

test("normalizeMetaAccountId and toMetaActId unify act_ and numeric IDs", () => {
  assert.equal(normalizeMetaAccountId("act_1522775396346455"), "1522775396346455");
  assert.equal(normalizeMetaAccountId("1522775396346455"), "1522775396346455");
  assert.equal(normalizeMetaAccountId("invalid"), null);
  assert.equal(toMetaActId("1522775396346455"), "act_1522775396346455");
});

test("toMetaMinorUnits and fromMetaMinorUnits handle 2-decimal and zero-decimal currencies", () => {
  assert.equal(toMetaMinorUnits(5, "USD"), 500);
  assert.equal(toMetaMinorUnits(10, "SAR"), 1000);
  assert.equal(toMetaMinorUnits(500, "JPY"), 500);
  assert.equal(fromMetaMinorUnits("500", "USD"), 5);
  assert.equal(fromMetaMinorUnits("500", "JPY"), 500);
  assert.equal(fromMetaMinorUnits(null, "USD"), null);
});

test("resolveGoogleProductCategory maps Arabic store categories accurately", () => {
  assert.match(resolveGoogleProductCategory("عطور نسائية"), /Perfume & Cologne/);
  assert.match(resolveGoogleProductCategory("العناية بالشعر"), /Hair Care/);
  assert.match(resolveGoogleProductCategory("سيرومات البشرة"), /Skin Care/);
  assert.match(resolveGoogleProductCategory("عدسات العيون"), /Contact Lenses/);
  assert.equal(resolveGoogleProductCategory(""), "Health & Beauty > Personal Care > Cosmetics");
});

test("OAuth multi-session state supports concurrent admins and single-use expiry", () => {
  const now = 1_700_000_000_000;
  let store = mergeOAuthStateMap(null, "state-admin-1", now);
  store = mergeOAuthStateMap(store, "state-admin-2", now + 1000);

  // Admin 2 finishes first — must not invalidate Admin 1
  const res2 = consumeOAuthStateFromMap(store, "state-admin-2", now + 2000);
  assert.equal(res2.valid, true);

  // Replay of Admin 2 must fail
  const replay2 = consumeOAuthStateFromMap(res2.nextRaw, "state-admin-2", now + 2500);
  assert.equal(replay2.valid, false);

  // Admin 1 still succeeds
  const res1 = consumeOAuthStateFromMap(res2.nextRaw, "state-admin-1", now + 3000);
  assert.equal(res1.valid, true);

  // Expired state fails (> 15m)
  const expiredStore = mergeOAuthStateMap(null, "old-state", now);
  const expired = consumeOAuthStateFromMap(expiredStore, "old-state", now + 16 * 60 * 1000);
  assert.equal(expired.valid, false);
});

test("catalog sync status defaults to false and persists per-product errors", () => {
  assert.equal(isProductSyncedInCatalog({}, "prod-1"), false);
  const map = mergeCatalogSyncMap(
    {},
    [
      { productId: "prod-1", retailerId: "SKU-1", ok: true },
      { productId: "prod-2", retailerId: "EHAB-prod-2", ok: false, error: "Invalid image" },
    ],
    "2026-12-08T10:00:00.000Z",
  );
  assert.equal(isProductSyncedInCatalog(map, "prod-1"), true);
  assert.equal(isProductSyncedInCatalog(map, "prod-2"), false);
  assert.equal(map["prod-2"]?.error, "Invalid image");
});

test("parseMetaInsight & aggregateParsedInsights parse funnel metrics and omni_purchase", () => {
  const r1 = parseMetaInsight({
    spend: "4.00",
    impressions: "1000",
    reach: "800",
    frequency: "1.25",
    inline_link_clicks: "40",
    clicks: "50",
    date_start: "2026-12-07",
    actions: [
      { action_type: "omni_purchase", value: "2" },
      { action_type: "add_to_cart", value: "8" },
      { action_type: "initiate_checkout", value: "4" },
      { action_type: "view_content", value: "30" },
    ],
    action_values: [{ action_type: "omni_purchase", value: "20" }],
  });
  assert.equal(r1.purchases, 2);
  assert.equal(r1.purchaseValue, 20);
  assert.equal(r1.roas, 5);
  assert.equal(r1.costPerPurchase, 2);
  assert.equal(r1.addToCart, 8);
  assert.equal(r1.initiateCheckout, 4);
  assert.equal(r1.viewContent, 30);

  const r2 = parseMetaInsight({
    spend: "6.00",
    impressions: "2000",
    reach: "1200",
    inline_link_clicks: "60",
    clicks: "75",
    actions: [{ action_type: "purchase", value: "3" }],
    action_values: [{ action_type: "purchase", value: "30" }],
  });
  const agg = aggregateParsedInsights([r1, r2]);
  assert.equal(agg.spend, 10);
  assert.equal(agg.purchases, 5);
  assert.equal(agg.purchaseValue, 50);
  assert.equal(agg.roas, 5);
  assert.equal(agg.costPerPurchase, 2);
});

test("buildMetaCatalogRssXml escapes XML safely and includes required Commerce tags", () => {
  const xml = buildMetaCatalogRssXml(
    [
      {
        id: "SKU-1",
        title: 'Serum "Glow" & Care',
        description: "Safe <script>test</script> description",
        availability: "in stock",
        condition: "new",
        price: "120.00 SAR",
        salePrice: "99.00 SAR",
        link: "https://ehabstore.com/product/glow?utm_source=facebook&utm_medium=catalog",
        imageLink: "https://ehabstore.com/img/1.jpg",
        additionalImageLinks: ["https://ehabstore.com/img/2.jpg"],
        brand: "Ehab",
        googleProductCategory: "Health & Beauty > Personal Care > Cosmetics > Skin Care",
        productType: "العناية بالبشرة",
        inventory: 12,
      },
    ],
    {
      title: "مفتاح الجمال",
      link: "https://ehabstore.com",
      description: "Catalog",
    },
  );
  assert.ok(xml.includes("<g:id>SKU-1</g:id>"));
  assert.ok(xml.includes("Serum &quot;Glow&quot; &amp; Care"));
  assert.ok(!xml.includes("<script>"));
  assert.ok(xml.includes("<g:sale_price>99.00 SAR</g:sale_price>"));
  assert.ok(xml.includes("<g:inventory>12</g:inventory>"));
});

test("evaluateCapiMatchReadiness computes accurate coverage levels", () => {
  const high = evaluateCapiMatchReadiness({
    hasPhone: true,
    hasEmail: true,
    hasName: true,
    hasCity: true,
    hasExternalId: true,
    hasFbp: true,
    hasFbc: false,
    hasClientIp: false,
    hasUserAgent: false,
  });
  assert.equal(high.level, "high");
  assert.equal(high.covered, 6);
  assert.equal(high.missing.length, 3);
});
