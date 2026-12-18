export type StoredFile = { path: string; type: string; data: string };

/** Keep the current invoice, and only import one invoice per missing order. */
export function filterRestorableInvoices(
  rows: Record<string, unknown>[],
  existingOrderIds: ReadonlySet<string>,
): { rows: Record<string, unknown>[]; skipped: number } {
  const seen = new Set(existingOrderIds);
  const kept = rows.filter((row) => {
    const orderId = row["order_id"];
    if (typeof orderId !== "string") return true; // Let validation report malformed rows.
    if (seen.has(orderId)) return false;
    seen.add(orderId);
    return true;
  });
  return { rows: kept, skipped: rows.length - kept.length };
}

export type BackupPayload<TTable extends string = string> = {
  version: number;
  exported_at: string;
  tables: Partial<Record<TTable, Record<string, unknown>[]>>;
  files: StoredFile[];
};

/**
 * ينفّذ المهام بتوازي مضبوط السقف (Bounded Concurrency Pool) مع الحفاظ على ترتيب النتائج.
 */
export async function runPool<T, R>(
  items: readonly T[],
  concurrency: number,
  worker: (item: T, index: number) => Promise<R>,
): Promise<R[]> {
  if (items.length === 0) return [];
  const limit = Math.max(1, Math.min(Math.floor(concurrency) || 1, items.length));
  const results = new Array<R>(items.length);
  let cursor = 0;

  async function next() {
    while (true) {
      const idx = cursor;
      cursor += 1;
      if (idx >= items.length) return;
      results[idx] = await worker(items[idx] as T, idx);
    }
  }

  await Promise.all(Array.from({ length: limit }, () => next()));
  return results;
}

/** يزيل الحقول الفارغة لتقليص حجم ملف النسخة الاحتياطية وتسريع التصدير. */
export function stripNullishRow(row: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(row)) {
    if (v !== null && v !== undefined) out[k] = v;
  }
  return out;
}

/**
 * يبني حمولة النسخة الاحتياطية الإصدار 2 بدون تكرار الجداول في الجذر،
 * مما يخفض حجم JSON وزمن التحليل والذاكرة إلى النصف تقريباً.
 */
export function buildBackupPayload<TTable extends string = string>(
  tables: Partial<Record<TTable, Record<string, unknown>[]>>,
  files: StoredFile[],
  exportedAt = new Date().toISOString(),
): BackupPayload<TTable> {
  return {
    version: 2,
    exported_at: exportedAt,
    tables,
    files,
  };
}

/** يستخرج الجداول والملفات بمرونة من كافة صيغ النسخ الاحتياطية القديمة والجديدة. */
export function extractBackupSource(rawData: unknown): {
  tables: Record<string, Record<string, unknown>[]>;
  files: StoredFile[];
  nativeBackup: boolean;
} {
  let tables: Record<string, Record<string, unknown>[]> = {};
  let files: StoredFile[] = [];
  let nativeBackup = false;

  if (Array.isArray(rawData)) {
    tables = { products: rawData as Record<string, unknown>[] };
  } else if (rawData && typeof rawData === "object") {
    const obj = rawData as Record<string, unknown>;
    if (obj["tables"] && typeof obj["tables"] === "object" && !Array.isArray(obj["tables"])) {
      nativeBackup = typeof obj["version"] === "number";
      tables = obj["tables"] as Record<string, Record<string, unknown>[]>;
      files = Array.isArray(obj["files"]) ? (obj["files"] as StoredFile[]) : [];
    } else {
      tables = obj as Record<string, Record<string, unknown>[]>;
      files = Array.isArray(obj["files"]) ? (obj["files"] as StoredFile[]) : [];
    }
  }

  return { tables, files, nativeBackup };
}

/** طبقات الاعتمادية حسب المفاتيح الأجنبية: كل طبقة تُستورد جداولها بالتوازي بعد انتهاء الطبقة السابقة. */
const IMPORT_TIER_LEVELS: readonly (readonly string[])[] = [
  // Tier 0: جداول مستقلة لا تعتمد على جداول أخرى
  [
    "store_settings",
    "site_settings",
    "app_settings",
    "currencies",
    "themes",
    "brands",
    "product_colors",
    "payment_methods",
    "delivery_zones",
    "testimonials",
    "permissions",
    "discount_coupons",
    "loyalty_settings",
    "influencers",
    "suppliers",
    "page_views",
    "drive_media_operations",
    "whatsapp_outbound_attempts",
    "whatsapp_webhook_events",
  ],
  // Tier 1: تعتمد على نفسها أو مرجعيات أساسية مستقلة من Tier 0
  [
    "categories",
    "profiles",
    "loyalty_rewards",
    "loyalty_accounts",
    "whatsapp_message_statuses",
  ],
  // Tier 2: تعتمد على Tier 0 / Tier 1
  [
    "products",
    "banners",
    "user_roles",
    "role_permissions",
    "orders",
    "abandoned_carts",
    "admin_audit_log",
    "affiliate_earnings",
    "affiliate_withdrawals",
    "developer_commissions",
  ],
  // Tier 3: جداول مرتبطة بالمنتجات أو الطلبات أو الحسابات
  [
    "product_categories",
    "product_prices",
    "product_options",
    "product_reviews",
    "ad_drafts",
    "order_items",
    "invoices",
    "whatsapp_messages",
    "coupon_redemptions",
    "loyalty_transactions",
    "loyalty_coupons",
    "loyalty_checkins",
  ],
  // Tier 4: أعمق جدول فرعي (يعتمد على product_options و product_colors و products)
  ["product_option_values"],
];

/** مصدر حقيقة موحّد لأعمدة التعارض (ON CONFLICT) مطابق للقيود الفريدة الفعلية في قاعدة البيانات. */
export function getBackupConflictTarget(table: string): string {
  switch (table) {
    case "product_categories":
      return "product_id,category_id";
    case "product_prices":
      return "product_id,currency_code";
    case "site_settings":
    case "app_settings":
      return "key";
    case "currencies":
      return "code";
    case "loyalty_checkins":
      return "account_id,day";
    case "whatsapp_webhook_events":
      return "delivery_id";
    case "whatsapp_message_statuses":
      return "delivery_id,message_id,status";
    default:
      return "id";
  }
}

export function getImportTiers<T extends string>(selected: readonly T[]): T[][] {
  const remaining = new Set<T>(selected);
  const tiers: T[][] = [];

  for (const level of IMPORT_TIER_LEVELS) {
    const tier: T[] = [];
    for (const table of level) {
      if (remaining.has(table as T)) {
        tier.push(table as T);
        remaining.delete(table as T);
      }
    }
    if (tier.length > 0) tiers.push(tier);
  }

  if (remaining.size > 0) {
    tiers.push([...remaining]);
  }

  return tiers;
}

/** تقسيم ثنائي لمصفوفة عند فشل دفعة كاملة لعزل السجل التالف وإنقاذ البقية. */
export function splitHalf<T>(items: readonly T[]): [T[], T[]] {
  const mid = Math.ceil(items.length / 2);
  return [items.slice(0, mid), items.slice(mid)];
}

/** تحليل نص CSV متوافق مع RFC 4180 (يدعم الاقتباسات المزدوجة والأسطر المتعددة داخل الخلايا). */
export function parseCsvRows(raw: string): string[][] {
  const text = raw.replace(/^\uFEFF/, "").replace(/\r\n/g, "\n").replace(/\r/g, "\n");
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let inQuotes = false;

  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i] as string;
    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i += 1;
        } else {
          inQuotes = false;
        }
      } else {
        field += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ",") {
      row.push(field.trim());
      field = "";
    } else if (ch === "\n") {
      row.push(field.trim());
      if (row.some((cell) => cell.length > 0)) {
        rows.push(row);
      }
      row = [];
      field = "";
    } else {
      field += ch;
    }
  }

  row.push(field.trim());
  if (row.some((cell) => cell.length > 0)) {
    rows.push(row);
  }

  return rows;
}
