import { describe, expect, it } from "vitest";
import {
  ORDER_STATUS_META,
  PAYMENT_STATUS_META,
  getOrderStatusMeta,
  getPaymentStatusMeta,
  type UnifiedOrderStatus,
} from "@/lib/order-status";
import { paymentStatusLabels, statusColor, statusLabels, statusOrder } from "@/lib/admin";

const ALL_STATUSES: UnifiedOrderStatus[] = [
  "new",
  "reviewing",
  "confirmed",
  "processing",
  "ready",
  "shipped",
  "delivered",
  "completed",
  "cancelled",
  "returned",
  "no_contact",
  "on_hold",
];

describe("order-status unified semantic registry", () => {
  it("defines complete metadata for every order status", () => {
    expect(Object.keys(ORDER_STATUS_META).sort()).toEqual([...ALL_STATUSES].sort());
    for (const key of ALL_STATUSES) {
      const meta = ORDER_STATUS_META[key];
      expect(meta.key).toBe(key);
      expect(meta.label.trim().length).toBeGreaterThan(0);
      expect(meta.customerLabel.trim().length).toBeGreaterThan(0);
      expect(meta.statusText.trim().length).toBeGreaterThan(0);
      expect(meta.eta.trim().length).toBeGreaterThan(0);
      expect(["preparing", "transit", "delivered", "cancelled"]).toContain(meta.stage);
      expect(meta.badgeClass).toContain("border");
      expect(meta.dotClass.length).toBeGreaterThan(0);
    }
  });

  it("maps tracking stages accurately across lifecycle milestones", () => {
    expect(getOrderStatusMeta("new").stage).toBe("preparing");
    expect(getOrderStatusMeta("processing").stage).toBe("preparing");
    expect(getOrderStatusMeta("shipped").stage).toBe("transit");
    expect(getOrderStatusMeta("delivered").stage).toBe("delivered");
    expect(getOrderStatusMeta("completed").stage).toBe("delivered");
    expect(getOrderStatusMeta("cancelled").stage).toBe("cancelled");
    expect(getOrderStatusMeta("returned").stage).toBe("cancelled");
  });

  it("falls back safely when status or payment status is null, undefined, or unknown", () => {
    const emptyStatus = getOrderStatusMeta(null);
    expect(emptyStatus.key).toBe("new");
    expect(emptyStatus.stage).toBe("preparing");
    expect(emptyStatus.label).toBe("قيد المراجعة");

    const customStatus = getOrderStatusMeta("custom_stage");
    expect(customStatus.label).toBe("custom_stage");
    expect(customStatus.customerLabel).toBe("custom_stage");
    expect(customStatus.badgeClass).toContain("border");

    expect(getPaymentStatusMeta(null)).toEqual(PAYMENT_STATUS_META["unpaid"]);
    expect(getPaymentStatusMeta(undefined)).toEqual(PAYMENT_STATUS_META["unpaid"]);
    expect(getPaymentStatusMeta("unknown_pay").label).toBe("unknown_pay");
  });

  it("keeps admin order labels, order list, and status badge classes synchronized", () => {
    expect(statusOrder).toEqual(ALL_STATUSES);
    for (const status of ALL_STATUSES) {
      expect(statusLabels[status]).toBe(ORDER_STATUS_META[status].label);
      expect(statusColor[status]).toBe(ORDER_STATUS_META[status].badgeClass);
    }
    for (const [key, label] of Object.entries(paymentStatusLabels)) {
      expect(label).toBe(PAYMENT_STATUS_META[key]?.label);
    }
  });
});
