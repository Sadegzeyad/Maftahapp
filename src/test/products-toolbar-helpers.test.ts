import test from "node:test";
import assert from "node:assert/strict";
import {
  filterAndSortCatalogProducts,
  getActiveFilterCount,
  getPriceChipLabel,
  getSortChipLabel,
  resolveCatalogPageTitle,
} from "../lib/products-toolbar-helpers";
import type { Product, Category } from "../lib/store";
import type { Brand } from "../lib/brands";

const sampleBrands: Brand[] = [
  {
    id: "b1",
    name: "شانيل",
    slug: "chanel",
    description: null,
    image: null,
    sort_order: 1,
    is_active: true,
    created_at: "2026-01-01T00:00:00Z",
  },
  {
    id: "b2",
    name: "ديور",
    slug: "dior",
    description: null,
    image: null,
    sort_order: 2,
    is_active: true,
    created_at: "2026-01-01T00:00:00Z",
  },
];

const sampleCategories: Category[] = [
  {
    id: "c1",
    name: "العطور",
    slug: "perfumes",
    description: null,
    image: null,
    cover_image: null,
    icon: null,
    parent_id: null,
    sort_order: 1,
    is_active: true,
    created_at: "2026-01-01T00:00:00Z",
    seo_title: null,
    seo_description: null,
    seo_keywords: null,
    is_featured: false,
    product_count: null,
  } as unknown as Category,
];

const nowMs = Date.parse("2026-12-14T00:00:00Z");

const sampleProducts: Product[] = [
  {
    id: "p1",
    name: "عطر شانيل كلاسيك",
    slug: "chanel-classic",
    description: "عطر فاخر",
    price: 20000,
    discount_price: 15000,
    stock: 5,
    category_id: "c1",
    brand_id: "b1",
    sku: "CH-01",
    images: [],
    is_bestseller: true,
    is_featured: false,
    is_active: true,
    created_at: "2026-12-10T00:00:00Z",
  } as unknown as Product,
  {
    id: "p2",
    name: "عطر ديور سوفاج",
    slug: "dior-sauvage",
    description: "عطر رجالي",
    price: 12000,
    discount_price: null,
    stock: 0,
    category_id: "c1",
    brand_id: "b2",
    sku: "DI-02",
    images: [],
    is_bestseller: false,
    is_featured: false,
    is_active: true,
    created_at: "2026-01-10T00:00:00Z",
  } as unknown as Product,
];

test("chip labels and filter counters reflect active sort, price, and filter state", () => {
  assert.equal(getSortChipLabel("newest"), "الترتيب");
  assert.equal(getSortChipLabel("price-asc"), "الأقل سعراً");
  assert.equal(getSortChipLabel("price-desc"), "الأعلى سعراً");
  assert.equal(getPriceChipLabel("", ""), "السعر");
  assert.equal(getPriceChipLabel("5000", ""), "من 5000");
  assert.equal(getPriceChipLabel("", "15000"), "حتى 15000");
  assert.equal(getPriceChipLabel("5000", "15000"), "5000 - 15000");
  assert.equal(
    getActiveFilterCount({ brand: "chanel", stock: "1", deals: "1", min: "1000" }),
    4,
  );
  assert.equal(getActiveFilterCount({}), 0);
});

test("resolveCatalogPageTitle prioritizes category, then brand, then deals/new/search", () => {
  assert.equal(resolveCatalogPageTitle({ activeCat: { name: "العطور" } }), "العطور");
  assert.equal(resolveCatalogPageTitle({ activeBrand: { name: "شانيل" } }), "شانيل");
  assert.equal(resolveCatalogPageTitle({ deals: "1" }), "العروض والخصومات");
  assert.equal(resolveCatalogPageTitle({ onlyNew: "1" }), "وصل حديثاً");
  assert.equal(resolveCatalogPageTitle({ q: "مسك" }), "نتائج: مسك");
  assert.equal(resolveCatalogPageTitle({}), "جميع المنتجات");
});

test("filterAndSortCatalogProducts filters by brand, stock, deals, price, and sorts cleanly", () => {
  const byBrand = filterAndSortCatalogProducts({
    products: sampleProducts,
    categories: sampleCategories,
    brands: sampleBrands,
    links: [],
    stats: {},
    activeBrand: sampleBrands[0],
    nowMs,
  });
  assert.deepEqual(
    byBrand.map((p) => p.id),
    ["p1"],
  );

  const asc = filterAndSortCatalogProducts({
    products: sampleProducts,
    categories: sampleCategories,
    brands: sampleBrands,
    links: [],
    stats: {},
    sort: "price-asc",
    nowMs,
  });
  assert.deepEqual(
    asc.map((p) => p.id),
    ["p2", "p1"],
  );

  const onlyInStockAndDeals = filterAndSortCatalogProducts({
    products: sampleProducts,
    categories: sampleCategories,
    brands: sampleBrands,
    links: [],
    stats: {},
    stock: "1",
    deals: "1",
    onlyNew: "1",
    nowMs,
  });
  assert.deepEqual(
    onlyInStockAndDeals.map((p) => p.id),
    ["p1"],
  );
});
