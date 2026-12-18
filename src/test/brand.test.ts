import test from "node:test";
import assert from "node:assert/strict";
import {
  BRAND_NAME,
  BRAND_SHORT_NAME,
  BRAND_SUBTITLE,
  BRAND_WORD,
  DEFAULT_STORE_PHONE,
  DEFAULT_STORE_WHATSAPP,
  normalizeStoreSettings,
  resolveStoreName,
  resolveStoreSubtitle,
  sanitizeBrandText,
} from "../lib/brand";
import { DEFAULT_HERO_BANNERS } from "../lib/default-banners";

test("brand constants satisfy PWA short_name length, official copy, and primary contact number", () => {
  assert.equal(BRAND_NAME, "مفتاح الجمال");
  assert.equal(BRAND_SUBTITLE, "بوابتك الموثوقة لعالم الجمال");
  assert.equal(DEFAULT_STORE_PHONE, "+967773828658");
  assert.equal(DEFAULT_STORE_WHATSAPP, "967773828658");
  assert.ok(BRAND_SHORT_NAME.length <= 12, "PWA short_name must be <= 12 chars");
});

test("sanitizeBrandText replaces all legacy Arabic and English spellings", () => {
  assert.equal(sanitizeBrandText("إيهاب ستور للعناية والتجميل"), BRAND_NAME);
  assert.equal(sanitizeBrandText("ايهاب ستور"), BRAND_NAME);
  assert.equal(sanitizeBrandText("أيهاب ستور"), BRAND_NAME);
  assert.equal(sanitizeBrandText("متجر إيهاب"), BRAND_NAME);
  assert.equal(sanitizeBrandText("إيهاب"), BRAND_WORD);
  assert.equal(sanitizeBrandText("ايهاب"), BRAND_WORD);
  assert.equal(sanitizeBrandText("أيهاب"), BRAND_WORD);
  assert.equal(sanitizeBrandText("Ehab Store"), BRAND_NAME);
  assert.equal(sanitizeBrandText("EHab"), BRAND_WORD);
  assert.equal(
    sanitizeBrandText("تسوق من إيهاب ستور منتجات أصلية"),
    "تسوق من مفتاح الجمال منتجات أصلية",
  );
});

test("resolveStoreName and resolveStoreSubtitle fall back cleanly and preserve custom names", () => {
  assert.equal(resolveStoreName(null), BRAND_NAME);
  assert.equal(resolveStoreName(""), BRAND_NAME);
  assert.equal(resolveStoreName("إيهاب ستور للعناية والتجميل"), BRAND_NAME);
  assert.equal(resolveStoreName("دار الجمال الفاخر"), "دار الجمال الفاخر");
  assert.equal(resolveStoreSubtitle(undefined), BRAND_SUBTITLE);
  assert.equal(resolveStoreSubtitle("بوابتك الموثوقة لعالم الجمال"), BRAND_SUBTITLE);
});

test("normalizeStoreSettings scrubs legacy strings, upgrades legacy phone, and preserves custom logo", () => {
  const input = {
    store_name: "إيهاب ستور للعناية والتجميل",
    copyright_name: "إيهاب ستور",
    about: "متجر إيهاب للعناية",
    phone: "+967780187409",
    whatsapp_number: "967780187409",
    watermark: { text: "إيهاب ستور", enabled: true },
    logo: "custom/logo.png",
  };
  const out = normalizeStoreSettings(input);
  assert.equal(out.store_name, BRAND_NAME);
  assert.equal(out.copyright_name, BRAND_NAME);
  assert.equal(out.about, "مفتاح الجمال للعناية");
  assert.equal(out.phone, DEFAULT_STORE_PHONE);
  assert.equal(out.whatsapp_number, DEFAULT_STORE_WHATSAPP);
  assert.equal(out.watermark.text, BRAND_NAME);
  assert.equal(out.logo, "custom/logo.png");
  assert.equal(normalizeStoreSettings(null), null);
});

test("DEFAULT_HERO_BANNERS ships all 3 attached promo banners as artwork-only slides", () => {
  assert.equal(DEFAULT_HERO_BANNERS.length, 3);
  for (const banner of DEFAULT_HERO_BANNERS) {
    assert.ok(banner.image.startsWith("/assets/aistudio/"));
    assert.equal(banner.artworkOnly, true);
  }
});
