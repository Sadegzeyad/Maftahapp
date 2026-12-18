import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  DEFAULT_TAX_SETTINGS,
  buildAbandonedCartWhatsappMessage,
  canManageTargetAccountPassword,
  computeInvoiceTaxBreakdown,
  createWindowRateLimiter,
  isPathAllowedForRestrictedStaff,
  normalizeTaxSettings,
  resolveAllowedMetaOrigin,
  safeTokenEqual,
  sanitizeTrackPath,
  verifyCronBearerHeader,
} from "./p1-guards";

describe("P1 Security & Business Logic Guards", () => {
  describe("safeTokenEqual & verifyCronBearerHeader", () => {
    it("compares tokens accurately without accepting empty or mismatched values", () => {
      assert.equal(safeTokenEqual("secret-123", "secret-123"), true);
      assert.equal(safeTokenEqual("secret-123", "secret-124"), false);
      assert.equal(safeTokenEqual("short", "much-longer-secret"), false);
      assert.equal(safeTokenEqual("", ""), false);
      assert.equal(safeTokenEqual(null, "abc"), false);
    });

    it("returns 503 when no cron secret env var is configured", () => {
      const res = verifyCronBearerHeader("Bearer anything", {});
      assert.equal(res.ok, false);
      if (!res.ok) assert.equal(res.status, 503);
    });

    it("rejects missing, non-Bearer, or wrong tokens with 401", () => {
      const env = { CRON_SECRET: "top-secret-token" };
      for (const header of [null, "", "Basic dGVzdA==", "Bearer ", "Bearer wrong"]) {
        const res = verifyCronBearerHeader(header, env);
        assert.equal(res.ok, false);
        if (!res.ok) assert.equal(res.status, 401);
      }
    });

    it("accepts CRON_SECRET, LOVABLE_CRON_SECRET, and LOVABLE_CRON_SECRET_PREVIOUS", () => {
      assert.equal(
        verifyCronBearerHeader("Bearer main-1", { CRON_SECRET: "main-1" }).ok,
        true,
      );
      assert.equal(
        verifyCronBearerHeader("Bearer lov-1", { LOVABLE_CRON_SECRET: "lov-1" }).ok,
        true,
      );
      assert.equal(
        verifyCronBearerHeader("Bearer prev-1", {
          LOVABLE_CRON_SECRET: "lov-2",
          LOVABLE_CRON_SECRET_PREVIOUS: "prev-1",
        }).ok,
        true,
      );
    });
  });

  describe("sanitizeTrackPath", () => {
    it("accepts valid storefront relative paths", () => {
      assert.equal(sanitizeTrackPath("/"), "/");
      assert.equal(sanitizeTrackPath("/products/serum-gold"), "/products/serum-gold");
      assert.equal(sanitizeTrackPath("  /categories?page=2  "), "/categories?page=2");
    });

    it("rejects admin, api, protocol-relative, external URLs, and non-strings", () => {
      assert.equal(sanitizeTrackPath("/admin"), null);
      assert.equal(sanitizeTrackPath("/admin/orders"), null);
      assert.equal(sanitizeTrackPath("/api/public/track"), null);
      assert.equal(sanitizeTrackPath("//evil.example/phish"), null);
      assert.equal(sanitizeTrackPath("https://evil.example"), null);
      assert.equal(sanitizeTrackPath(123), null);
    });

    it("strips control characters while keeping valid paths intact", () => {
      assert.equal(sanitizeTrackPath("/products\r\n/test"), "/products/test");
    });
  });

  describe("createWindowRateLimiter", () => {
    it("allows requests up to limit, blocks excess, and resets after window expires", () => {
      const limiter = createWindowRateLimiter(2, 1000);
      assert.equal(limiter.allow("1.2.3.4", 100), true);
      assert.equal(limiter.allow("1.2.3.4", 200), true);
      assert.equal(limiter.allow("1.2.3.4", 300), false);
      // Different key is independent
      assert.equal(limiter.allow("5.6.7.8", 300), true);
      // Window reset
      assert.equal(limiter.allow("1.2.3.4", 1200), true);
    });
  });

  describe("resolveAllowedMetaOrigin", () => {
    it("accepts trusted production, preview, and localhost origins", () => {
      assert.equal(resolveAllowedMetaOrigin("https://ehabstore.com/admin/meta"), "https://ehabstore.com");
      assert.equal(
        resolveAllowedMetaOrigin("https://preview-123.lovable.app/path"),
        "https://preview-123.lovable.app",
      );
      assert.equal(
        resolveAllowedMetaOrigin("https://service-xyz.run.app"),
        "https://service-xyz.run.app",
      );
      assert.equal(resolveAllowedMetaOrigin("http://localhost:3000"), "http://localhost:3000");
    });

    it("falls back to safe production origin on untrusted or insecure hosts", () => {
      assert.equal(resolveAllowedMetaOrigin("https://evil.example.com"), "https://ehabstore.com");
      assert.equal(resolveAllowedMetaOrigin("http://ehabstore.com"), "https://ehabstore.com");
      assert.equal(resolveAllowedMetaOrigin("not-a-url"), "https://ehabstore.com");
      assert.equal(
        resolveAllowedMetaOrigin("https://evil.com", "https://shop.ehabstore.com/"),
        "https://shop.ehabstore.com",
      );
    });
  });

  describe("canManageTargetAccountPassword", () => {
    it("allows super_admin to manage customers, admins, and super_admins", () => {
      assert.equal(canManageTargetAccountPassword(["super_admin"], []).allowed, true);
      assert.equal(canManageTargetAccountPassword(["super_admin"], ["admin"]).allowed, true);
      assert.equal(canManageTargetAccountPassword(["super_admin"], ["super_admin"]).allowed, true);
    });

    it("blocks regular admin from modifying admin or super_admin passwords", () => {
      assert.equal(canManageTargetAccountPassword(["admin"], []).allowed, true);
      assert.equal(canManageTargetAccountPassword(["admin"], ["editor"]).allowed, true);
      assert.equal(canManageTargetAccountPassword(["admin"], ["admin"]).allowed, false);
      assert.equal(canManageTargetAccountPassword(["admin"], ["super_admin"]).allowed, false);
    });

    it("blocks non-admin roles from modifying any account password", () => {
      assert.equal(canManageTargetAccountPassword(["editor"], []).allowed, false);
      assert.equal(canManageTargetAccountPassword(["viewer"], []).allowed, false);
      assert.equal(canManageTargetAccountPassword([], []).allowed, false);
    });
  });

  describe("normalizeTaxSettings & computeInvoiceTaxBreakdown", () => {
    it("defaults to VAT disabled with zero tax and no fake VAT number", () => {
      const normalized = normalizeTaxSettings(undefined);
      assert.deepEqual(normalized, DEFAULT_TAX_SETTINGS);
      const breakdown = computeInvoiceTaxBreakdown(115, normalized);
      assert.equal(breakdown.vatAmount, 0);
      assert.equal(breakdown.taxableAmount, 115);
      assert.equal(breakdown.hasValidZatcaVat, false);
    });

    it("computes VAT breakdown accurately and validates 15-digit ZATCA number", () => {
      const tax = normalizeTaxSettings({
        vatEnabled: true,
        vatRate: 15,
        vatNumber: "300-111-222-333-444",
      });
      assert.equal(tax.vatEnabled, true);
      assert.equal(tax.vatRate, 15);
      assert.equal(tax.vatNumber, "300111222333444");

      const breakdown = computeInvoiceTaxBreakdown(115, tax);
      assert.equal(Math.round(breakdown.taxableAmount * 100) / 100, 100);
      assert.equal(Math.round(breakdown.vatAmount * 100) / 100, 15);
      assert.equal(breakdown.hasValidZatcaVat, true);
    });

    it("marks ZATCA VAT invalid when VAT number is not 15 digits", () => {
      const tax = normalizeTaxSettings({ vatEnabled: true, vatRate: 15, vatNumber: "12345" });
      const breakdown = computeInvoiceTaxBreakdown(115, tax);
      assert.equal(breakdown.hasValidZatcaVat, false);
    });
  });

  describe("buildAbandonedCartWhatsappMessage", () => {
    it("builds message with dynamic origin and never uses hardcoded preview hosts", () => {
      const msg = buildAbandonedCartWhatsappMessage({
        customerName: "سارة",
        items: [{ name: "سيروم فيتامين سي", quantity: 2 }],
        total: 12000,
        currency: "ر.ي",
        couponCode: "SAVE10",
        storeOrigin: "https://ehabstore.com/",
        storeName: "متجر إيهاب",
      });
      assert.ok(msg.includes("https://ehabstore.com/cart"));
      assert.ok(msg.includes("SAVE10"));
      assert.ok(msg.includes("متجر إيهاب"));
      assert.equal(msg.includes("ais-pre-"), false);
    });
  });

  describe("isPathAllowedForRestrictedStaff", () => {
    it("allows permitted staff paths and blocks manager-only routes", () => {
      assert.equal(isPathAllowedForRestrictedStaff("/admin/orders"), true);
      assert.equal(isPathAllowedForRestrictedStaff("/admin/products/123"), true);
      assert.equal(isPathAllowedForRestrictedStaff("/admin/content"), true);
      assert.equal(isPathAllowedForRestrictedStaff("/admin/users"), false);
      assert.equal(isPathAllowedForRestrictedStaff("/admin/internal-settings"), false);
      assert.equal(isPathAllowedForRestrictedStaff("/admin/profits"), false);
      assert.equal(isPathAllowedForRestrictedStaff("/admin/audit"), false);
    });
  });
});
