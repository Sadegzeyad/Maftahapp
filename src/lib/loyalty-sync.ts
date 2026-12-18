export type OrderPointsRpcName = "confirm_order_points" | "cancel_order_points";

const CANCELLED_STATUSES = new Set(["cancelled", "returned"]);

/** Maps an order status to the atomic Postgres loyalty RPC, if applicable. */
export function resolveOrderPointsRpc(status: string): OrderPointsRpcName | null {
  if (status === "completed" || status === "delivered") return "confirm_order_points";
  if (status === "cancelled" || status === "returned") return "cancel_order_points";
  return null;
}

/** Detects missing-function errors (Postgres 42883 / PostgREST PGRST202) before migration 007 runs. */
export function isMissingFunctionError(
  error: { code?: string | null; message?: string | null } | null | undefined,
): boolean {
  if (!error) return false;
  if (error.code === "42883" || error.code === "PGRST202") return true;
  const msg = String(error.message ?? "");
  return (
    msg.includes("Could not find the function") ||
    msg.includes("does not exist") ||
    msg.includes("schema cache")
  );
}

/** Returns true when a status transition triggers the M7 stock restore/re-deduct trigger. */
export function shouldInvalidateProductsOnStatusTransition(
  prevStatus: string,
  nextStatus: string,
): boolean {
  if (prevStatus === nextStatus) return false;
  return CANCELLED_STATUSES.has(prevStatus) !== CANCELLED_STATUSES.has(nextStatus);
}

/** Translates M7/M4 Postgres trigger & FK errors into clear Arabic admin messages. */
export function formatOrderStatusUpdateError(message: string | null | undefined): string {
  const raw = String(message ?? "").trim();
  if (!raw) return "تعذّر تحديث حالة الطلب";

  const outOfStockIdx = raw.indexOf("OUT_OF_STOCK:");
  if (outOfStockIdx !== -1) {
    const productName = raw.slice(outOfStockIdx + "OUT_OF_STOCK:".length).trim();
    return productName
      ? `الكمية غير متوفرة في المخزون لإعادة تفعيل الطلب: ${productName}`
      : "الكمية غير متوفرة في المخزون لإعادة تفعيل الطلب";
  }

  if (raw.includes("invoices_order_id_fkey") || raw.includes("23503")) {
    return "لا يمكن حذف طلب مرتبط بفاتورة — استخدم الأرشفة أو تغيير الحالة إلى ملغي";
  }

  return raw;
}
