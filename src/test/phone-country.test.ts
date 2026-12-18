import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  areSamePhone,
  detectPhoneCountry,
  extractLocalPhone,
  formatInternationalPhone,
  formatPhoneDisplay,
  normalizePhoneCanonical,
  phoneLookupVariants,
  validateYemenSaudiPhone,
} from "../lib/phone-country.ts";
import { inspectCartItemAvailability } from "../lib/cart-availability.ts";

describe("Yemen (+967) & Saudi (+966) phone utilities", () => {
  it("detects Yemen and Saudi prefixes accurately", () => {
    assert.equal(detectPhoneCountry("+967771234567"), "YE");
    assert.equal(detectPhoneCountry("00967781234567"), "YE");
    assert.equal(detectPhoneCountry("0771234567"), "YE");
    assert.equal(detectPhoneCountry("731234567"), "YE");

    assert.equal(detectPhoneCountry("+966551234567"), "SA");
    assert.equal(detectPhoneCountry("00966501234567"), "SA");
    assert.equal(detectPhoneCountry("0551234567"), "SA");
    assert.equal(detectPhoneCountry("501234567"), "SA");
  });

  it("extracts local digits and converts Arabic-Indic digits", () => {
    assert.equal(extractLocalPhone("+967 771-234-567", "YE"), "771234567");
    assert.equal(extractLocalPhone("٠٧٧١٢٣٤٥٦٧", "YE"), "771234567");
    assert.equal(extractLocalPhone("055 123 4567", "SA"), "551234567");
    assert.equal(extractLocalPhone("+966٠٥٠١٢٣٤٥٦٧", "SA"), "501234567");
  });

  it("validates valid Yemen and Saudi mobile numbers", () => {
    const ye = validateYemenSaudiPhone("771234567", "YE");
    assert.equal(ye.ok, true);
    if (ye.ok) {
      assert.equal(ye.country, "YE");
      assert.equal(ye.e164, "+967771234567");
      assert.equal(ye.canonical, "967771234567");
      assert.equal(ye.display, "+967 771 234 567");
    }

    const sa = validateYemenSaudiPhone("0551234567", "SA");
    assert.equal(sa.ok, true);
    if (sa.ok) {
      assert.equal(sa.country, "SA");
      assert.equal(sa.e164, "+966551234567");
      assert.equal(sa.canonical, "966551234567");
      assert.equal(sa.display, "+966 551 234 567");
    }
  });

  it("rejects wrong country prefix or invalid length with clear Arabic errors", () => {
    const badYePrefix = validateYemenSaudiPhone("551234567", "YE");
    assert.equal(badYePrefix.ok, false);
    if (!badYePrefix.ok) {
      assert.match(badYePrefix.error, /7/);
    }

    const badSaPrefix = validateYemenSaudiPhone("771234567", "SA");
    assert.equal(badSaPrefix.ok, false);
    if (!badSaPrefix.ok) {
      assert.match(badSaPrefix.error, /5/);
    }

    const shortNum = validateYemenSaudiPhone("771234", "YE");
    assert.equal(shortNum.ok, false);
    if (!shortNum.ok) {
      assert.match(shortNum.error, /9/);
    }
  });

  it("respects explicit international prefix even if preferredCountry differs", () => {
    const res = validateYemenSaudiPhone("+966551234567", "YE");
    assert.equal(res.ok, true);
    if (res.ok) {
      assert.equal(res.country, "SA");
      assert.equal(res.e164, "+966551234567");
    }
  });

  it("normalizes canonical phone without corrupting Saudi numbers into 967", () => {
    assert.equal(normalizePhoneCanonical("0551234567"), "966551234567");
    assert.equal(normalizePhoneCanonical("+966551234567"), "966551234567");
    assert.equal(normalizePhoneCanonical("00966551234567"), "966551234567");
    assert.equal(normalizePhoneCanonical("0771234567"), "967771234567");
    assert.equal(normalizePhoneCanonical("771234567"), "967771234567");
  });

  it("generates lookup variants for both Yemen and Saudi numbers", () => {
    const saVariants = phoneLookupVariants("+966551234567");
    assert.ok(saVariants.includes("0551234567"));
    assert.ok(saVariants.includes("551234567"));
    assert.ok(saVariants.includes("966551234567"));
    assert.ok(saVariants.includes("+966551234567"));
    assert.ok(saVariants.includes("00966551234567"));

    const yeVariants = phoneLookupVariants("771234567");
    assert.ok(yeVariants.includes("+967771234567"));
    assert.ok(yeVariants.includes("0771234567"));
  });

  it("loyalty lookup links +967 and local 7xx formats without a country suffix match", () => {
    const variants = phoneLookupVariants("+967771234567");
    assert.ok(variants.includes("771234567"));
    assert.ok(variants.includes("967771234567"));
    assert.equal(variants.includes("966771234567"), false);
  });

  it("compares equivalent phones across formats and keeps countries distinct", () => {
    assert.equal(areSamePhone("+966551234567", "0551234567"), true);
    assert.equal(areSamePhone("+967 771 234 567", "٠٧٧١٢٣٤٥٦٧"), true);
    assert.equal(areSamePhone("+967771234567", "+966551234567"), false);
  });

  it("formats international and display strings cleanly", () => {
    assert.equal(formatInternationalPhone("SA", "0551234567"), "+966551234567");
    assert.equal(formatInternationalPhone("YE", "0771234567"), "+967771234567");
    assert.equal(formatPhoneDisplay("+966551234567"), "+966 551 234 567");
    assert.equal(formatPhoneDisplay("+967771234567"), "+967 771 234 567");
  });
});

describe("Cart item availability inspection", () => {
  it("reports ok, low, exceeds, and unavailable states per item", () => {
    const items = [
      { key: "p1||", id: "p1", name: "سيروم", slug: "serum", price: 100, quantity: 2, image: null },
      { key: "p2||", id: "p2", name: "كريم", slug: "cream", price: 80, quantity: 4, image: null },
      { key: "p3||", id: "p3", name: "عطر", slug: "perfume", price: 200, quantity: 1, image: null },
    ];
    const products = [
      { id: "p1", stock: 3, status: true },
      { id: "p2", stock: 2, status: true },
      { id: "p3", stock: 0, status: true },
    ];
    const result = inspectCartItemAvailability(items, products, []);

    assert.equal(result.get("p1||")?.status, "low");
    assert.equal(result.get("p1||")?.maxAvailable, 3);

    assert.equal(result.get("p2||")?.status, "exceeds");
    assert.equal(result.get("p2||")?.maxAvailable, 2);

    assert.equal(result.get("p3||")?.status, "unavailable");
    assert.equal(result.get("p3||")?.maxAvailable, 0);
  });
});
