import test from "node:test";
import assert from "node:assert/strict";
import sharp from "sharp";
import { zipSync, strToU8 } from "fflate";
import {
  buildBannerMediaNaming,
  buildBrandMediaNaming,
  buildCategoryMediaNaming,
  buildProductMediaNaming,
  extractVariantHintFromOriginalFilename,
  formatSkuFromSequence,
  isValidCategoryCode,
  isValidSkuCode,
  matchVariantOptionValue,
  parseProductMediaFilename,
  previewNextSkuCode,
  suggestCategoryCode,
} from "./naming";
import { evaluateImageDimensions, MEDIA_DIMENSION_GUIDES } from "./dimensions";
import {
  assertNotBase64OrTempUrl,
  assertSafeStoreMediaPath,
  detectMediaFormatFromBytes,
  sanitizeSvgMarkup,
} from "./security";
import {
  escapeSafeCsvCell,
  generateFullDatabaseSqlDump,
  generateMediaManifestCsv,
} from "./sql-dump";
import {
  parseXlsxRows,
  runDryRunBulkImportValidation,
  stripUtf8Bom,
} from "./bulk-import";
import {
  DAM_WEBP_QUALITY,
  executeAtomicDamUpload,
  processMediaBufferWithSharp,
} from "./processor.server";
import { GREENFIELD_DAM_MIGRATION_SQL } from "./schema";

// ============================================================================
// 1. SKU Immutability & Deterministic Lowercase-Hyphen Naming
// ============================================================================

test("SKU validation and sequential preview start at PR-1001", () => {
  assert.equal(isValidSkuCode("PR-1001"), true);
  assert.equal(isValidSkuCode("pr-1042"), true);
  assert.equal(isValidSkuCode("PR-1000"), false);
  assert.equal(isValidSkuCode("SKU-1001"), false);
  assert.equal(formatSkuFromSequence(1001), "PR-1001");
  assert.equal(formatSkuFromSequence(50), "PR-1001");
  assert.equal(previewNextSkuCode([]), "PR-1001");
  assert.equal(previewNextSkuCode(["PR-1001", "PR-1025", "LEGACY-9"]), "PR-1026");
});

test("Category code validation & Arabic/English code suggestion", () => {
  assert.equal(isValidCategoryCode("sk"), true);
  assert.equal(isValidCategoryCode("sr"), true);
  assert.equal(isValidCategoryCode("skin"), false);
  assert.equal(suggestCategoryCode("العناية بالبشرة"), "sk");
  assert.equal(suggestCategoryCode("سيروم"), "sr");
  assert.equal(suggestCategoryCode("العناية بالبشرة", new Set(["sk"])), "aa");
});

test("Deterministic lowercase-hyphen naming for all 4 entity types", () => {
  const prodMain = buildProductMediaNaming({
    categoryCode: "SK",
    skuCode: "PR-1001",
    sequenceIndex: 1,
    isMain: true,
  });
  assert.equal(prodMain.fileName, "sk-pr-1001-01-main.webp");
  assert.equal(prodMain.storagePath, "products/sk-pr-1001-01-main.webp");
  assert.equal(prodMain.isMain, true);

  const prodVariantColor = buildProductMediaNaming({
    categoryCode: "sk",
    subcategoryCode: "sr",
    skuCode: "PR-1001",
    sequenceIndex: 2,
    variantValue: "أحمر",
  });
  assert.equal(prodVariantColor.fileName, "sk-sr-pr-1001-02-red.webp");
  assert.equal(prodVariantColor.variantType, "color");
  assert.equal(prodVariantColor.variantValue, "red");
  assert.equal(prodVariantColor.isMain, false);

  const prodVariantSize = buildProductMediaNaming({
    categoryCode: "sk",
    subcategoryCode: "sr",
    skuCode: "PR-1001",
    sequenceIndex: 3,
    variantValue: "50ml",
  });
  assert.equal(prodVariantSize.fileName, "sk-sr-pr-1001-03-50ml.webp");
  assert.equal(prodVariantSize.variantType, "size");

  const catMain = buildCategoryMediaNaming({ categoryCode: "sk", slot: "main" });
  assert.equal(catMain.storagePath, "categories/cat-sk-main.webp");

  const catSubCover = buildCategoryMediaNaming({
    categoryCode: "sk",
    subcategoryCode: "sr",
    slot: "cover",
  });
  assert.equal(catSubCover.storagePath, "categories/cat-sk-sr-cover.webp");

  const brandLogo = buildBrandMediaNaming({ brandSlug: "CeraVe Official!", slot: "logo", ext: "svg" });
  assert.equal(brandLogo.storagePath, "brands/br-cerave-official-logo.svg");

  const bannerDesktop = buildBannerMediaNaming({
    slot: "Home Hero",
    sequenceIndex: 1,
    viewport: "desktop",
    ext: "gif",
  });
  assert.equal(bannerDesktop.storagePath, "banners/bn-home-hero-01-desktop.gif");

  const bannerMobile = buildBannerMediaNaming({
    slot: "home-hero",
    sequenceIndex: 1,
    viewport: "mobile",
  });
  assert.equal(bannerMobile.storagePath, "banners/bn-home-hero-01-mobile.webp");
});

test("Filename parser and Variant Auto-Linking match -red and -50ml", () => {
  const parsed = parseProductMediaFilename("products/sk-sr-pr-1001-02-red.webp");
  assert.ok(parsed);
  assert.equal(parsed.skuCode, "PR-1001");
  assert.equal(parsed.categoryCode, "sk");
  assert.equal(parsed.subcategoryCode, "sr");
  assert.equal(parsed.variantType, "color");
  assert.equal(parsed.variantValue, "red");

  const hint = extractVariantHintFromOriginalFilename("luxury-serum-50ml.jpg");
  assert.deepEqual(hint, { variantType: "size", variantValue: "50ml" });

  const matchedColor = matchVariantOptionValue("red", [
    { id: "opt-1", name: "وردي ناعم" },
    { id: "opt-2", name: "أحمر مخملي" },
  ]);
  assert.equal(matchedColor?.id, "opt-2");

  const matchedSize = matchVariantOptionValue("50ml", [
    { id: "sz-1", name: "30 مل" },
    { id: "sz-2", name: "50 مل" },
  ]);
  assert.equal(matchedSize?.id, "sz-2");
});

// ============================================================================
// 2. Contextual Dimension Guides & Non-Blocking Warnings
// ============================================================================

test("Dimension guides cover all 7 slots with accurate optimal and warning states", () => {
  assert.equal(Object.keys(MEDIA_DIMENSION_GUIDES).length, 7);

  const okProd = evaluateImageDimensions("product", 1000, 1000, 200_000);
  assert.equal(okProd.status, "optimal");
  assert.equal(okProd.warnings.length, 0);

  const smallBanner = evaluateImageDimensions("banner_desktop", 600, 600, 100_000);
  assert.equal(smallBanner.status, "warning");
  assert.ok(smallBanner.codes.includes("undersized"));
  assert.ok(smallBanner.codes.includes("aspect_ratio_mismatch"));

  const bigFile = evaluateImageDimensions("brand_logo", 400, 200, 5 * 1024 * 1024);
  assert.equal(bigFile.status, "warning");
  assert.ok(bigFile.codes.includes("oversized_file"));
});

// ============================================================================
// 3. Media Security: Magic Bytes, Strict SVG Sanitization, Base64 & Traversal Blocks
// ============================================================================

test("Magic bytes detection accurately identifies raster and vector formats", () => {
  assert.equal(detectMediaFormatFromBytes(new Uint8Array([0xff, 0xd8, 0xff, 0xe0])), "jpeg");
  assert.equal(
    detectMediaFormatFromBytes(new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])),
    "png",
  );
  assert.equal(
    detectMediaFormatFromBytes(new TextEncoder().encode("RIFF\x00\x00\x00\x00WEBP")),
    "webp",
  );
  assert.equal(detectMediaFormatFromBytes(new TextEncoder().encode("GIF89a\x01\x00")), "gif");
  assert.equal(detectMediaFormatFromBytes(new Uint8Array([0x42, 0x4d, 0x00, 0x00])), "bmp");
  assert.equal(
    detectMediaFormatFromBytes(new TextEncoder().encode('<svg viewBox="0 0 400 200"></svg>')),
    "svg",
  );
  assert.equal(detectMediaFormatFromBytes(new TextEncoder().encode("not an image file")), null);
});

test("SVG sanitizer strips active payloads and rejects DOCTYPE/ENTITY", () => {
  const dirty =
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 200" onload="alert(1)"><script>evil()</script><foreignObject><body/></foreignObject><a href="javascript:alert(2)"><rect width="100" height="100"/></a></svg>';
  const { sanitized, widthPx, heightPx } = sanitizeSvgMarkup(dirty);
  assert.equal(widthPx, 400);
  assert.equal(heightPx, 200);
  assert.equal(/<script/i.test(sanitized), false);
  assert.equal(/<foreignObject/i.test(sanitized), false);
  assert.equal(/onload=/i.test(sanitized), false);
  assert.equal(/javascript:/i.test(sanitized), false);

  assert.throws(() => sanitizeSvgMarkup('<!DOCTYPE svg [<!ENTITY xxe "bad">]><svg/>'));
});

test("Base64/temp URLs and storage path traversal are strictly blocked", () => {
  assert.throws(() => assertNotBase64OrTempUrl("data:image/png;base64,AAAA"));
  assert.throws(() => assertNotBase64OrTempUrl("blob:https://example.com/123"));
  assert.doesNotThrow(() =>
    assertNotBase64OrTempUrl("https://cdn.example.com/storage/v1/object/public/store-media/products/sk-pr-1001-01-main.webp"),
  );

  assert.equal(
    assertSafeStoreMediaPath("products/sk-pr-1001-01-main.webp"),
    "products/sk-pr-1001-01-main.webp",
  );
  assert.throws(() => assertSafeStoreMediaPath("../secrets/env.webp"));
  assert.throws(() => assertSafeStoreMediaPath("products/UPPERCASE.webp"));
  assert.throws(() => assertSafeStoreMediaPath("products/shell.php"));
});

// ============================================================================
// 4. Full Database SQL Dump & UTF-8 BOM Media Manifest CSV
// ============================================================================

test("Full Database SQL dump preserves DDL, FK order, SKU setval, and strips all secrets", () => {
  const dump = generateFullDatabaseSqlDump({
    app_settings: [{ key: "whatsapp_secret", value: "SUPER_SECRET_TOKEN" }],
    categories: [
      { id: "cat-child", name: "سيروم", parent_id: "cat-root", code: "sr" },
      { id: "cat-root", name: "العناية بالبشرة", parent_id: null, code: "sk" },
    ],
    products: [
      {
        id: "prod-1",
        sku_code: "PR-1045",
        name: "سيروم فيتامين سي",
        api_key: "LEAKED_KEY_SHOULD_NOT_APPEAR",
      },
    ],
    media_assets: [
      {
        id: "asset-1",
        entity_type: "product",
        entity_id: "prod-1",
        sku_code: "PR-1045",
        file_name: "sk-sr-pr-1045-01-main.webp",
        storage_path: "products/sk-sr-pr-1045-01-main.webp",
        public_url: "https://example.com/store-media/products/sk-sr-pr-1045-01-main.webp",
      },
    ],
  });

  assert.match(dump.fileName, /^store-backup-\d{4}-\d{2}-\d{2}\.sql$/);
  assert.ok(dump.sql.includes("BEGIN;"));
  assert.ok(dump.sql.includes("COMMIT;"));
  assert.ok(dump.sql.includes("CREATE SEQUENCE IF NOT EXISTS public.product_sku_seq"));
  assert.ok(dump.sql.includes("prevent_sku_code_mutation"));
  assert.ok(dump.sql.includes("SELECT setval('public.product_sku_seq', 1045, true);"));
  assert.equal(dump.maxSkuNumber, 1045);

  // Parent category inserted before child category (self-FK order)
  const rootPos = dump.sql.indexOf("'cat-root'");
  const childPos = dump.sql.indexOf("'cat-child'");
  const prodPos = dump.sql.indexOf("'prod-1'");
  const assetPos = dump.sql.indexOf("'asset-1'");
  assert.ok(rootPos > 0 && rootPos < childPos, "parent category must precede child category");
  assert.ok(childPos < prodPos, "categories must precede products");
  assert.ok(prodPos < assetPos, "products must precede media_assets");

  // Strict exclusion of secrets
  assert.equal(dump.sql.includes("SUPER_SECRET_TOKEN"), false);
  assert.equal(dump.sql.includes("LEAKED_KEY_SHOULD_NOT_APPEAR"), false);
  assert.ok(dump.excludedTables.includes("app_settings"));
});

test("Media manifest CSV includes UTF-8 BOM and neutralizes CSV formula injection", () => {
  assert.equal(escapeSafeCsvCell("=CMD|' /C calc'!A0"), "'=CMD|' /C calc'!A0");
  const csv = generateMediaManifestCsv([
    {
      sku_code: "PR-1001",
      entity_type: "product",
      file_name: "sk-pr-1001-01-main.webp",
      original_filename: "+malicious.jpg",
    },
  ]);
  assert.equal(csv.startsWith("\uFEFF"), true);
  assert.ok(csv.includes("'+malicious.jpg"));
});

// ============================================================================
// 5. Smart Bulk Import (CSV UTF-8 BOM + Pure XLSX + Dry-Run Validation)
// ============================================================================

test("XLSX parser reads zipped OpenXML sheet & Dry-Run catches duplicates, missing category, and SKU lock", () => {
  const sharedStringsXml = `<?xml version="1.0" encoding="UTF-8"?>
<sst xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
  <si><t>id</t></si>
  <si><t>sku_code</t></si>
  <si><t>name</t></si>
  <si><t>price</t></si>
  <si><t>category_code</t></si>
  <si><t>PR-1002</t></si>
  <si><t>كريم مرطب</t></si>
  <si><t>sk</t></si>
</sst>`;
  const sheetXml = `<?xml version="1.0" encoding="UTF-8"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
  <sheetData>
    <row r="1">
      <c r="A1" t="s"><v>0</v></c>
      <c r="B1" t="s"><v>1</v></c>
      <c r="C1" t="s"><v>2</v></c>
      <c r="D1" t="s"><v>3</v></c>
      <c r="E1" t="s"><v>4</v></c>
    </row>
    <row r="2">
      <c r="B2" t="s"><v>5</v></c>
      <c r="C2" t="s"><v>6</v></c>
      <c r="D2"><v>45</v></c>
      <c r="E2" t="s"><v>7</v></c>
    </row>
  </sheetData>
</worksheet>`;

  const xlsxBytes = zipSync({
    "xl/sharedStrings.xml": strToU8(sharedStringsXml),
    "xl/worksheets/sheet1.xml": strToU8(sheetXml),
  });
  const parsed = parseXlsxRows(xlsxBytes);
  assert.equal(parsed.length, 2);
  assert.deepEqual(parsed[1], ["", "PR-1002", "كريم مرطب", "45", "sk"]);
  assert.equal(stripUtf8Bom("\uFEFFمرحبا"), "مرحبا");

  const report = runDryRunBulkImportValidation({
    rawRows: [
      ["id", "sku_code", "name", "description", "price", "discount_price", "cost", "stock", "category_code", "image_url", "status"],
      // Row 2: existing product attempting SKU mutation -> preserved with warning
      ["p-existing", "PR-9999", "سيروم محدث", "وصف", "120", "99", "60", "15", "sk", "", "نشط"],
      // Row 3: valid new product
      ["", "PR-1005", "غسول لطيف", "", "50", "", "30", "10", "sk", "", "نشط"],
      // Row 4: duplicate SKU in same file -> error
      ["", "PR-1005", "منتج مكرر", "", "60", "", "30", "5", "sk", "", "نشط"],
      // Row 5: missing category code + Base64 image -> errors
      ["", "PR-1006", "منتج خطأ", "", "80", "", "40", "5", "zz", "data:image/png;base64,AAA", "نشط"],
    ],
    existingProducts: [
      { id: "p-existing", sku_code: "PR-1001", name: "سيروم قديم", price: 100, category_id: "c-sk" },
    ],
    categories: [{ id: "c-sk", name: "العناية بالبشرة", slug: "skincare", code: "sk" }],
  });

  assert.equal(report.summary.validUpdates, 1);
  assert.equal(report.summary.validCreates, 1);
  assert.equal(report.summary.errorRows, 2);
  assert.equal(report.summary.duplicateSkuCount, 1);
  assert.equal(report.summary.missingCategoryCount, 1);

  const rowUpdate = report.rows[0]!;
  assert.equal(rowUpdate.status, "update");
  assert.equal(rowUpdate.skuCode, "PR-1001");
  assert.equal(rowUpdate.skuMutationBlocked, true);
  assert.equal(report.rows[3]!.errors.length >= 2, true);
});

// ============================================================================
// 6. Sharp WebP 82% Pipeline, Smart Exceptions, Atomic Rollback & Variant Auto-Linking
// ============================================================================

test("Sharp pipeline converts PNG -> WebP 82%, allows sanitized SVG on brand_logo, and blocks SVG on product", async () => {
  const pngBuffer = await sharp({
    create: { width: 1000, height: 1000, channels: 4, background: { r: 212, g: 175, b: 55, alpha: 1 } },
  })
    .png()
    .toBuffer();

  const processed = await processMediaBufferWithSharp({
    bytes: new Uint8Array(pngBuffer),
    originalFilename: "Product Photo.PNG",
    slot: "product",
  });

  assert.equal(DAM_WEBP_QUALITY, 82);
  assert.equal(processed.ext, "webp");
  assert.equal(processed.mimeType, "image/webp");
  assert.equal(processed.convertedToWebp, true);
  assert.equal(processed.widthPx, 1000);
  assert.equal(processed.heightPx, 1000);
  assert.equal(processed.originalExtension, "png");
  assert.equal(processed.dimensionEvaluation.status, "optimal");
  assert.equal(detectMediaFormatFromBytes(processed.bytes), "webp");

  const svgBytes = new TextEncoder().encode(
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 200"><script>bad()</script><rect width="400" height="200"/></svg>',
  );
  const brandSvg = await processMediaBufferWithSharp({
    bytes: svgBytes,
    originalFilename: "cerave.svg",
    slot: "brand_logo",
  });
  assert.equal(brandSvg.ext, "svg");
  assert.equal(brandSvg.convertedToWebp, false);
  assert.equal(new TextDecoder().decode(brandSvg.bytes).includes("<script"), false);

  await assert.rejects(() =>
    processMediaBufferWithSharp({
      bytes: svgBytes,
      originalFilename: "malicious.svg",
      slot: "product",
    }),
  );
});

test("Atomic upload executes storage rollback when DB insert fails and auto-links variant option on success", async () => {
  const pngBuffer = await sharp({
    create: { width: 800, height: 800, channels: 3, background: { r: 180, g: 20, b: 40 } },
  })
    .png()
    .toBuffer();

  // Case A: DB failure -> MUST invoke removeFromStoreMedia rollback
  let rolledBackPath: string | null = null;
  await assert.rejects(
    () =>
      executeAtomicDamUpload(
        {
          uploadToStoreMedia: async (storagePath) =>
            `https://cdn.example.com/storage/v1/object/public/store-media/${storagePath}`,
          removeFromStoreMedia: async (storagePath) => {
            rolledBackPath = storagePath;
          },
          insertMediaAsset: async () => {
            throw new Error("Simulated DB constraint violation");
          },
        },
        {
          bytes: new Uint8Array(pngBuffer),
          originalFilename: "lipstick-red.png",
          entityType: "product",
          entityId: "00000000-0000-4000-8000-000000000001",
          dimensionSlot: "product",
          skuCode: "PR-1001",
          categoryCode: "mk",
          subcategoryCode: "lp",
          sequenceIndex: 2,
        },
      ),
    /Rollback/,
  );
  assert.equal(rolledBackPath, "products/mk-lp-pr-1001-02-red.webp");

  // Case B: Success -> verifies DB record & auto-links variant option "-red"
  let linkedOption: { id: string; storagePath: string } | null = null;
  const confirmation = await executeAtomicDamUpload(
    {
      uploadToStoreMedia: async (storagePath) =>
        `https://cdn.example.com/storage/v1/object/public/store-media/${storagePath}`,
      removeFromStoreMedia: async () => undefined,
      insertMediaAsset: async () => ({
        id: "11111111-1111-4111-8111-111111111111",
        created_at: "2026-12-15T12:00:00.000Z",
      }),
      findProductOptionValues: async () => [
        { id: "opt-pink", name: "وردي" },
        { id: "opt-red", name: "أحمر قرمزي" },
      ],
      linkVariantOptionImage: async (optionValueId, _publicUrl, storagePath) => {
        linkedOption = { id: optionValueId, storagePath };
      },
    },
    {
      bytes: new Uint8Array(pngBuffer),
      originalFilename: "lipstick-red.png",
      entityType: "product",
      entityId: "00000000-0000-4000-8000-000000000001",
      dimensionSlot: "product",
      skuCode: "PR-1001",
      categoryCode: "mk",
      subcategoryCode: "lp",
      sequenceIndex: 2,
    },
  );

  assert.equal(confirmation.mediaAssetVerified, true);
  assert.equal(confirmation.fileName, "mk-lp-pr-1001-02-red.webp");
  assert.equal(confirmation.variantValue, "red");
  assert.equal(confirmation.variantLinkedOptionId, "opt-red");
  assert.deepEqual(linkedOption, {
    id: "opt-red",
    storagePath: "products/mk-lp-pr-1001-02-red.webp",
  });
  assert.ok(GREENFIELD_DAM_MIGRATION_SQL.includes("CREATE TABLE IF NOT EXISTS public.media_assets"));
});
