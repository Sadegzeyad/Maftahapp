import test from "node:test";
import assert from "node:assert/strict";
import {
  BRANDS_TAB_ID,
  BRAND_ALPHABET,
  buildMobileCategorySidebarTabs,
  groupBrandsByLetter,
  mergeAndDedupeBrands,
  resolveBrandLetterKey,
} from "../lib/mobile-categories-helpers";
import type { Brand } from "../lib/brands";
import type { Category } from "../lib/store";

function makeCategory(overrides: Partial<Category> & { id: string; name: string; slug: string }): Category {
  return {
    image: null,
    sort_order: 0,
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
  };
}

test("buildMobileCategorySidebarTabs always places الماركات first followed by sorted active non-brand roots", () => {
  const categories: Category[] = [
    makeCategory({ id: "c2", name: "العطور", slug: "perfumes", sort_order: 2 }),
    makeCategory({ id: "c1", name: "المكياج", slug: "makeup", sort_order: 1 }),
    makeCategory({ id: "sub1", name: "الوجه", slug: "face", parent_id: "c1", sort_order: 1 }),
    makeCategory({ id: "b1", name: "Dior", slug: "dior", kind: "brand", sort_order: 0 }),
    makeCategory({ id: "inactive", name: "مخفي", slug: "hidden", is_active: false, sort_order: 0 }),
  ];

  const tabs = buildMobileCategorySidebarTabs(categories);
  assert.equal(tabs.length, 3);
  assert.equal(tabs[0]?.id, BRANDS_TAB_ID);
  assert.equal(tabs[0]?.label, "الماركات");
  assert.equal(tabs[1]?.id, "c1");
  assert.equal(tabs[1]?.label, "المكياج");
  assert.equal(tabs[2]?.id, "c2");
  assert.equal(tabs[2]?.label, "العطور");
});

test("mergeAndDedupeBrands merges brand table and brand categories without duplicates while keeping images", () => {
  const brands: Brand[] = [
    { id: "b-1", name: "Aigner", slug: "aigner", image: null, description: null, is_active: true, sort_order: 2 },
    { id: "b-2", name: "NARS", slug: "nars", image: "brands/nars.png", description: null, is_active: true, sort_order: 1 },
    { id: "b-off", name: "Disabled", slug: "disabled", image: null, description: null, is_active: false },
  ];
  const categories: Category[] = [
    makeCategory({ id: "cat-aigner", name: "Aigner", slug: "aigner", kind: "brand", image: "brands/aigner.png", sort_order: 5 }),
    makeCategory({ id: "cat-flormar", name: "Flormar", slug: "flormar", kind: "brand", cover_image: "brands/flormar.png", sort_order: 3 }),
    makeCategory({ id: "cat-makeup", name: "المكياج", slug: "makeup", kind: "standard" }),
  ];

  const merged = mergeAndDedupeBrands(brands, categories);
  assert.equal(merged.length, 3);
  assert.deepEqual(
    merged.map((b) => b.name),
    ["Aigner", "Flormar", "NARS"],
  );
  assert.equal(merged[0]?.image, "brands/aigner.png");
  assert.equal(merged[1]?.image, "brands/flormar.png");
  assert.equal(merged[2]?.image, "brands/nars.png");
});

test("resolveBrandLetterKey handles Latin, digits, Arabic with Latin slug, and pure Arabic names", () => {
  assert.equal(resolveBrandLetterKey("acure"), "A");
  assert.equal(resolveBrandLetterKey("Zara", "zara"), "Z");
  assert.equal(resolveBrandLetterKey("3CE", "3ce"), "#");
  assert.equal(resolveBrandLetterKey("ديور", "dior"), "D");
  assert.equal(resolveBrandLetterKey("الماجد للعود", "123-oud"), "#");
});

test("groupBrandsByLetter orders buckets strictly according to A-Z then #", () => {
  assert.equal(BRAND_ALPHABET.length, 27);
  assert.equal(BRAND_ALPHABET[0], "A");
  assert.equal(BRAND_ALPHABET[26], "#");

  const groups = groupBrandsByLetter([
    { id: "1", name: "3CE", slug: "3ce", image: null, sortOrder: 1 },
    { id: "2", name: "Zara", slug: "zara", image: null, sortOrder: 2 },
    { id: "3", name: "Acure", slug: "acure", image: null, sortOrder: 3 },
    { id: "4", name: "A313", slug: "a313", image: null, sortOrder: 4 },
  ]);

  assert.deepEqual(
    groups.map((g) => g.letter),
    ["A", "Z", "#"],
  );
  assert.deepEqual(
    groups[0]?.brands.map((b) => b.name),
    ["A313", "Acure"],
  );
});
