import { GREENFIELD_DAM_MIGRATION_SQL, type MediaAssetRecord } from "./schema";

/**
 * الجداول الحساسة المستبعدة كلياً من ملفات النسخ الاحتياطي SQL حمايةً للمفاتيح السرية وبيانات الاعتماد.
 */
export const SQL_EXCLUDED_SECRET_TABLES = new Set<string>([
  "app_settings",
  "whatsapp_webhook_events",
  "whatsapp_outbound_attempts",
  "whatsapp_message_statuses",
  "admin_audit_log",
  "user_roles",
  "permissions",
  "role_permissions",
  "profiles",
]);

/**
 * الأعمدة أو الأنماط المحظور تضمينها في أي تصدير SQL أو CSV حتى لو وُجدت داخل جداول عامة.
 */
const SECRET_COLUMN_PATTERN =
  /(?:secret|api_key|apikey|access_token|refresh_token|private_key|password|passcode|webhook_token|auth_token|service_role)/i;

/**
 * الترتيب الطوبولوجي الصارم حسب المفاتيح الأجنبية (Foreign Keys):
 * الجداول المرجعية أولاً (إعدادات، عملات، ثيمات، ماركات، أقسام) -> المنتجات -> media_assets -> الخيارات والأسعار -> الطلبات والفواتير.
 */
export const SQL_TOPOLOGICAL_TABLE_ORDER = [
  "store_settings",
  "currencies",
  "themes",
  "brands",
  "categories",
  "product_colors",
  "products",
  "media_assets",
  "product_categories",
  "product_prices",
  "product_options",
  "product_option_values",
  "product_reviews",
  "banners",
  "payment_methods",
  "delivery_zones",
  "testimonials",
  "suppliers",
  "discount_coupons",
  "loyalty_settings",
  "loyalty_rewards",
  "orders",
  "order_items",
  "invoices",
  "coupon_redemptions",
  "loyalty_accounts",
  "loyalty_transactions",
  "loyalty_coupons",
  "loyalty_checkins",
] as const;

export type SqlExportTableName = (typeof SQL_TOPOLOGICAL_TABLE_ORDER)[number];

const QUOTE_IDENT_RE = /^[a-z_][a-z0-9_]*$/i;

function quoteIdent(name: string): string {
  if (!QUOTE_IDENT_RE.test(name)) {
    throw new Error(`معرّف SQL غير صالح: ${name}`);
  }
  return `"${name}"`;
}

/** يحوّل قيمة JS إلى قيمة SQL آمنة ومهروبة بالكامل ضد SQL Injection. */
export function escapeSqlLiteral(value: unknown): string {
  if (value === null || value === undefined) return "NULL";
  if (typeof value === "boolean") return value ? "TRUE" : "FALSE";
  if (typeof value === "number") {
    return Number.isFinite(value) ? String(value) : "NULL";
  }
  if (value instanceof Date) {
    return `'${value.toISOString().replace(/'/g, "''")}'::timestamptz`;
  }
  if (Array.isArray(value)) {
    // مصفوفات النصوص (مثل products.images) تُكتب بصيغة JSONB أو TEXT[] متوافقة مع PostgreSQL
    const json = JSON.stringify(value).replace(/'/g, "''");
    return `'${json}'::jsonb`;
  }
  if (typeof value === "object") {
    const json = JSON.stringify(value).replace(/'/g, "''");
    return `'${json}'::jsonb`;
  }
  const str = String(value).replace(/\0/g, "").replace(/'/g, "''");
  return `'${str}'`;
}

/** يرتّب صفوف الأقسام بحيث تأتي الأقسام الرئيسية (parent_id IS NULL) قبل الأقسام الفرعية لاحترام الـ Self-FK. */
function sortHierarchicalRows(rows: Record<string, unknown>[]): Record<string, unknown>[] {
  if (rows.length <= 1) return rows;
  const byId = new Map<string, Record<string, unknown>>();
  for (const r of rows) {
    if (typeof r["id"] === "string") byId.set(r["id"], r);
  }
  const visited = new Set<string>();
  const ordered: Record<string, unknown>[] = [];

  const visit = (row: Record<string, unknown>, stack: Set<string>) => {
    const id = typeof row["id"] === "string" ? row["id"] : "";
    if (id && visited.has(id)) return;
    const parentId = typeof row["parent_id"] === "string" ? row["parent_id"] : null;
    if (parentId && byId.has(parentId) && !visited.has(parentId) && !stack.has(parentId)) {
      stack.add(id);
      visit(byId.get(parentId)!, stack);
      stack.delete(id);
    }
    if (id) visited.add(id);
    ordered.push(row);
  };

  for (const row of rows) visit(row, new Set());
  return ordered;
}

/**
 * يولّد ملف SQL dump كامل ونظيف يتضمن:
 * 1. ترويسة معيارية وكتلة TRANSACTION (`BEGIN;` ... `COMMIT;`)
 * 2. تعريفات البنية الكاملة (`DDL`: Sequences + ENUMs + Triggers + media_assets)
 * 3. أوامر `INSERT` مرتبة طوبولوجياً حسب المفاتيح الأجنبية مع استبعاد تام لكل الجداول والأعمدة السرية
 * 4. مزامنة `setval('public.product_sku_seq', ...)` لضمان استمرار ترقيم `PR-XXXX` بعد الاستعادة
 */
export function generateFullDatabaseSqlDump(
  tablesData: Record<string, Record<string, unknown>[] | undefined>,
  options: {
    storeName?: string;
    exportedAt?: Date;
    includeDdl?: boolean;
  } = {},
): {
  sql: string;
  fileName: string;
  exportedTables: string[];
  excludedTables: string[];
  totalRows: number;
  maxSkuNumber: number;
} {
  const exportedAt = options.exportedAt ?? new Date();
  const dateStamp = exportedAt.toISOString().slice(0, 10);
  const storeName = (options.storeName ?? "مفتاح الجمال").replace(/[\r\n]/g, " ");
  const includeDdl = options.includeDdl !== false;

  const lines: string[] = [
    "-- ============================================================================",
    `-- Full Database SQL Backup — ${storeName}`,
    `-- Exported At (UTC): ${exportedAt.toISOString()}`,
    "-- Format: PostgreSQL Transactional Dump (DDL + Sequences + Triggers + FK-Ordered INSERTs)",
    "-- Security: Secrets, API keys, tokens, and auth credentials are strictly excluded.",
    "-- ============================================================================",
    "",
    "SET client_encoding = 'UTF8';",
    "SET standard_conforming_strings = on;",
    "",
    "BEGIN;",
    "",
  ];

  if (includeDdl) {
    lines.push(GREENFIELD_DAM_MIGRATION_SQL.trim(), "");
  }

  const exportedTables: string[] = [];
  const excludedTables: string[] = [];
  let totalRows = 0;
  let maxSkuNumber = 1000;

  // رصد الجداول المستبعدة التي وردت في المدخلات للتوثيق فقط (دون تصدير أي صف منها)
  for (const tableName of Object.keys(tablesData)) {
    if (SQL_EXCLUDED_SECRET_TABLES.has(tableName)) {
      excludedTables.push(tableName);
    }
  }

  for (const table of SQL_TOPOLOGICAL_TABLE_ORDER) {
    if (SQL_EXCLUDED_SECRET_TABLES.has(table)) continue;
    const rawRows = tablesData[table];
    if (!Array.isArray(rawRows) || rawRows.length === 0) continue;

    const rows = table === "categories" ? sortHierarchicalRows(rawRows) : rawRows;
    exportedTables.push(table);
    lines.push(`-- Table: public.${table} (${rows.length} rows)`);

    for (const row of rows) {
      if (!row || typeof row !== "object") continue;

      // استخراج أعلى رقم SKU لمزامنة product_sku_seq
      if (table === "products") {
        const skuCandidate = String(row["sku_code"] ?? row["sku"] ?? "").toUpperCase();
        const m = /^PR-([0-9]{4,})$/.exec(skuCandidate);
        if (m?.[1]) {
          const n = Number(m[1]);
          if (Number.isFinite(n) && n > maxSkuNumber) maxSkuNumber = n;
        }
      }

      const safeCols = Object.keys(row).filter(
        (col) => QUOTE_IDENT_RE.test(col) && !SECRET_COLUMN_PATTERN.test(col),
      );
      if (safeCols.length === 0) continue;

      const colList = safeCols.map(quoteIdent).join(", ");
      const valList = safeCols.map((c) => escapeSqlLiteral(row[c])).join(", ");
      lines.push(
        `INSERT INTO public.${quoteIdent(table)} (${colList}) VALUES (${valList}) ON CONFLICT DO NOTHING;`,
      );
      totalRows += 1;
    }

    lines.push("");
  }

  // تحديث قيمة تسلسل PR-XXXX بحيث يكمل الترقيم بعد أعلى SKU موجود دون تصادم
  const nextSeqAnchor = Math.max(1001, maxSkuNumber);
  const isCalled = maxSkuNumber >= 1001 ? "true" : "false";
  lines.push(
    "-- Sync product_sku_seq to prevent SKU collisions after restore",
    `SELECT setval('public.product_sku_seq', ${nextSeqAnchor}, ${isCalled});`,
    "",
    "COMMIT;",
    "",
  );

  return {
    sql: lines.join("\n"),
    fileName: `store-backup-${dateStamp}.sql`,
    exportedTables,
    excludedTables,
    totalRows,
    maxSkuNumber: Math.max(1000, maxSkuNumber),
  };
}

/**
 * يحمي خلايا CSV من هجمات CSV Formula Injection (`=`, `+`, `-`, `@`) ويهرب علامات التنصيص.
 */
export function escapeSafeCsvCell(value: unknown): string {
  if (value === null || value === undefined) return "";
  let str = String(value);
  if (/^[=+\-@\t\r]/.test(str)) {
    str = `'${str}`;
  }
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export const MEDIA_MANIFEST_CSV_HEADERS = [
  "sku_code",
  "entity_type",
  "entity_id",
  "file_name",
  "storage_path",
  "public_url",
  "original_filename",
  "original_extension",
  "mime_type",
  "width_px",
  "height_px",
  "file_size_bytes",
  "variant_type",
  "variant_value",
  "sort_order",
  "is_main",
  "is_verified",
  "created_at",
] as const;

/**
 * يولّد ملف `manifest.csv` بترميز `UTF-8 BOM` (\uFEFF) المدمج داخل أرشيف الصور `store-media-backup-YYYY-MM-DD.zip`.
 */
export function generateMediaManifestCsv(assets: ReadonlyArray<Partial<MediaAssetRecord>>): string {
  const headerLine = MEDIA_MANIFEST_CSV_HEADERS.join(",");
  const bodyLines = assets.map((asset) =>
    MEDIA_MANIFEST_CSV_HEADERS.map((col) => escapeSafeCsvCell(asset[col])).join(","),
  );
  return `\uFEFF${[headerLine, ...bodyLines].join("\r\n")}\r\n`;
}
