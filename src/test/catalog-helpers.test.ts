import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  computeNextGridLimit,
  dedupeProductsById,
  filterInstantSearchProducts,
  formatCompactCurrencyLabel,
  pushRecentSearch,
  removeRecentSearch,
} from "../lib/catalog-helpers";

describe("dedupeProductsById", () => {
  it("preserves order and removes duplicate IDs across overlapping pages", () => {
    const input = [
      { id: "p1", name: "First" },
      { id: "p2", name: "Second" },
      { id: "p1", name: "Duplicate First" },
      { id: "p3", name: "Third" },
      { id: "p2", name: "Duplicate Second" },
    ];
    const result = dedupeProductsById(input);
    assert.deepEqual(
      result.map((x) => x.id),
      ["p1", "p2", "p3"],
    );
    assert.equal(result[0]?.name, "First");
  });
});

describe("computeNextGridLimit", () => {
  it("NEVER resets limit back to batchSize when scrolling appends more products", () => {
    const batch = 16;
    // Scroll step 1: 16 -> 32 items appended (same firstId)
    const step1 = computeNextGridLimit(
      { limit: 16, firstId: "p1", length: 16 },
      { firstId: "p1", length: 32 },
      batch,
    );
    assert.equal(step1, 16);

    // User expanded limit to 32, then parent appends 16 more (32 -> 48)
    const step2 = computeNextGridLimit(
      { limit: 32, firstId: "p1", length: 32 },
      { firstId: "p1", length: 48 },
      batch,
    );
    assert.equal(step2, 32, "limit must stay 32 instead of collapsing back to 16");

    // User expanded limit to 48, then parent appends 16 more (48 -> 64)
    const step3 = computeNextGridLimit(
      { limit: 48, firstId: "p1", length: 48 },
      { firstId: "p1", length: 64 },
      batch,
    );
    assert.equal(step3, 48, "limit must stay 48 instead of collapsing back to 16");
  });

  it("resets limit cleanly when filter or sort changes the first product", () => {
    const next = computeNextGridLimit(
      { limit: 48, firstId: "p1", length: 60 },
      { firstId: "p99", length: 60 },
      16,
    );
    assert.equal(next, 16);
  });

  it("resets limit cleanly when list shrinks due to narrowing filter", () => {
    const next = computeNextGridLimit(
      { limit: 48, firstId: "p1", length: 60 },
      { firstId: "p1", length: 12 },
      16,
    );
    assert.equal(next, 16);
  });
});

describe("recent search helpers", () => {
  it("deduplicates Arabic variants (ة/ه and همزات) and caps list length", () => {
    let list: string[] = [];
    list = pushRecentSearch(list, "سيروم بشرة", 3);
    list = pushRecentSearch(list, "عطر فرنسي", 3);
    list = pushRecentSearch(list, "سيروم بشره", 3); // normalized duplicate
    assert.deepEqual(list, ["سيروم بشره", "عطر فرنسي"]);

    list = pushRecentSearch(list, "واقي شمس", 3);
    list = pushRecentSearch(list, "غسول وجه", 3);
    assert.equal(list.length, 3);
    assert.equal(list[0], "غسول وجه");

    list = removeRecentSearch(list, "واقي شمس");
    assert.deepEqual(list, ["غسول وجه", "سيروم بشره"]);
  });

  it("ignores empty or 1-character queries", () => {
    assert.deepEqual(pushRecentSearch(["سيروم"], " "), ["سيروم"]);
    assert.deepEqual(pushRecentSearch(["سيروم"], "س"), ["سيروم"]);
  });
});

describe("formatCompactCurrencyLabel", () => {
  it("produces clean non-truncating currency labels", () => {
    assert.equal(formatCompactCurrencyLabel({ code: "YER", symbol: "ر.ي" }), "ر.ي · YER");
    assert.equal(formatCompactCurrencyLabel({ code: "SAR", symbol: "ر.س" }), "ر.س · SAR");
    assert.equal(formatCompactCurrencyLabel({ code: "USD", symbol: "$" }), "$ · USD");
    assert.equal(formatCompactCurrencyLabel({ code: "USD", symbol: "USD" }), "USD");
  });
});

describe("filterInstantSearchProducts", () => {
  const categories = [
    { id: "c1", name: "العناية بالبشرة", slug: "skincare", parent_id: null },
    { id: "c2", name: "سيروم الوجه", slug: "serums", parent_id: "c1" },
    { id: "c3", name: "العطور", slug: "perfumes", parent_id: null },
  ];
  const brands = [
    { id: "b1", name: "ذا أورديناري" },
    { id: "b2", name: "ديور" },
  ];
  const products = [
    {
      id: "p1",
      name: "سيروم نياسيناميد 10%",
      slug: "niacinamide",
      sku: "ORD-001",
      category_id: "c2",
      brand_id: "b1",
      price: 5500,
      discount_price: 4900,
      stock: 10,
      is_bestseller: true,
    },
    {
      id: "p2",
      name: "عطر سوفاج الأصلي",
      slug: "sauvage",
      sku: "DIOR-01",
      category_id: "c3",
      brand_id: "b2",
      price: 25000,
      discount_price: null,
      stock: 4,
      is_bestseller: false,
    },
    {
      id: "p3",
      name: "غسول مرطب للبشرة الجافة",
      slug: "cleanser",
      sku: "CLN-02",
      category_id: "c1",
      brand_id: "b1",
      price: 3200,
      discount_price: null,
      stock: 8,
      is_bestseller: false,
    },
  ];

  it("matches by brand name and Arabic normalization", () => {
    const res = filterInstantSearchProducts(products, categories, brands, "اورديناري");
    assert.equal(res.total, 2);
    assert.deepEqual(
      res.items.map((p) => p.id).sort(),
      ["p1", "p3"],
    );
  });

  it("filters by parent category slug including child categories and sorts by price", () => {
    const res = filterInstantSearchProducts(products, categories, brands, "", {
      categorySlug: "skincare",
      sort: "price-asc",
    });
    assert.equal(res.total, 2);
    assert.deepEqual(
      res.items.map((p) => p.id),
      ["p3", "p1"],
    );
  });

  it("respects price-desc sort when query is present", () => {
    const res = filterInstantSearchProducts(products, categories, brands, "اورديناري", {
      sort: "price-desc",
    });
    assert.deepEqual(
      res.items.map((p) => p.id),
      ["p1", "p3"],
    );
  });
});
