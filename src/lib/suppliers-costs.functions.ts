import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireAdminCaller } from "@/lib/caller.server";
import { recordAdminAudit } from "@/lib/admin/audit.server";
import { normalizeSupabaseRuntimeEnv } from "@/lib/supabase-runtime.server";

export const PRODUCT_COSTS_SECRET_KEY = "admin_product_costs_secret";
export const LEGACY_PRODUCT_COSTS_KEY = "admin_product_costs_map";
const SECRETS_GROUP = "secrets";

const productCostEntrySchema = z.object({
  product_id: z.string().trim().min(1).max(120),
  cost_price: z.number().finite().min(0).max(1_000_000_000),
  supplier_id: z.string().trim().max(120).optional(),
  supplier_name: z.string().trim().max(200).optional(),
  updated_at: z.string().trim().max(80).optional(),
});

const productCostsMapSchema = z.record(z.string().trim().min(1).max(120), productCostEntrySchema);

export type ProductCostRecord = z.infer<typeof productCostEntrySchema>;

/** Reads supplier product costs strictly on the server for verified admins (never exposed to anon). */
export const getProductCostsServer = createServerFn({ method: "GET" }).handler(
  async (): Promise<Record<string, ProductCostRecord>> => {
    await requireAdminCaller();
    normalizeSupabaseRuntimeEnv();
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    const { data: rows, error } = await supabaseAdmin
      .from("site_settings")
      .select("key, value")
      .in("key", [PRODUCT_COSTS_SECRET_KEY, LEGACY_PRODUCT_COSTS_KEY]);

    if (error || !rows?.length) return {};

    const secretRow = rows.find((r) => r.key === PRODUCT_COSTS_SECRET_KEY);
    const legacyRow = rows.find((r) => r.key === LEGACY_PRODUCT_COSTS_KEY);
    const raw = secretRow?.value || legacyRow?.value;
    if (!raw) return {};

    try {
      const parsed = productCostsMapSchema.safeParse(JSON.parse(raw));
      return parsed.success ? parsed.data : {};
    } catch {
      return {};
    }
  },
);

/**
 * Persists supplier product costs under `group = "secrets"` (blocked from `anon` by RLS)
 * and removes any legacy exposed `admin_product_costs_map` row.
 */
export const saveProductCostsServer = createServerFn({ method: "POST" })
  .inputValidator((input: unknown) => productCostsMapSchema.parse(input))
  .handler(async ({ data }): Promise<{ ok: true }> => {
    const caller = await requireAdminCaller();
    normalizeSupabaseRuntimeEnv();
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    const json = JSON.stringify(data);
    const now = new Date().toISOString();

    const { data: existing, error: readErr } = await supabaseAdmin
      .from("site_settings")
      .select("id")
      .eq("key", PRODUCT_COSTS_SECRET_KEY)
      .maybeSingle();
    if (readErr) throw new Error(readErr.message);

    const saveRes = existing?.id
      ? await supabaseAdmin
          .from("site_settings")
          .update({ value: json, group: SECRETS_GROUP, updated_at: now })
          .eq("id", existing.id)
      : await supabaseAdmin.from("site_settings").insert({
          key: PRODUCT_COSTS_SECRET_KEY,
          value: json,
          group: SECRETS_GROUP,
          description: "أسعار التكلفة السرية وربط المنتجات بالموردين",
        });

    if (saveRes.error) throw new Error(saveRes.error.message);

    // Scrub legacy public-group row if it still exists
    await supabaseAdmin
      .from("site_settings")
      .delete()
      .eq("key", LEGACY_PRODUCT_COSTS_KEY);

    void recordAdminAudit({
      actorId: caller.userId,
      actorEmail: caller.phone || null,
      action: "product_costs_updated",
      targetTable: "site_settings",
      targetId: PRODUCT_COSTS_SECRET_KEY,
      details: { productsCount: Object.keys(data).length },
    });

    return { ok: true };
  });
