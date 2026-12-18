import test from "node:test";
import assert from "node:assert/strict";
import {
  buildMobileCategoryTiles,
  computeDiscountPercent,
  getMobileNavActiveKey,
  resolveAnnouncementText,
} from "../lib/mobile-home-helpers";
import type { Category } from "../lib/store";

function makeCategory(overrides: Partial<Category>): Category {
  return {
    id: overrides.id ?? "c1",
    name: overrides.name ?? "العناية",
    slug: overrides.slug ?? "care",
    image: overrides.image ?? null,
    sort_order: overrides.sort_order ?? 1,
    parent_id: overrides.parent_id ?? null,
    description: null,
    icon: null,
    color: null,
    cover_image: overrides.cover_image ?? null,
    is_active: overrides.is_active ?? true,
    kind: overrides.kind ?? "standard",
    smart_rule: null,
    seo_title: null,
    seo_description: null,
    seo_keywords: null,
  };
}

test("buildMobileCategoryTiles interleaves leading categories with quick offers/new/bestseller tiles", () => {
  const roots = [
    makeCategory({ id: "1", name: "المكياج", slug: "makeup", sort_order: 1, image: "m.jpg" }),
    makeCategory({ id: "2", name: "العطور", slug: "perfume", sort_order: 2, image: "p.jpg" }),
    makeCategory({ id: "3", name: "العناية", slug: "care", sort_order: 3, image: "c.jpg" }),
    makeCategory({ id: "4", name: "الشعر", slug: "hair", sort_order: 4, image: "h.jpg" }),
  ];

  const tiles = buildMobileCategoryTiles(roots, roots);
  assert.equal(tiles.length, 7);
  // Column 1: top = المكياج, bottom = العروض
  assert.equal(tiles[0]?.slug, "makeup");
  assert.equal(tiles[1]?.kind, "offers");
  // Column 2: top = العطور, bottom = وصل حديثاً
  assert.equal(tiles[2]?.slug, "perfume");
  assert.equal(tiles[3]?.kind, "new");
  // Column 3: top = العناية, bottom = الأكثر مبيعاً
  assert.equal(tiles[4]?.slug, "care");
  assert.equal(tiles[5]?.kind, "bestseller");
  // Column 4+: remaining categories
  assert.equal(tiles[6]?.slug, "hair");
});

test("buildMobileCategoryTiles excludes brands and inactive categories and enriches with subcategories", () => {
  const root1 = makeCategory({ id: "1", name: "المكياج", slug: "makeup", sort_order: 1 });
  const brand = makeCategory({ id: "2", name: "ديور", slug: "dior", kind: "brand", sort_order: 2 });
  const inactive = makeCategory({ id: "3", name: "مخفي", slug: "hidden", is_active: false });
  const sub = makeCategory({
    id: "4",
    name: "أحمر شفاه",
    slug: "lipstick",
    parent_id: "1",
    image: "lip.jpg",
  });

  const tiles = buildMobileCategoryTiles([root1, brand, inactive], [root1, brand, inactive, sub]);
  const slugs = tiles.map((t) => t.slug);
  assert.ok(slugs.includes("makeup"));
  assert.ok(slugs.includes("lipstick"));
  assert.ok(!slugs.includes("dior"));
  assert.ok(!slugs.includes("hidden"));
});

test("getMobileNavActiveKey maps routes and query flags to the 5 bottom pill tabs", () => {
  assert.equal(getMobileNavActiveKey("/"), "home");
  assert.equal(getMobileNavActiveKey("/categories"), "categories");
  assert.equal(getMobileNavActiveKey("/products", "?new=1"), "new");
  assert.equal(getMobileNavActiveKey("/products", "?category=offers"), "new");
  assert.equal(getMobileNavActiveKey("/products", "?category=makeup"), "categories");
  assert.equal(getMobileNavActiveKey("/cart"), "cart");
  assert.equal(getMobileNavActiveKey("/checkout"), "cart");
  assert.equal(getMobileNavActiveKey("/account"), "account");
  assert.equal(getMobileNavActiveKey("/orders"), "account");
  assert.equal(getMobileNavActiveKey("/about"), null);
});

test("computeDiscountPercent calculates integer percentage and guards invalid values", () => {
  assert.equal(computeDiscountPercent(100, 69), 31);
  assert.equal(computeDiscountPercent(65, 45), 31);
  assert.equal(computeDiscountPercent(100, 100), null);
  assert.equal(computeDiscountPercent(100, 120), null);
  assert.equal(computeDiscountPercent(100, 0), null);
  assert.equal(computeDiscountPercent(0, 50), null);
  assert.equal(computeDiscountPercent(100, null), null);
});

test("resolveAnnouncementText prefers active ticker banner and falls back gracefully", () => {
  assert.equal(
    resolveAnnouncementText([{ title: "خصم 20% على طلبك الأول", badge: "كود NEW20" }], "مفتاح الجمال"),
    "خصم 20% على طلبك الأول — كود NEW20",
  );
  assert.equal(
    resolveAnnouncementText([{ title: "توصيل مجاني اليوم", badge: null }], "مفتاح الجمال"),
    "توصيل مجاني اليوم",
  );
  assert.equal(
    resolveAnnouncementText([], "مفتاح الجمال"),
    "مفتاح الجمال · منتجات أصلية 100% وتوصيل سريع لكل المحافظات",
  );
});
