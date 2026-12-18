import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

const root = process.cwd();

test("docs/database/schema.sql covers every live table from supabase types.ts", () => {
  const typesSrc = fs.readFileSync(path.join(root, "src/integrations/supabase/types.ts"), "utf8");
  const liveTables = [...typesSrc.matchAll(/^ {6}([a-zA-Z0-9_]+): \{\n {8}Row: \{/gm)].map(
    (m) => m[1] as string,
  );

  assert.equal(liveTables.length, 47);

  const schemaSql = fs.readFileSync(path.join(root, "docs/database/schema.sql"), "utf8");
  for (const table of liveTables) {
    assert.ok(
      new RegExp(`CREATE TABLE public\\.${table}\\b`).test(schemaSql),
      `Missing table public.${table} in docs/database/schema.sql`,
    );
  }

  assert.match(schemaSql, /CREATE TYPE public\.app_role AS ENUM/);
  assert.match(schemaSql, /CREATE TYPE public\.order_status AS ENUM/);
  assert.match(schemaSql, /dashboard_stats\(p_days integer DEFAULT 30\)/);
  assert.match(schemaSql, /\[INACTIVE-OPTIONAL\]/);
});

test("SQL migration scripts use commission_percent safely and never reference commission_rate", () => {
  const updateSql = fs.readFileSync(
    path.join(root, "docs/database/updates/001_p0_p1_integrity_and_security.sql"),
    "utf8",
  );
  const legacyP0Sql = fs.readFileSync(
    path.join(root, "docs/p0-security-rls-migration.sql"),
    "utf8",
  );

  for (const [name, sql] of [
    ["001_p0_p1_integrity_and_security.sql", updateSql],
    ["p0-security-rls-migration.sql", legacyP0Sql],
  ] as const) {
    assert.equal(
      /\bcommission_rate\b/.test(sql),
      false,
      `${name} must not reference non-existent column commission_rate`,
    );
    assert.match(sql, /NEW\.commission_percent IS DISTINCT FROM \(CASE WHEN TG_OP = 'UPDATE'/);
    assert.match(sql, /\bBEGIN;/);
    assert.match(sql, /\bCOMMIT;/);
  }
});

test("001_p0_p1_integrity_and_security.sql includes all P0 & P1 fixes and RPC", () => {
  const updateSql = fs.readFileSync(
    path.join(root, "docs/database/updates/001_p0_p1_integrity_and_security.sql"),
    "utf8",
  );

  const requiredMarkers = [
    "product_categories_category_id_fkey",
    "ON DELETE CASCADE",
    "order_items_product_id_fkey",
    "affiliate_earnings_influencer_id_fkey",
    "coupon_redemptions_coupon_id_fkey",
    "ON DELETE RESTRICT",
    "CREATE OR REPLACE FUNCTION public.dashboard_stats(p_days integer DEFAULT 30)",
    "orders_user_id_fkey",
    "order_items_option_value_id_fkey",
    "ad_drafts_product_id_fkey",
    "invoices_order_id_uidx",
    "products_price_non_negative_chk",
    "order_items_quantity_positive_chk",
  ];

  for (const marker of requiredMarkers) {
    assert.ok(
      updateSql.includes(marker),
      `Expected marker "${marker}" in 001_p0_p1_integrity_and_security.sql`,
    );
  }
});

test("database reference guide and future update template exist", () => {
  const readme = fs.readFileSync(path.join(root, "docs/database/README.md"), "utf8");
  const template = fs.readFileSync(
    path.join(root, "docs/database/updates/TEMPLATE_future_update.sql"),
    "utf8",
  );
  assert.match(readme, /CHANGELOG/);
  assert.match(readme, /TEMPLATE_future_update\.sql/);
  assert.match(template, /BEGIN;/);
  assert.match(template, /COMMIT;/);
});
