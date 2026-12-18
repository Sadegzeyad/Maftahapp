import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  buildCategorySitemapPath,
  buildProductSitemapPath,
  buildSitemapXml,
  escapeXml,
  resolveManifestIconList,
  sanitizeCssColor,
  sanitizeCssId,
  sanitizeExternalUrl,
} from "./p2-guards";

describe("P2 SEO, External Links, CSS & PWA Guards", () => {
  describe("escapeXml & buildSitemapXml", () => {
    it("escapes XML entities cleanly", () => {
      assert.equal(escapeXml(`a&b<c>"d'e`), "a&amp;b&lt;c&gt;&quot;d&apos;e");
    });

    it("builds slug-based product URLs and valid /products?category= URLs instead of 404 /category/*", () => {
      assert.equal(
        buildProductSitemapPath({ id: "uuid-1", slug: "vitamin-c-serum" }),
        "/product/vitamin-c-serum",
      );
      assert.equal(buildProductSitemapPath({ id: "uuid-2", slug: null }), "/product/uuid-2");
      assert.equal(
        buildCategorySitemapPath({ id: "cat-1", slug: "عناية بالبشرة" }),
        "/products?category=%D8%B9%D9%86%D8%A7%D9%8A%D8%A9%20%D8%A8%D8%A7%D9%84%D8%A8%D8%B4%D8%B1%D8%A9",
      );
    });

    it("deduplicates entries and escapes XML query parameters properly", () => {
      const xml = buildSitemapXml(
        [
          { path: "/", priority: "1.0" },
          { path: "/", priority: "0.5" },
          { path: "/products?category=skincare&sort=newest", lastmod: "2026-12-07" },
        ],
        "https://ehabstore.com/",
      );
      assert.ok(xml.includes("<loc>https://ehabstore.com/</loc>"));
      assert.ok(xml.includes("<loc>https://ehabstore.com/products?category=skincare&amp;sort=newest</loc>"));
      assert.equal((xml.match(/<url>/g) ?? []).length, 2);
    });
  });

  describe("sanitizeExternalUrl", () => {
    it("allows safe https, http, mailto, and tel links", () => {
      assert.equal(sanitizeExternalUrl("https://wa.me/967770000000?text=hi"), "https://wa.me/967770000000?text=hi");
      assert.equal(sanitizeExternalUrl("mailto:support@ehabstore.com"), "mailto:support@ehabstore.com");
      assert.equal(sanitizeExternalUrl("tel:+967770000000"), "tel:+967770000000");
    });

    it("rejects javascript:, data:, vbscript:, and invalid URLs", () => {
      assert.equal(sanitizeExternalUrl("javascript:alert(1)"), null);
      assert.equal(sanitizeExternalUrl("data:text/html,<script>alert(1)</script>"), null);
      assert.equal(sanitizeExternalUrl("not-a-url"), null);
      assert.equal(sanitizeExternalUrl(""), null);
    });
  });

  describe("sanitizeCssId & sanitizeCssColor", () => {
    it("strips unsafe characters from CSS IDs", () => {
      assert.equal(sanitizeCssId("chart-1_sales"), "chart-1_sales");
      assert.equal(sanitizeCssId(`chart]{background:url(x)}`), "chartbackgroundurlx");
    });

    it("allows valid CSS color values and blocks CSS injection payloads", () => {
      assert.equal(sanitizeCssColor("#c9a227"), "#c9a227");
      assert.equal(sanitizeCssColor("hsl(var(--primary))"), "hsl(var(--primary))");
      assert.equal(sanitizeCssColor("rgb(255, 10, 20)"), "rgb(255, 10, 20)");
      assert.equal(sanitizeCssColor("red; } body { display:none }"), null);
      assert.equal(sanitizeCssColor("url(https://evil.com/x.png)"), null);
      assert.equal(sanitizeCssColor("expression(alert(1))"), null);
    });
  });

  describe("resolveManifestIconList", () => {
    it("falls back to default PNG icons when logoUrl is missing or a relative storage path", () => {
      const icons = resolveManifestIconList("branding/logo.webp");
      assert.equal(icons.length, 3);
      assert.equal(icons[0]?.src, "/icon-192.png");
    });

    it("detects WebP MIME type and preserves fallback PNG icons for valid HTTPS logos", () => {
      const icons = resolveManifestIconList("https://cdn.ehabstore.com/logo.webp?v=2");
      assert.equal(icons[0]?.src, "https://cdn.ehabstore.com/logo.webp?v=2");
      assert.equal(icons[0]?.type, "image/webp");
      assert.ok(icons.some((i) => i.src === "/icon-maskable-512.png" && i.purpose === "maskable"));
    });
  });
});
