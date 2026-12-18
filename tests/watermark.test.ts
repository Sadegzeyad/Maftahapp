import { expect, test } from "bun:test";
import { normalizeWatermark, watermarkVisible } from "../src/lib/watermark";

test("الشفافية محصورة بين 10 و70", () => {
  expect(normalizeWatermark({ opacity: 5 }).opacity).toBe(10);
  expect(normalizeWatermark({ opacity: 90 }).opacity).toBe(70);
});

test("نطاق صفحة المنتج فقط لا يظهر على البطاقات", () => {
  const c = normalizeWatermark({ enabled: true, scope: "product" });
  expect(watermarkVisible(c, "product")).toBe(true);
  expect(watermarkVisible(c, "card")).toBe(false);
  expect(watermarkVisible({ ...c, scope: "all" }, "card")).toBe(true);
  expect(watermarkVisible({ ...c, enabled: false }, "product")).toBe(false);
});

test("العلامة متوقفة افتراضياً حتى التفعيل", () => {
  expect(normalizeWatermark(null).enabled).toBe(false);
  expect(watermarkVisible(normalizeWatermark(null), "product")).toBe(false);
});

test("حفظ نوع الشعار والمواضع الثلاثة والشفافية الحدية", () => {
  for (const position of ["bottom-right", "bottom-left", "center"] as const) {
    const c = normalizeWatermark({ enabled: true, type: "logo", position, opacity: 10 });
    expect(c.type).toBe("logo");
    expect(c.position).toBe(position);
    expect(c.opacity).toBe(10);
  }
  expect(normalizeWatermark({ opacity: 60 }).opacity).toBe(60);
});

test("حجم العلامة من 10 إلى 100 بالمئة", () => {
  expect(normalizeWatermark({size: 0}).size).toBe(10);
  expect(normalizeWatermark({size: 150}).size).toBe(100);
});
test("دمج النص والشعار والترتيب واللون والنمط", () => {
  const c = normalizeWatermark({type: "both", layout: "text-top", color: "gold", pattern: true});
  expect(c.type).toBe("both"); expect(c.layout).toBe("text-top"); expect(c.color).toBe("gold"); expect(c.pattern).toBe(true);
});
test("الشعار المخصص يقبل مسار PNG فقط", () => {
  expect(normalizeWatermark({logo: "watermarks/a.png"}).logo).toBe("watermarks/a.png");
  expect(normalizeWatermark({logo: "receipts/a.png"}).logo).toBe("");
});
