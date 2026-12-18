import test from "node:test";
import assert from "node:assert/strict";
import {
  formatOrderStatusUpdateError,
  isMissingFunctionError,
  resolveOrderPointsRpc,
  shouldInvalidateProductsOnStatusTransition,
} from "../lib/loyalty-sync";

test("resolveOrderPointsRpc maps completed/delivered and cancelled/returned statuses", () => {
  assert.equal(resolveOrderPointsRpc("completed"), "confirm_order_points");
  assert.equal(resolveOrderPointsRpc("delivered"), "confirm_order_points");
  assert.equal(resolveOrderPointsRpc("cancelled"), "cancel_order_points");
  assert.equal(resolveOrderPointsRpc("returned"), "cancel_order_points");
  assert.equal(resolveOrderPointsRpc("processing"), null);
  assert.equal(resolveOrderPointsRpc("new"), null);
});

test("isMissingFunctionError detects Postgres 42883 and PostgREST PGRST202", () => {
  assert.equal(isMissingFunctionError({ code: "42883", message: "function does not exist" }), true);
  assert.equal(
    isMissingFunctionError({ code: "PGRST202", message: "Could not find the function" }),
    true,
  );
  assert.equal(isMissingFunctionError({ code: "23505", message: "duplicate key" }), false);
  assert.equal(isMissingFunctionError(null), false);
});

test("shouldInvalidateProductsOnStatusTransition matches M7 trigger active <-> cancelled boundary", () => {
  assert.equal(shouldInvalidateProductsOnStatusTransition("confirmed", "cancelled"), true);
  assert.equal(shouldInvalidateProductsOnStatusTransition("delivered", "returned"), true);
  assert.equal(shouldInvalidateProductsOnStatusTransition("cancelled", "confirmed"), true);
  assert.equal(shouldInvalidateProductsOnStatusTransition("returned", "processing"), true);
  assert.equal(shouldInvalidateProductsOnStatusTransition("new", "confirmed"), false);
  assert.equal(shouldInvalidateProductsOnStatusTransition("cancelled", "returned"), false);
  assert.equal(shouldInvalidateProductsOnStatusTransition("cancelled", "cancelled"), false);
});

test("formatOrderStatusUpdateError formats M7 OUT_OF_STOCK and M4 RESTRICT errors in Arabic", () => {
  assert.equal(
    formatOrderStatusUpdateError("OUT_OF_STOCK:سيروم فيتامين سي"),
    "الكمية غير متوفرة في المخزون لإعادة تفعيل الطلب: سيروم فيتامين سي",
  );
  assert.equal(
    formatOrderStatusUpdateError(
      'update or delete on table "orders" violates foreign key constraint "invoices_order_id_fkey"',
    ),
    "لا يمكن حذف طلب مرتبط بفاتورة — استخدم الأرشفة أو تغيير الحالة إلى ملغي",
  );
  assert.equal(formatOrderStatusUpdateError(""), "تعذّر تحديث حالة الطلب");
});
