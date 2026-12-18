import test from "node:test";
import assert from "node:assert/strict";
import {
  isAdminRole,
  isStaffRole,
  sanitizeAssistantSettingsForPublic,
  splitAssistantSettingsForStorage,
  resolveReceiptStoragePath,
  isValidDriveFileId,
  filterDriveRestoreTables,
  sanitizeAuditDetails,
  buildAuditDetailsPayload,
  normalizeAuditLogRow,
} from "./p0-guards";

test("isAdminRole accepts both admin and super_admin and rejects non-admin roles", () => {
  assert.equal(isAdminRole(["super_admin"]), true);
  assert.equal(isAdminRole(["admin"]), true);
  assert.equal(isAdminRole(["editor"]), false);
  assert.equal(isAdminRole(["editor_add_only"]), false);
  assert.equal(isAdminRole(["viewer"]), false);
  assert.equal(isAdminRole([]), false);
});

test("isStaffRole accepts all staff roles and rejects customers", () => {
  assert.equal(isStaffRole(["super_admin"]), true);
  assert.equal(isStaffRole(["editor"]), true);
  assert.equal(isStaffRole(["viewer"]), true);
  assert.equal(isStaffRole(["customer"]), false);
  assert.equal(isStaffRole([]), false);
});

test("assistant settings sanitization and storage splitting isolate providerKeys and systemPrompt", () => {
  const input = {
    enabled: true,
    adminOnly: true,
    activeProvider: "gemini",
    providerKeys: {
      gemini: "AIza-fake-test-key",
      openai: "sk-fake-test-key",
      deepseek: "",
      grok: "",
      claude: "sk-ant-fake",
    },
    systemPrompt: "Internal prompt",
  };

  const sanitized = sanitizeAssistantSettingsForPublic(input);
  assert.equal(sanitized.providerKeys.gemini, "");
  assert.equal(sanitized.providerKeys.openai, "");
  assert.equal(sanitized.providerKeys.claude, "");
  assert.equal(sanitized.systemPrompt, "");
  assert.equal(sanitized.adminOnly, true);

  const { publicConfig, secretConfig } = splitAssistantSettingsForStorage(input);
  assert.equal(publicConfig.providerKeys.gemini, "");
  assert.equal(publicConfig.systemPrompt, "");
  assert.equal(secretConfig.providerKeys.gemini, "AIza-fake-test-key");
  assert.equal(secretConfig.providerKeys.openai, "sk-fake-test-key");
  assert.equal(secretConfig.systemPrompt, "Internal prompt");
});

test("resolveReceiptStoragePath strictly enforces order-receipts bucket and rejects store-images/traversal/foreign URLs", () => {
  const origin = "https://example.supabase.co";

  assert.deepEqual(
    resolveReceiptStoragePath("order-receipts/receipts/abc/file.jpg", origin),
    { bucket: "order-receipts", path: "receipts/abc/file.jpg" },
  );

  assert.deepEqual(resolveReceiptStoragePath("receipts/abc/file.png", origin), {
    bucket: "order-receipts",
    path: "receipts/abc/file.png",
  });

  assert.deepEqual(
    resolveReceiptStoragePath(
      "https://example.supabase.co/storage/v1/object/sign/order-receipts/receipts/abc/file.webp",
      origin,
    ),
    { bucket: "order-receipts", path: "receipts/abc/file.webp" },
  );

  assert.throws(() => resolveReceiptStoragePath("store-images/receipts/abc/file.jpg", origin));
  assert.throws(() =>
    resolveReceiptStoragePath(
      "https://example.supabase.co/storage/v1/object/public/store-images/receipts/abc/file.jpg",
      origin,
    ),
  );
  assert.throws(() =>
    resolveReceiptStoragePath(
      "https://evil.example.com/storage/v1/object/sign/order-receipts/receipts/abc/file.jpg",
      origin,
    ),
  );
  assert.throws(() =>
    resolveReceiptStoragePath("order-receipts/receipts/../secrets/key.txt", origin),
  );
  assert.throws(() => resolveReceiptStoragePath("order-receipts/products/a.jpg", origin));
});

test("Google Drive restore guards reject blocked tables and unsafe file IDs", () => {
  assert.equal(isValidDriveFileId("1AbC_dEf-1234567890"), true);
  assert.equal(isValidDriveFileId("../etc/passwd"), false);
  assert.equal(isValidDriveFileId("abc?alt=media&x=1"), false);
  assert.equal(isValidDriveFileId("a"), false);

  const blocked = new Set([
    "user_roles",
    "admin_audit_log",
    "permissions",
    "role_permissions",
    "profiles",
  ]);
  const res = filterDriveRestoreTables(
    ["products", "user_roles", "role_permissions", "orders"],
    blocked,
    {
      products: [{ id: "1" }],
      user_roles: [{ user_id: "u1", role: "super_admin" }],
      role_permissions: [{ role: "editor", permission_name: "all" }],
      profiles: [{ id: "p1" }],
      orders: [{ id: "o1" }],
    },
  );

  assert.deepEqual(res.allowed, ["products", "orders"]);
  assert.ok(res.skippedBlocked.includes("user_roles"));
  assert.ok(res.skippedBlocked.includes("role_permissions"));
  assert.ok(res.skippedBlocked.includes("profiles"));
});

test("audit payload builder and normalizer handle 6-column schema and redact nested secrets", () => {
  const details = buildAuditDetailsPayload({
    targetTable: "site_settings",
    targetId: "store_ai_assistant_settings",
    ip: "203.0.113.5",
    details: {
      provider: "gemini",
      apiKey: "super-secret",
      nested: { accessToken: "tok-123", safe: "ok" },
    },
  });

  assert.equal(details["apiKey"], "[PROTECTED]");
  assert.equal((details["nested"] as Record<string, unknown>)["accessToken"], "[PROTECTED]");
  assert.equal((details["nested"] as Record<string, unknown>)["safe"], "ok");

  const normalized = normalizeAuditLogRow({
    id: "row-1",
    actor_id: "admin-1",
    actor_email: "admin@ehabstore.com",
    action: "assistant_settings_updated",
    details,
    created_at: "2026-12-06T00:00:00.000Z",
  });

  assert.equal(normalized.target_table, "site_settings");
  assert.equal(normalized.target_id, "store_ai_assistant_settings");
  assert.equal(normalized.ip, "203.0.113.5");
  assert.equal(normalized.details?.["provider"], "gemini");
  assert.equal("_meta" in (normalized.details ?? {}), false);

  const deepSanitized = sanitizeAuditDetails({ a: { b: { secret: "x" } } }) as {
    a: { b: { secret: string } };
  };
  assert.equal(deepSanitized.a.b.secret, "[PROTECTED]");
});
