import { test, expect } from "bun:test";
import { pickFolder } from "../src/lib/google-drive-sync.server";
test("يختار المجلد الأكثر ملفات عند تكرار الاسم", () => {
  expect(pickFolder([{ id: "a", n: 2, modifiedTime: "2026-02-01" }, { id: "b", n: 9, modifiedTime: "2025-01-01" }])).toBe("b");
});
test("عند التساوي يختار الأحدث", () => {
  expect(pickFolder([{ id: "a", n: 3, modifiedTime: "2025-01-01" }, { id: "b", n: 3, modifiedTime: "2026-01-01" }])).toBe("b");
});
test("قائمة فارغة لا تختار شيئاً", () => { expect(pickFolder([])).toBeNull(); });
