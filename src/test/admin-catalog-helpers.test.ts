import test from "node:test";
import assert from "node:assert/strict";
import {
  computeCategoryProductCounts,
  computeProductMargin,
  ensureUniqueSlug,
  filterAndSortAdminProducts,
  filterCategoryTree,
  promoteImageToCover,
  reorderCategorySiblings,
  validateProductDraft,
  validateSmartCategoryRule,
} from "../lib/admin/catalog-management-helpers";
import type { Category } from "../lib/store";

test("ensureUniqueSlug preserves valid preferred slug on edit and deduplicates collisions", () => {
  const existing = ["serum-vitamin-c", "serum-vitamin-c-2", "كريم-الوجه"];

  // Preserving existing slug when not in otherSlugs
  assert.equal(
    ensureUniqueSlug("اسم جديد مختلف", existing, "my-stable-slug"),
    "my-stable-slug",
  );

  // Deduplicating on collision
  assert.equal(ensureUniqueSlug("Serum Vitamin C", existing), "serum-vitamin-c-3");
  assert.equal(ensureUniqueSlug("كريم الوجه", existing), "كريم-الوجه-2");

  // Unique new slug
  assert.equal(ensureUniqueSlug("ماسكارا مقاومة للماء", existing), "ماسكارا-مقاومة-للماء");
});

test("validateProductDraft catches invalid name, price, discount >= price, cost, and non-integer stock", () => {
  const emptyName = validateProductDraft({
    name: "   ",
    price: "100",
    discount_price: "",
    cost_price: "",
    stock: "5",
  });
  assert.equal(emptyName.ok, false);
  if (!emptyName.ok) assert.equal(emptyName.tab, "basic");

  const badDiscount = validateProductDraft({
    name: "سيروم",
    price: "5000",
    discount_price: "5500",
    cost_price: "",
    stock: "10",
  });
  assert.equal(badDiscount.ok, false);
  if (!badDiscount.ok) assert.equal(badDiscount.tab, "pricing");

  const equalDiscount = validateProductDraft({
    name: "سيروم",
    price: "5000",
    discount_price: "5000",
    cost_price: "",
    stock: "10",
  });
  assert.equal(equalDiscount.ok, false);

  const negativeStock = validateProductDraft({
    name: "سيروم",
    price: "5000",
    discount_price: "",
    cost_price: "",
    stock: "-2",
  });
  assert.equal(negativeStock.ok, false);

  const fractionalStock = validateProductDraft({
    name: "سيروم",
    price: "5000",
    discount_price: "",
    cost_price: "",
    stock: "3.5",
  });
  assert.equal(fractionalStock.ok, false);

  const valid = validateProductDraft({
    name: "  سيروم فيتامين سي  ",
    price: "8500",
    discount_price: "6900",
    cost_price: "4200",
    stock: "12",
  });
  assert.equal(valid.ok, true);
  if (valid.ok) {
    assert.deepEqual(valid.values, {
      name: "سيروم فيتامين سي",
      price: 8500,
      discount_price: 6900,
      cost_price: 4200,
      stock: 12,
    });
  }
});

test("computeProductMargin calculates profit and flags losses accurately", () => {
  const profitable = computeProductMargin(10000, 8000, 5000);
  assert.ok(profitable);
  assert.equal(profitable.netProfit, 3000);
  assert.equal(profitable.marginPercent, 38);
  assert.equal(profitable.isLoss, false);

  const loss = computeProductMargin(10000, 4000, 5000);
  assert.ok(loss);
  assert.equal(loss.netProfit, -1000);
  assert.equal(loss.marginPercent, -25);
  assert.equal(loss.isLoss, true);

  assert.equal(computeProductMargin(10000, null, 0), null);
});

test("promoteImageToCover moves selected image to index 0 without mutation", () => {
  const imgs = ["a.jpg", "b.jpg", "c.jpg"];
  const next = promoteImageToCover(imgs, 2);
  assert.deepEqual(next, ["c.jpg", "a.jpg", "b.jpg"]);
  assert.deepEqual(imgs, ["a.jpg", "b.jpg", "c.jpg"]);
  assert.deepEqual(promoteImageToCover(imgs, 0), imgs);
});

test("filterAndSortAdminProducts handles Arabic normalization and hierarchical parent categories", () => {
  const categories = [
    { id: "cat-skin", name: "العناية بالبشرة", parent_id: null },
    { id: "cat-creams", name: "كريمات الترطيب", parent_id: "cat-skin" },
    { id: "cat-makeup", name: "مكياج", parent_id: null },
  ];
  const products = [
    {
      id: "p1",
      name: "أحمر شفاه مخملي",
      slug: "lipstick",
      sku: "LP-01",
      price: 3000,
      discount_price: 2500,
      images: ["img1.jpg"],
      category_id: "cat-makeup",
      stock: 2,
      status: true,
      is_featured: false,
      is_bestseller: false,
      created_at: "2026-01-02",
    },
    {
      id: "p2",
      name: "كريم ترطيب البشرة الليلي",
      slug: "night-cream",
      sku: "CR-99",
      price: 9000,
      discount_price: null,
      images: [],
      category_id: "cat-creams",
      stock: 0,
      status: false,
      is_featured: false,
      is_bestseller: false,
      created_at: "2026-01-03",
    },
  ];

  // Arabic normalization: searching without hamza / with ha instead of ta marbuta
  const searchRes = filterAndSortAdminProducts(products, {
    query: "احمر شفاه",
    categoryId: "",
    categories,
    stockFilter: "all",
    withoutImages: false,
    lacksImages: false,
    sortBy: "newest",
  });
  assert.deepEqual(
    searchRes.map((p) => p.id),
    ["p1"],
  );

  // Selecting parent category "cat-skin" includes child "cat-creams"
  const catRes = filterAndSortAdminProducts(products, {
    query: "",
    categoryId: "cat-skin",
    categories,
    stockFilter: "all",
    withoutImages: false,
    lacksImages: false,
    sortBy: "newest",
  });
  assert.deepEqual(
    catRes.map((p) => p.id),
    ["p2"],
  );

  // Low stock filter
  const lowRes = filterAndSortAdminProducts(products, {
    query: "",
    categoryId: "",
    categories,
    stockFilter: "low",
    withoutImages: false,
    lacksImages: false,
    sortBy: "newest",
  });
  assert.deepEqual(
    lowRes.map((p) => p.id),
    ["p1"],
  );
});

test("filterCategoryTree finds matching subcategories and auto-expands ancestor nodes", () => {
  const makeCat = (overrides: Partial<Category> & { id: string; name: string }): Category => ({
    slug: overrides.id,
    image: "cat.jpg",
    sort_order: 1,
    parent_id: null,
    description: null,
    icon: null,
    color: null,
    cover_image: null,
    is_active: true,
    kind: "standard",
    smart_rule: null,
    seo_title: null,
    seo_description: null,
    seo_keywords: null,
    ...overrides,
  });

  const cats = [
    makeCat({ id: "root-skin", name: "العناية بالبشرة" }),
    makeCat({ id: "sub-serums", name: "سيرومات الوجه", parent_id: "root-skin", image: null }),
    makeCat({ id: "root-hair", name: "العناية بالشعر" }),
    makeCat({ id: "brand-1", name: "لوريال", kind: "brand" }),
  ];

  // Search for subcategory name (with Arabic normalization)
  const search = filterCategoryTree(cats, {
    tab: "categories",
    query: "سيرومات",
    visibility: "all",
  });
  assert.equal(search.directMatchIds.has("sub-serums"), true);
  assert.equal(search.visibleIds.has("root-skin"), true);
  assert.equal(search.visibleIds.has("sub-serums"), true);
  assert.equal(search.visibleIds.has("root-hair"), false);
  assert.equal(search.autoExpandedIds.has("root-skin"), true);

  // Missing image filter also surfaces subcategory + expands parent
  const missingImg = filterCategoryTree(cats, {
    tab: "categories",
    query: "",
    visibility: "missing-image",
  });
  assert.equal(missingImg.directMatchIds.has("sub-serums"), true);
  assert.equal(missingImg.autoExpandedIds.has("root-skin"), true);
});

test("reorderCategorySiblings produces clean contiguous sort orders", () => {
  const siblings = [
    { id: "a", sort_order: 10 },
    { id: "b", sort_order: 10 },
    { id: "c", sort_order: 25 },
  ];
  const updates = reorderCategorySiblings(siblings, "c", 0);
  assert.deepEqual(updates, [
    { id: "c", sort_order: 1 },
    { id: "a", sort_order: 2 },
    { id: "b", sort_order: 3 },
  ]);

  assert.deepEqual(reorderCategorySiblings(siblings, "a", 0), []);
});

test("computeCategoryProductCounts aggregates direct and descendant products without double counting", () => {
  const categories = [
    { id: "parent", parent_id: null },
    { id: "child", parent_id: "parent" },
  ];
  const products = [
    { id: "p1", category_id: "parent", brand_id: null },
    { id: "p2", category_id: "child", brand_id: null },
  ];
  // p2 is also extra-linked to parent — should NOT double-count in totalWithChildren
  const links = [{ product_id: "p2", category_id: "parent" }];

  const counts = computeCategoryProductCounts(categories, products, links);
  assert.equal(counts.direct.get("parent"), 2);
  assert.equal(counts.direct.get("child"), 1);
  assert.equal(counts.totalWithChildren.get("parent"), 2);
  assert.equal(counts.totalWithChildren.get("child"), 1);
});

test("validateSmartCategoryRule rejects negative bounds and min > max", () => {
  assert.equal(validateSmartCategoryRule("price", "5000", "2000").ok, false);
  assert.equal(validateSmartCategoryRule("price", "-10", "100").ok, false);
  const ok = validateSmartCategoryRule("price", "1000", "5000");
  assert.equal(ok.ok, true);
  if (ok.ok) {
    assert.equal(ok.min, 1000);
    assert.equal(ok.max, 5000);
  }
});
