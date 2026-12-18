import { describe, expect, it } from "vitest";
import {
  decodeStoreMediaDataUrl,
  isAllowedPublicFolder,
  isSafeExternalHttpsUrl,
  isStorageMediaPath,
  normalizeMediaPath,
  resolvePublicMediaUrl,
} from "@/lib/media-url";
import { buildWebpJobsFromSnapshot } from "@/lib/webpify";
import { resolveMetaCatalogImages } from "@/lib/meta/catalog.functions";
import { drivePath, pickPreferredFolder, safeImagePath, syncTargets } from "@/lib/drive-media-rules";

const toBase64 = (bytes: number[]) => btoa(String.fromCharCode(...bytes));

describe("P0 media path & URL hardening", () => {
  it("normalizes public catalog folders and rejects receipts, traversal, and hex swatches", () => {
    expect(normalizeMediaPath("products/abc.webp")).toBe("products/abc.webp");
    expect(normalizeMediaPath("/store-images/categories/skin.webp")).toBe("categories/skin.webp");
    expect(normalizeMediaPath("store-media/brands/dior.webp")).toBe("brands/dior.webp");
    expect(normalizeMediaPath("product-images/products/legacy.jpg")).toBe("products/legacy.jpg");
    expect(normalizeMediaPath("variants/prod-1/red.webp")).toBe("variants/prod-1/red.webp");

    expect(normalizeMediaPath("receipts/tok/pay.jpg")).toBe("");
    expect(normalizeMediaPath("order-receipts/receipts/tok/pay.jpg")).toBe("");
    expect(normalizeMediaPath("products/../receipts/secret.jpg")).toBe("");
    expect(normalizeMediaPath("unknown/file.webp")).toBe("");
    expect(normalizeMediaPath("https://cdn.example.com/a.webp")).toBe("");

    expect(isStorageMediaPath("products/swatch.webp")).toBe(true);
    expect(isStorageMediaPath("#C9A227")).toBe(false);
    expect(isStorageMediaPath("https://example.com/a.webp")).toBe(false);
    expect(isStorageMediaPath("receipts/a/b.jpg")).toBe(false);
    expect(isAllowedPublicFolder("variants")).toBe(true);
    expect(isAllowedPublicFolder("receipts")).toBe(false);
  });

  it("builds valid public storage URLs and blocks private/loopback hosts", () => {
    const supa = "https://demo-project.supabase.co";
    expect(resolvePublicMediaUrl("products/serum-1.webp", { supabaseUrl: supa })).toBe(
      "https://demo-project.supabase.co/storage/v1/object/public/store-media/products/serum-1.webp",
    );
    expect(resolvePublicMediaUrl("store-images/brands/logo 1.webp", { supabaseUrl: supa })).toBe(
      "https://demo-project.supabase.co/storage/v1/object/public/store-media/brands/logo%201.webp",
    );
    expect(
      resolvePublicMediaUrl("products/serum-1.webp", {
        supabaseUrl: supa,
        mediaCdnUrl: "https://media.ehabstore.com/",
      }),
    ).toBe("https://media.ehabstore.com/products/serum-1.webp");
    expect(resolvePublicMediaUrl("/icon-512.png", { fallbackOrigin: "https://ehabstore.com/" })).toBe(
      "https://ehabstore.com/icon-512.png",
    );

    expect(resolvePublicMediaUrl("receipts/abc/file.jpg", { supabaseUrl: supa })).toBeNull();
    expect(resolvePublicMediaUrl("http://insecure.example.com/a.jpg")).toBeNull();
    expect(resolvePublicMediaUrl("javascript:alert(1)")).toBeNull();
    expect(resolvePublicMediaUrl("https://127.0.0.1/secret.png")).toBeNull();
    expect(resolvePublicMediaUrl("https://169.254.169.254/latest/meta-data")).toBeNull();
    expect(isSafeExternalHttpsUrl("https://localhost/a.png")).toBe(false);
    expect(isSafeExternalHttpsUrl("https://192.168.1.5/a.png")).toBe(false);
    expect(isSafeExternalHttpsUrl("https://cdn.ehabstore.com/a.webp")).toBe(true);
  });

  it("validates image magic bytes and rejects forged or unsafe SVG payloads", () => {
    const webpBytes = [0x52, 0x49, 0x46, 0x46, 0x24, 0x00, 0x00, 0x00, 0x57, 0x45, 0x42, 0x50];
    const decodedWebp = decodeStoreMediaDataUrl(`data:image/webp;base64,${toBase64(webpBytes)}`);
    expect(decodedWebp.contentType).toBe("image/webp");
    expect(decodedWebp.ext).toBe("webp");

    const pngBytes = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00];
    const decodedPng = decodeStoreMediaDataUrl(`data:image/png;base64,${toBase64(pngBytes)}`);
    expect(decodedPng.ext).toBe("png");

    expect(() => decodeStoreMediaDataUrl(`data:image/webp;base64,${toBase64(pngBytes)}`)).toThrow();

    const safeSvg = btoa('<svg xmlns="http://www.w3.org/2000/svg"><circle r="4"/></svg>');
    expect(decodeStoreMediaDataUrl(`data:image/svg+xml;base64,${safeSvg}`).ext).toBe("svg");

    const xssSvg = btoa('<svg onload="alert(1)"><script>alert(1)</script></svg>');
    expect(() => decodeStoreMediaDataUrl(`data:image/svg+xml;base64,${xssSvg}`)).toThrow();
  });

  it("collects webpify jobs from real DB columns (themes.thumbnail, payment_methods.icon, badges, color swatches)", () => {
    const jobs = buildWebpJobsFromSnapshot({
      products: [{ id: "p1", images: ["products/p1.png", "https://external.example.com/a.jpg"] }],
      product_option_values: [
        { id: "ov1", images: ["products/c1.png"], swatch: "#FFAA00" },
        { id: "ov2", images: [], swatch: "products/swatch-texture.png" },
      ],
      product_colors: [{ id: "pc1", swatch_image_url: "products/catalog-swatch.png" }],
      store_settings: [
        {
          id: "s1",
          logo: "branding/logo.png",
          ios_badge_image: "settings/ios.png",
          android_badge_image: "settings/android.png",
        },
      ],
      themes: [{ id: "t1", thumbnail: "themes/gold.png" }],
      payment_methods: [{ id: "pm1", icon: "payments/kuraimi.png" }],
    });

    expect(jobs.map((j) => `${j.table}.${j.column}:${j.path}`)).toEqual([
      "products.images:products/p1.png",
      "product_option_values.images:products/c1.png",
      "product_option_values.swatch:products/swatch-texture.png",
      "product_colors.swatch_image_url:products/catalog-swatch.png",
      "store_settings.logo:branding/logo.png",
      "store_settings.ios_badge_image:settings/ios.png",
      "store_settings.android_badge_image:settings/android.png",
      "themes.thumbnail:themes/gold.png",
      "payment_methods.icon:payments/kuraimi.png",
    ]);
  });

  it("resolves Meta Catalog product images to real Supabase Storage URLs instead of site origin", () => {
    const res = resolveMetaCatalogImages(
      ["products/lip-1.webp", "products/lip-2.webp"],
      "https://ehabstore.com",
      "https://demo-project.supabase.co",
    );
    expect(res.mainImage).toBe(
      "https://demo-project.supabase.co/storage/v1/object/public/store-media/products/lip-1.webp",
    );
    expect(res.additionalImages).toEqual([
      "https://demo-project.supabase.co/storage/v1/object/public/store-media/products/lip-2.webp",
    ]);

    const fallback = resolveMetaCatalogImages(
      [],
      "https://ehabstore.com/",
      "https://demo-project.supabase.co",
    );
    expect(fallback.mainImage).toBe("https://ehabstore.com/icon-512.png");
    expect(fallback.additionalImages).toEqual([]);
  });

  it("selects Drive sync targets with pending status from both buckets, includes variants, and resolves duplicate folders", () => {
    expect(safeImagePath("variants/p1/red.webp")).toBe(true);
    expect(safeImagePath("receipts/tok/pay.jpg")).toBe(false);

    const targets = syncTargets([
      { path: "products/healthy.webp", privateOK: true, publicOK: true, status: "skipped" as const },
      { path: "brands/public-only.webp", privateOK: false, publicOK: true, status: "pending" as const },
      { path: "variants/p1/swatch.webp", privateOK: true, publicOK: false, status: "failed" as const, error: "old error" },
      { path: "products/thumbs/healthy.webp", privateOK: true, publicOK: true, status: "skipped" as const },
      { path: "products/drive-only.webp", privateOK: false, publicOK: false, status: "pending" as const },
      { path: "receipts/secret/a.jpg", privateOK: true, publicOK: false, status: "pending" as const },
    ]);

    expect(targets.map((r) => ({ path: r.path, status: r.status, error: r.error }))).toEqual([
      { path: "products/healthy.webp", status: "pending", error: undefined },
      { path: "brands/public-only.webp", status: "pending", error: undefined },
      { path: "variants/p1/swatch.webp", status: "pending", error: undefined },
    ]);

    expect(
      pickPreferredFolder([
        { id: "older-larger", n: 120, modifiedTime: "2025-01-01T00:00:00Z" },
        { id: "newer-empty", n: 0, modifiedTime: "2026-06-01T00:00:00Z" },
      ]),
    ).toBe("older-larger");

    expect(
      drivePath({
        id: "1",
        name: "legacy.webp",
        mimeType: "image/webp",
        appProperties: { storePath: "variants/p1/red.webp" },
      }),
    ).toBe("variants/p1/red.webp");
  });
});
