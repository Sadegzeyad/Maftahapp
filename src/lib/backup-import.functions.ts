import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { BACKUP_TABLES, IMPORT_BLOCKED_TABLES as BLOCKED_TABLES } from "./backup";
import { filterRestorableInvoices, splitHalf } from "./backup-helpers";

/** جداول الصلاحيات والسجلات الحساسة لا تُستورد من المسار العام. */
const IMPORTABLE = new Set<string>(BACKUP_TABLES.filter((t) => !BLOCKED_TABLES.has(t)));
const COLUMN_RE = /^[a-z_][a-z0-9_]{0,62}$/;
const PROTECTED_COLS = new Set(["role", "is_admin"]);

/** ذاكرة مؤقتة قصيرة العمر لأعمدة الجداول لتجنب تكرار استعلام information_schema لكل دفعة. */
const TABLE_COLS_CACHE = new Map<string, { cols: Set<string>; expiresAt: number }>();

type Row = Record<string, unknown>;

const FK_MAP: Record<string, { col: string; ref: string }[]> = {
  products: [
    { col: "category_id", ref: "categories" },
    { col: "brand_id", ref: "brands" },
  ],
  categories: [{ col: "parent_id", ref: "categories" }],
  banners: [{ col: "category_id", ref: "categories" }],
  product_option_values: [{ col: "color_id", ref: "product_colors" }],
  ad_drafts: [{ col: "product_id", ref: "products" }],
};
const REQUIRED_FK: Record<string, { col: string; ref: string }[]> = {
  product_categories: [
    { col: "product_id", ref: "products" },
    { col: "category_id", ref: "categories" },
  ],
  product_prices: [{ col: "product_id", ref: "products" }],
  product_options: [{ col: "product_id", ref: "products" }],
  product_option_values: [
    { col: "product_id", ref: "products" },
    { col: "option_id", ref: "product_options" },
  ],
  order_items: [{ col: "order_id", ref: "orders" }],
};
const UNIQUE_TEXT: Record<string, string[]> = {
  products: ["slug", "sku"],
  categories: ["slug"],
  brands: ["slug"],
};

/** استيراد دفعة سجلات مباشرة على الخادم (للمدير فقط) مع تقسيم ثنائي عند الفشل. */
export const importTableRows = createServerFn({ method: "POST" })
  .inputValidator((d: unknown) =>
    z
      .object({
        table: z.string().min(1).max(64).regex(/^[a-z_]+$/),
        onConflict: z.string().min(1).max(100),
        rows: z.array(z.record(z.string(), z.unknown())).max(1000),
      })
      .parse(d),
  )
  .handler(async ({ data }) => {
    const { requireAdminCaller } = await import("./caller.server");
    await requireAdminCaller();
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const db = supabaseAdmin as unknown as {
      from: (t: string) => {
        select: (cols: string) => {
          in: (col: string, vals: string[]) => Promise<{ data: unknown[] | null }>;
        };
      };
    };
    const rpcClient = supabaseAdmin as unknown as {
      rpc: (
        f: string,
        a: unknown,
      ) => Promise<{ data: unknown; error: { message: string } | null }>;
    };

    const { table, onConflict } = data;
    if (!IMPORTABLE.has(table)) throw new Error(`الجدول ${table} غير مسموح باستيراده`);
    // أي عمود باسم غير صالح يرفض الدفعة كاملة؛ والأعمدة غير الموجودة تُصفّى بقائمة السماح
    for (const r of data.rows) {
      for (const k of Object.keys(r)) {
        if (!COLUMN_RE.test(k)) throw new Error(`عمود غير صالح: ${k}`);
      }
    }

    const now = Date.now();
    let allowed = TABLE_COLS_CACHE.get(table);
    if (!allowed || allowed.expiresAt < now) {
      const { data: colRows, error: colErr } = await rpcClient.rpc("import_table_columns", {
        _table: table,
      });
      const list = Array.isArray(colRows) ? (colRows as { column_name: string }[]) : [];
      if (colErr || list.length === 0) throw new Error("تعذر التحقق من أعمدة الجدول");
      allowed = {
        cols: new Set(list.map((c) => c.column_name).filter((c) => !PROTECTED_COLS.has(c))),
        expiresAt: now + 60_000,
      };
      TABLE_COLS_CACHE.set(table, allowed);
    }

    const allowedCols = allowed.cols;
    for (const c of onConflict.split(",").map((x) => x.trim())) {
      if (!allowedCols.has(c)) throw new Error(`عمود تعارض غير مسموح: ${c}`);
    }

    let rows: Row[] = data.rows.map((r) =>
      Object.fromEntries(Object.entries(r).filter(([k]) => allowedCols.has(k))),
    );
    let healed = 0;
    let failed = 0;
    let skipped = 0;
    if (table === "invoices") {
      const orderIds = [...new Set(rows.map((row) => row["order_id"]).filter((id): id is string => typeof id === "string"))];
      const existing = new Set<string>();
      for (let i = 0; i < orderIds.length; i += 300) {
        const { data: invoices, error } = await supabaseAdmin.from("invoices").select("order_id").in("order_id", orderIds.slice(i, i + 300));
        if (error) throw new Error("تعذر فحص الفواتير الحالية؛ أُوقفت الاستعادة لحمايتها");
        for (const invoice of invoices ?? []) existing.add(invoice.order_id);
      }
      const filtered = filterRestorableInvoices(rows, existing);
      rows = filtered.rows;
      skipped = filtered.skipped;
    }

    const existingIds = async (ref: string, ids: string[]) => {
      const set = new Set<string>();
      const slices: string[][] = [];
      for (let i = 0; i < ids.length; i += 300) slices.push(ids.slice(i, i + 300));
      const results = await Promise.all(
        slices.map((s) => db.from(ref).select("id").in("id", s)),
      );
      for (const res of results) {
        for (const x of ((res?.data ?? []) as { id: string }[])) set.add(x.id);
      }
      return set;
    };
    const idsOf = (col: string) =>
      [...new Set(rows.map((r) => r[col]).filter((v): v is string => typeof v === "string"))];

    // ربط أجنبي اختياري مفقود → null (بالتوازي)
    const optionalFks = FK_MAP[table] ?? [];
    if (optionalFks.length > 0) {
      await Promise.all(
        optionalFks.map(async ({ col, ref }) => {
          const ids = idsOf(col);
          if (!ids.length) return;
          const ok = await existingIds(ref, ids);
          if (ref === table) for (const r of rows) if (typeof r["id"] === "string") ok.add(r["id"]);
          for (const r of rows) {
            const v = r[col];
            if (typeof v === "string" && !ok.has(v)) {
              r[col] = null;
              healed++;
            }
          }
        }),
      );
    }

    // ربط أجنبي إلزامي مفقود → استبعاد السجل (بالتوازي)
    const requiredFks = REQUIRED_FK[table] ?? [];
    if (requiredFks.length > 0) {
      const resolvedSets = await Promise.all(
        requiredFks.map(async ({ col, ref }) => {
          const ids = idsOf(col);
          if (!ids.length) return { col, ok: null as Set<string> | null };
          return { col, ok: await existingIds(ref, ids) };
        }),
      );
      for (const { col, ok } of resolvedSets) {
        if (!ok) continue;
        const before = rows.length;
        rows = rows.filter((r) => typeof r[col] !== "string" || ok.has(r[col] as string));
        failed += before - rows.length;
      }
    }

    // تكرار slug/sku داخل الدفعة ومع سجلات أخرى في القاعدة
    for (const col of UNIQUE_TEXT[table] ?? []) {
      const seen = new Set<string>();
      for (const r of rows) {
        const v = r[col];
        if (typeof v !== "string" || !v) continue;
        if (seen.has(v)) {
          r[col] = col === "sku" ? null : `${v}-${Math.random().toString(36).slice(2, 6)}`;
          healed++;
        } else seen.add(v);
      }
      const vals = [...seen];
      const slices: string[][] = [];
      for (let i = 0; i < vals.length; i += 300) slices.push(vals.slice(i, i + 300));
      const lookups = await Promise.all(
        slices.map((s) => db.from(table).select(`id, ${col}`).in(col, s)),
      );
      const owner = new Map<string, string>();
      for (const res of lookups) {
        for (const x of ((res?.data ?? []) as Row[])) owner.set(String(x[col]), String(x["id"]));
      }
      for (const r of rows) {
        const v = r[col];
        if (typeof v === "string" && owner.has(v) && owner.get(v) !== r["id"]) {
          r[col] = col === "sku" ? null : `${v}-${Math.random().toString(36).slice(2, 6)}`;
          healed++;
        }
      }
    }

    // دفعة ذرية مع تقسيم ثنائي تلقائي عند الفشل لعزل السجل التالف وإنقاذ بقية الدفعة
    const errors: string[] = [];
    let inserted = 0;

    async function commitBatch(batch: Row[]): Promise<void> {
      if (batch.length === 0) return;
      const { data: n, error } = await rpcClient.rpc("import_rows_tx", {
        _table: table,
        _rows: batch,
        _on_conflict: onConflict,
      });
      if (!error) {
        inserted += Number(n ?? batch.length);
        return;
      }
      if (batch.length === 1) {
        failed += 1;
        if (errors.length < 10) errors.push(error.message);
        return;
      }
      const [left, right] = splitHalf(batch);
      await commitBatch(left);
      await commitBatch(right);
    }

    if (rows.length) {
      await commitBatch(rows);
    }
    return { inserted, healed, failed, skipped, errors };
  });
