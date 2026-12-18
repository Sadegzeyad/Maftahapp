import type { SupabaseClient } from "@supabase/supabase-js";
import { recordAdminAudit } from "./admin/audit.server";

type AdminClient = typeof import("@/integrations/supabase/client.server").supabaseAdmin;

export type OrderCommissionStatusResult = {
  ok: boolean;
  status: "settled" | "reversed" | "noop" | "no_cost_data" | "not_found";
  amountCents?: number;
  reversedAmountCents?: number;
  settledItemsCount?: number;
  message?: string;
};

/** مستويات المؤثرين حسب إجمالي المبيعات المسوّاة السابقة. */
export const INFLUENCER_TIERS = [
  { minSales: 300000, percent: 15, label: "المستوى 3" },
  { minSales: 100000, percent: 12, label: "المستوى 2" },
  { minSales: 0, percent: 10, label: "المستوى 1" },
];

export function tierPercentFor(totalSales: number, basePercent: number) {
  const tier = INFLUENCER_TIERS.find((t) => totalSales >= t.minSales) ?? INFLUENCER_TIERS[INFLUENCER_TIERS.length - 1]!;
  return Math.max(basePercent, tier.percent);
}

/** تسوية أرباح المؤثر ذرياً عند التسليم: pending → settled + إضافة للرصيد (لا تتكرر). */
export async function settleOrderCommissions(
  db: AdminClient | SupabaseClient,
  orderId: string,
): Promise<OrderCommissionStatusResult> {
  const { data, error } = await (db as any).rpc("settle_influencer_order", { _order: orderId });
  if (error) return { ok: false, status: "noop", message: error.message };
  const amount = Number(data ?? 0);
  if (amount > 0) {
    void recordAdminAudit({
      action: "commission_settled",
      targetTable: "affiliate_earnings",
      targetId: orderId,
      details: { amount },
    });
  }
  return { ok: true, status: amount > 0 ? "settled" : "noop", amountCents: amount };
}

/** عكس العمولة كلياً، أو جزئياً بنسبة قيمة الصنف المسترجع فقط. */
export async function reverseOrderCommissions(
  db: AdminClient | SupabaseClient,
  orderId: string,
  targetItemId?: string | null,
): Promise<OrderCommissionStatusResult> {
  const client = db as any;
  let fraction = 1;
  if (targetItemId) {
    const { data: item } = await client
      .from("order_items")
      .select("price, quantity")
      .eq("id", targetItemId)
      .eq("order_id", orderId)
      .maybeSingle();
    if (!item) return { ok: false, status: "not_found", message: "الصنف غير موجود" };
    const { data: earn } = await client
      .from("affiliate_earnings")
      .select("order_total")
      .eq("order_id", orderId)
      .limit(1)
      .maybeSingle();
    const base = Number(earn?.order_total ?? 0);
    if (base <= 0) return { ok: true, status: "noop" };
    fraction = (Number(item.price) * Number(item.quantity || 1)) / base;
  }
  const { data, error } = await client.rpc("reverse_influencer_order", {
    _order: orderId,
    _fraction: fraction,
  });
  if (error) return { ok: false, status: "noop", message: error.message };
  const amount = Number(data ?? 0);
  void recordAdminAudit({
    action: targetItemId ? "commission_item_reversed" : "commission_reversed",
    targetTable: "affiliate_earnings",
    targetId: orderId,
    details: { amount, targetItemId: targetItemId ?? null },
  });
  return { ok: true, status: "reversed", reversedAmountCents: amount };
}

export async function syncOrderCommissionStatus(
  db: AdminClient | SupabaseClient,
  orderId: string,
  newStatus: string,
): Promise<OrderCommissionStatusResult> {
  const s = (newStatus || "").trim().toLowerCase();
  if (["completed", "delivered"].includes(s)) return settleOrderCommissions(db, orderId);
  if (["cancelled", "refunded", "returned"].includes(s)) return reverseOrderCommissions(db, orderId);
  return { ok: true, status: "noop" };
}
