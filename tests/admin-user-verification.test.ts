import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { assertVerifiedStaffEmail } from "../src/lib/admin-user-rules";

const roles = ["super_admin", "admin", "editor", "editor_add_only", "viewer"];

test("every staff role rejects an unverified public signup", () => {
  for (const role of roles) {
    expect(() => assertVerifiedStaffEmail({}, role)).toThrow();
    expect(() => assertVerifiedStaffEmail({ email_confirmed_at: null }, role)).toThrow();
  }
});

test("empty or malformed confirmation cannot establish mailbox ownership", () => {
  for (const value of ["", "not-confirmed"]) {
    expect(() => assertVerifiedStaffEmail({ email_confirmed_at: value }, "admin")).toThrow();
  }
});

test("confirmed accounts retain all existing staff promotion choices", () => {
  for (const role of roles) {
    expect(() => assertVerifiedStaffEmail({ email_confirmed_at: "2026-11-20T12:00:00Z" }, role)).not.toThrow();
  }
});

test("unverified accounts can still have staff access removed", () => {
  expect(() => assertVerifiedStaffEmail({}, "user")).not.toThrow();
});

const source = readFileSync(new URL("../src/lib/admin-users.functions.ts", import.meta.url), "utf8");
const promotion = source.slice(source.indexOf("export const setUserRole"), source.indexOf("export const createAdminUserManual"));
const manual = source.slice(source.indexOf("export const createAdminUserManual"), source.indexOf("export const setUserAdmin"));

test("email role assignment checks verification before any role deletion or insertion", () => {
  expect(promotion).toContain("assertVerifiedStaffEmail(target, data.role)");
  expect(promotion.indexOf("assertVerifiedStaffEmail")).toBeLessThan(promotion.indexOf('.delete()'));
  expect(promotion.indexOf("assertVerifiedStaffEmail")).toBeLessThan(promotion.indexOf('.insert('));
});

test("manual provisioning checks existing accounts before resetting passwords", () => {
  expect(manual).toContain("if (target) assertVerifiedStaffEmail(target, data.role)");
  expect(manual.indexOf("if (target) assertVerifiedStaffEmail")).toBeLessThan(manual.indexOf("updateUserById"));
  expect(manual).toMatch(/assertVerifiedStaffEmail\(target, data\.role\);\s*\/\/[^\n]*\n\s*await supabaseAdmin\.from\("user_roles"\)\.delete/);
});

test("resetting an existing password never confirms a public signup", () => {
  const update = manual.slice(manual.indexOf("updateUserById"), manual.indexOf("if (updateErr)"));
  expect(update).not.toContain("email_confirm");
  expect(update).toContain("password:");
});

test("failed account lookup stops manual provisioning", () => {
  expect(manual.indexOf("if (listErr) throw")).toBeGreaterThan(-1);
  expect(manual.indexOf("if (listErr) throw")).toBeLessThan(manual.indexOf("createUser"));
});