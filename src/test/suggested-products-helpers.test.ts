import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { pickSuggestedProducts } from "../lib/suggested-products-helpers";
import type { Product } from "../lib/store";

function makeProduct(overrides: Partial<Product> & { id: string }): Product {
  return {
    id: overrides.id,
    name: overrides.name ?? `منتج ${overrides.id}`,
    slug: overrides.slug ?? `prod-${overrides.id}`,
    description: null,
    price: overrides.price ?? 100,
    discount_price: overrides.discount_price ?? null,
    images: overrides.images ?? [],
    category_id: overrides.category_id ?? null,
    brand_id: overrides.brand_id ?? null,
    stock: overrides.stock ?? 10,
    is_featured: overrides.is_featured ?? false,
    is_bestseller: overrides.is_bestseller ?? false,
    status: "published",
    sku: null,
    barcode: null,
    created_at: "2026-01-01T00:00:00Z",
    ...overrides,
  } as Product;
}

describe("pickSuggestedProducts", () => {
  it("excludes items already in cart or favorites", () => {
    const products = [
      makeProduct({ id: "p1", is_bestseller: true }),
      makeProduct({ id: "p2", is_bestseller: true }),
      makeProduct({ id: "p3" }),
    ];
    const picked = pickSuggestedProducts(products, ["p1"], 9);
    assert.deepEqual(
      picked.map((p) => p.id),
      ["p2", "p3"],
    );
  });

  it("prioritizes bestsellers, then featured, then discounted, then regular in-stock items", () => {
    const products = [
      makeProduct({ id: "regular" }),
      makeProduct({ id: "discounted", price: 100, discount_price: 75 }),
      makeProduct({ id: "featured", is_featured: true }),
      makeProduct({ id: "bestseller", is_bestseller: true }),
      makeProduct({ id: "out-of-stock", stock: 0, is_bestseller: true }),
    ];
    const picked = pickSuggestedProducts(products, [], 9);
    assert.deepEqual(
      picked.map((p) => p.id),
      ["bestseller", "featured", "discounted", "regular"],
    );
  });

  it("respects the limit parameter and handles empty inputs safely", () => {
    const products = Array.from({ length: 12 }, (_, i) =>
      makeProduct({ id: `p${i + 1}`, is_bestseller: i < 3 }),
    );
    assert.equal(pickSuggestedProducts(products, [], 6).length, 6);
    assert.deepEqual(pickSuggestedProducts([], [], 6), []);
    assert.deepEqual(pickSuggestedProducts(products, [], 0), []);
  });
});
