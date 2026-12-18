import { expect, test } from "bun:test";
import { isFreeShipping, isValidReceiptPath } from "../src/lib/shipping";
const base = { threshold: 50000, freeUntilMs: 0, nowMs: 1000 };
test("تحت الحد: رسوم توصيل", () => expect(isFreeShipping({ ...base, subtotal: 40000, discount: 0 })).toBe(false));
test("فوق الحد: مجاني", () => expect(isFreeShipping({ ...base, subtotal: 60000, discount: 0 })).toBe(true));
test("كوبون ينزل تحت الحد: رسوم", () => expect(isFreeShipping({ ...base, subtotal: 52000, discount: 5000 })).toBe(false));
test("عرض مؤقت سارٍ: مجاني", () => expect(isFreeShipping({ ...base, subtotal: 100, discount: 0, freeUntilMs: 5000 })).toBe(true));
test("مسار إيصال خارج المجلد مرفوض", () => {
  expect(isValidReceiptPath("store-images/receipts/a.png")).toBe(false);
  expect(isValidReceiptPath("order-receipts/receipts/../x")).toBe(false);
  expect(isValidReceiptPath("order-receipts/receipts/s/a.png")).toBe(true);
});
