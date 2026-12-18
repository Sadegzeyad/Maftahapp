import test from "node:test";
import assert from "node:assert/strict";
import { getCurrencyDisplayBadge } from "../lib/currency-display";

test("formats standard Yemeni Rial, Saudi Riyal, and US Dollar into 3-letter codes", () => {
  assert.deepEqual(getCurrencyDisplayBadge({ code: "YER", name: "ريال يمني", symbol: "ر.ي" }), {
    displayCode: "YER",
    badge: null,
    label: "ريال يمني",
  });

  assert.deepEqual(getCurrencyDisplayBadge({ code: "SAR", name: "ريال سعودي", symbol: "ر.س" }), {
    displayCode: "SAR",
    badge: null,
    label: "ريال سعودي",
  });

  assert.deepEqual(getCurrencyDisplayBadge({ code: "USD", name: "دولار أمريكي", symbol: "$" }), {
    displayCode: "USD",
    badge: null,
    label: "دولار أمريكي",
  });
});

test("detects New Yemeni Rial by code or Arabic name and returns NEW badge stacked over YER", () => {
  for (const sample of [
    { code: "YER_NEW", name: "ريال يمني جديد", symbol: "ر.ي" },
    { code: "NEW_YER", name: "ريال يمني جديد", symbol: "ر.ي" },
    { code: "YER2", name: "ريال يمني (جديد)", symbol: "ر.ي" },
    { code: "YER_ADEN", name: "ريال يمني عدن", symbol: "ر.ي" },
    { code: "YRN", name: "ريال يمني جديد", symbol: "ر.ي" },
  ]) {
    const res = getCurrencyDisplayBadge(sample);
    assert.equal(res.displayCode, "YER", `Expected YER for ${sample.code}`);
    assert.equal(res.badge, "NEW", `Expected NEW badge for ${sample.code}`);
    assert.equal(res.label, sample.name);
  }
});

test("falls back cleanly to 3 uppercase letters for additional currencies", () => {
  assert.deepEqual(getCurrencyDisplayBadge({ code: "aed", name: "درهم إماراتي", symbol: "د.إ" }), {
    displayCode: "AED",
    badge: null,
    label: "درهم إماراتي",
  });
});
