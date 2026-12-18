import test from "node:test";
import assert from "node:assert/strict";
import {
  AUTH_USERS_BACKUP_COLUMNS,
  formatAuthUsersCsv,
  parseAuthUsersBackupFile,
  type AuthUserBackupRow,
} from "../lib/auth-users-backup";

const SAMPLE_ROW: AuthUserBackupRow = {
  id: "65a20776-6f0f-4f4c-be42-a46495c2d429",
  email: "customer@example.com",
  phone: null,
  encrypted_password: "$2a$10$abcdefghijklmnopqrstuuABCDEFGHIJKLMNOPQRSTUVWXYZ0123",
  email_confirmed_at: "2026-09-02 17:43:35.469147+00",
  raw_user_meta_data: {
    sub: "65a20776-6f0f-4f4c-be42-a46495c2d429",
    email: "customer@example.com",
    email_verified: true,
    phone_verified: false,
  },
  raw_app_meta_data: {
    provider: "email",
    providers: ["email"],
  },
  created_at: "2026-09-02 17:43:35.469147+00",
};

test("AUTH_USERS_BACKUP_COLUMNS matches exact 8 auth.users columns", () => {
  assert.deepEqual(AUTH_USERS_BACKUP_COLUMNS, [
    "id",
    "email",
    "phone",
    "encrypted_password",
    "email_confirmed_at",
    "raw_user_meta_data",
    "raw_app_meta_data",
    "created_at",
  ]);
});

test("formatAuthUsersCsv and parseAuthUsersBackupFile roundtrip accurately without corrupting hashes", () => {
  const rowWithPhone: AuthUserBackupRow = {
    ...SAMPLE_ROW,
    id: "37432a35-f9f4-4d87-ae9c-00bf1b2f3590",
    email: "two@example.com",
    phone: "+967772270097",
    email_confirmed_at: null,
    raw_user_meta_data: { full_name: 'عميل "خاص"', sub: "37432a35-f9f4-4d87-ae9c-00bf1b2f3590" },
  };
  const csv = formatAuthUsersCsv([SAMPLE_ROW, rowWithPhone]);
  const parsed = parseAuthUsersBackupFile(`\uFEFF${csv}`);

  assert.equal(parsed.format, "csv");
  assert.deepEqual(parsed.errors, []);
  assert.equal(parsed.rows.length, 2);
  assert.deepEqual(parsed.rows[0], SAMPLE_ROW);
  assert.deepEqual(parsed.rows[1], rowWithPhone);
});

test("parseAuthUsersBackupFile handles Supabase SQL Editor CSV export with literal null cells", () => {
  const sqlEditorCsv = [
    "id,email,phone,encrypted_password,email_confirmed_at,raw_user_meta_data,raw_app_meta_data,created_at",
    `65a20776-6f0f-4f4c-be42-a46495c2d429,Ehab.User@Example.COM,null,$2a$10$hashvaluehere,2026-09-02 17:43:35.469147+00,"{""sub"":""65a20776-6f0f-4f4c-be42-a46495c2d429"",""email_verified"":true}","{""provider"":""email"",""providers"":[""email""]}",2026-09-02 17:43:35.469147+00`,
    `9df13479-504b-45c7-aad5-e7e3e4e20636,user2@example.com,,$2a$10$hash2,null,{},null,2026-09-03T10:00:00.000Z`,
  ].join("\r\n");

  const parsed = parseAuthUsersBackupFile(sqlEditorCsv);
  assert.deepEqual(parsed.errors, []);
  assert.equal(parsed.rows.length, 2);
  assert.equal(parsed.rows[0]?.email, "ehab.user@example.com");
  assert.equal(parsed.rows[0]?.phone, null);
  assert.equal(parsed.rows[0]?.raw_user_meta_data?.["email_verified"], true);
  assert.equal(parsed.rows[1]?.email_confirmed_at, null);
  assert.equal(parsed.rows[1]?.raw_app_meta_data, null);
  assert.deepEqual(parsed.rows[1]?.raw_user_meta_data, {});
});

test("parseAuthUsersBackupFile parses JSON backup and rejects malformed rows individually", () => {
  const jsonInput = JSON.stringify([
    SAMPLE_ROW,
    { id: "not-a-uuid", email: "bad@example.com" },
    { id: "11111111-1111-4111-8111-111111111111", email: "", phone: "" },
  ]);

  const parsed = parseAuthUsersBackupFile(jsonInput);
  assert.equal(parsed.format, "json");
  assert.equal(parsed.totalRead, 3);
  assert.equal(parsed.rows.length, 1);
  assert.equal(parsed.errors.length, 2);
});
