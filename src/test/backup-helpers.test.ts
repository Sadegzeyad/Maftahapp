import test from "node:test";
import assert from "node:assert/strict";
import {
  buildBackupPayload,
  extractBackupSource,
  filterRestorableInvoices,
  getBackupConflictTarget,
  getImportTiers,
  parseCsvRows,
  runPool,
  splitHalf,
  stripNullishRow,
} from "../lib/backup-helpers";

test("invoice restore preserves existing invoices and skips duplicate order IDs", () => {
  const existing = { id: "old-copy", order_id: "order-1001", total: 5 };
  const first = { id: "new", order_id: "order-1069", total: 100 };
  const result = filterRestorableInvoices([existing, first, { ...first, id: "duplicate" }], new Set(["order-1001"]));
  assert.deepEqual(result.rows, [first]);
  assert.equal(result.skipped, 2);
});

test("runPool respects concurrency limit and preserves result order", async () => {
  let active = 0;
  let peak = 0;
  const items = [10, 20, 30, 40, 50, 60, 70];
  const out = await runPool(items, 3, async (item, idx) => {
    active += 1;
    peak = Math.max(peak, active);
    await new Promise((r) => setTimeout(r, (items.length - idx) * 2));
    active -= 1;
    return item * 2;
  });
  assert.equal(peak <= 3, true);
  assert.deepEqual(out, [20, 40, 60, 80, 100, 120, 140]);
});

test("buildBackupPayload omits duplicate top-level table spread and preserves files", () => {
  const payload = buildBackupPayload(
    { products: [{ id: "1", name: "Test" }] },
    [{ path: "products/a.webp", type: "image/webp", data: "data:..." }],
    "2026-01-01T00:00:00.000Z",
  );
  assert.equal(payload.version, 2);
  assert.equal("products" in payload, false);
  assert.equal(payload.tables.products?.length, 1);
  assert.equal(payload.files.length, 1);
});

test("extractBackupSource parses v2, legacy flat, and product-array backups", () => {
  const v2 = extractBackupSource({
    version: 2,
    tables: { brands: [{ id: "b1" }] },
    files: [{ path: "a.png", type: "image/png", data: "x" }],
  });
  assert.equal(v2.nativeBackup, true);
  assert.equal(v2.tables["brands"]?.length, 1);
  assert.equal(v2.files.length, 1);

  const flat = extractBackupSource({ products: [{ id: "p1" }] });
  assert.equal(flat.nativeBackup, false);
  assert.equal(flat.tables["products"]?.length, 1);

  const arr = extractBackupSource([{ name: "Item" }]);
  assert.equal(arr.nativeBackup, false);
  assert.equal(arr.tables["products"]?.length, 1);
});

test("getImportTiers places parent tables before dependent child tables including commercial tables", () => {
  const tables: string[] = [
    "product_option_values",
    "ad_drafts",
    "products",
    "categories",
    "brands",
    "suppliers",
    "abandoned_carts",
    "profiles",
    "product_options",
    "order_items",
    "orders",
  ];
  const tiers = getImportTiers(tables);
  const indexOf = (t: string) => tiers.findIndex((tier) => tier.includes(t));
  assert.ok(indexOf("brands") < indexOf("products"));
  assert.ok(indexOf("categories") < indexOf("products"));
  assert.ok(indexOf("products") < indexOf("product_options"));
  assert.ok(indexOf("products") < indexOf("ad_drafts"));
  assert.ok(indexOf("product_options") < indexOf("product_option_values"));
  assert.ok(indexOf("orders") < indexOf("order_items"));
  assert.equal(indexOf("suppliers"), 0);
  assert.ok(indexOf("profiles") < indexOf("abandoned_carts"));

  const waTables: string[] = [
    "whatsapp_message_statuses",
    "whatsapp_webhook_events",
    "whatsapp_outbound_attempts",
    "drive_media_operations",
    "app_settings",
  ];
  const waTiers = getImportTiers(waTables);
  const waIndex = (t: string) => waTiers.findIndex((tier) => tier.includes(t));
  assert.ok(waIndex("whatsapp_webhook_events") < waIndex("whatsapp_message_statuses"));
  assert.equal(waIndex("app_settings"), 0);
  assert.equal(waIndex("drive_media_operations"), 0);
});

test("getBackupConflictTarget returns real schema columns for all special tables", () => {
  assert.equal(getBackupConflictTarget("loyalty_checkins"), "account_id,day");
  assert.equal(getBackupConflictTarget("product_categories"), "product_id,category_id");
  assert.equal(getBackupConflictTarget("product_prices"), "product_id,currency_code");
  assert.equal(getBackupConflictTarget("site_settings"), "key");
  assert.equal(getBackupConflictTarget("app_settings"), "key");
  assert.equal(getBackupConflictTarget("currencies"), "code");
  assert.equal(getBackupConflictTarget("whatsapp_webhook_events"), "delivery_id");
  assert.equal(
    getBackupConflictTarget("whatsapp_message_statuses"),
    "delivery_id,message_id,status",
  );
  assert.equal(getBackupConflictTarget("drive_media_operations"), "id");
  assert.equal(getBackupConflictTarget("whatsapp_outbound_attempts"), "id");
  assert.equal(getBackupConflictTarget("suppliers"), "id");
  assert.equal(getBackupConflictTarget("abandoned_carts"), "id");
  assert.equal(getBackupConflictTarget("ad_drafts"), "id");
});

test("stripNullishRow strips null and undefined while preserving falsy primitives", () => {
  assert.deepEqual(
    stripNullishRow({ a: 0, b: false, c: "", d: null, e: undefined }),
    { a: 0, b: false, c: "" },
  );
});

test("splitHalf divides batches cleanly down to size 1", () => {
  assert.deepEqual(splitHalf([1, 2, 3, 4, 5]), [[1, 2, 3], [4, 5]]);
  assert.deepEqual(splitHalf([1, 2]), [[1], [2]]);
});

test("parseCsvRows handles BOM, escaped quotes, and multiline descriptions", () => {
  const csv = `\uFEFFالمعرف,رمز SKU,اسم المنتج,الوصف,السعر\r\n,SKU-1,"سيروم ""الذهب""","السطر الأول\nالسطر الثاني",4500\r\n`;
  const rows = parseCsvRows(csv);
  assert.equal(rows.length, 2);
  assert.equal(rows[1]?.[1], "SKU-1");
  assert.equal(rows[1]?.[2], 'سيروم "الذهب"');
  assert.equal(rows[1]?.[3], "السطر الأول\nالسطر الثاني");
  assert.equal(rows[1]?.[4], "4500");
});
