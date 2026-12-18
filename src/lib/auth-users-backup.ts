import { parseCsvRows } from "./backup-helpers";

/** الأعمدة الثمانية المطابقة لاستعلام `auth.users` في Supabase SQL Editor. */
export const AUTH_USERS_BACKUP_COLUMNS = [
  "id",
  "email",
  "phone",
  "encrypted_password",
  "email_confirmed_at",
  "raw_user_meta_data",
  "raw_app_meta_data",
  "created_at",
] as const;

export type AuthUserBackupColumn = (typeof AUTH_USERS_BACKUP_COLUMNS)[number];

export type JsonPrimitive = string | number | boolean | null;
export type JsonValue = JsonPrimitive | JsonValue[] | { [key: string]: JsonValue };
export type JsonObject = { [key: string]: JsonValue };

export type AuthUserBackupRow = {
  id: string;
  email: string | null;
  phone: string | null;
  encrypted_password: string | null;
  email_confirmed_at: string | null;
  raw_user_meta_data: JsonObject | null;
  raw_app_meta_data: JsonObject | null;
  created_at: string | null;
};

export type ParsedAuthUsersBackup = {
  format: "csv" | "json";
  rows: AuthUserBackupRow[];
  errors: string[];
  totalRead: number;
};

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function normalizeNullableText(value: unknown): string | null {
  if (value === null || value === undefined) return null;
  const trimmed = String(value).trim();
  if (!trimmed || trimmed.toLowerCase() === "null") return null;
  return trimmed;
}

function normalizeEmail(value: unknown): string | null {
  const txt = normalizeNullableText(value);
  return txt ? txt.toLowerCase() : null;
}

function normalizeTimestamp(value: unknown, fieldName: string, rowLabel: string): string | null {
  const txt = normalizeNullableText(value);
  if (!txt) return null;
  // يقبل صيغ ISO وكذلك صيغة Postgres SQL Editor مثل: 2026-09-02 17:43:35.469147+00
  const normalizedForParse = txt
    .replace(/^(\d{4}-\d{2}-\d{2})\s+/, "$1T")
    .replace(/([+-]\d{2})$/, "$1:00");
  if (Number.isNaN(Date.parse(normalizedForParse))) {
    throw new Error(`${rowLabel}: قيمة التاريخ (${fieldName}) غير صالحة`);
  }
  return txt;
}

function parseMetaJson(value: unknown, fieldName: string, rowLabel: string): JsonObject | null {
  if (value === null || value === undefined) return null;
  if (typeof value === "object" && !Array.isArray(value)) {
    return value as JsonObject;
  }
  const txt = normalizeNullableText(value);
  if (!txt) return null;
  try {
    const parsed: unknown = JSON.parse(txt);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      throw new Error("not object");
    }
    return parsed as JsonObject;
  } catch {
    throw new Error(`${rowLabel}: حقل ${fieldName} لا يحتوي JSON صالحًا`);
  }
}

function rawCellToCsvString(value: unknown): string {
  if (value === null || value === undefined) return "";
  if (typeof value === "object") return JSON.stringify(value);
  return String(value);
}

/** يقتبس الخلية بصيغة RFC 4180 دون تشويه تجزئات bcrypt أو أرقام الهواتف لإعادة الاستيراد بدقة. */
function escapeRfc4180CsvCell(value: string): string {
  if (/[",\n\r]/.test(value)) {
    return `"${value.replace(/"/g, '""')}"`;
  }
  return value;
}

/**
 * يحوّل صفوف `auth.users` إلى CSV مطابق تماماً لمخرجات:
 * `SELECT id, email, phone, encrypted_password, email_confirmed_at, raw_user_meta_data, raw_app_meta_data, created_at FROM auth.users;`
 */
export function formatAuthUsersCsv(rows: readonly AuthUserBackupRow[]): string {
  const header = AUTH_USERS_BACKUP_COLUMNS.join(",");
  const body = rows.map((row) =>
    AUTH_USERS_BACKUP_COLUMNS.map((col) => escapeRfc4180CsvCell(rawCellToCsvString(row[col]))).join(
      ",",
    ),
  );
  return [header, ...body].join("\n");
}

function validateAndNormalizeRecord(
  record: Record<string, unknown>,
  rowIndex: number,
): AuthUserBackupRow {
  const rowLabel = `الصف ${rowIndex}`;
  const id = normalizeNullableText(record["id"]);
  if (!id || !UUID_RE.test(id)) {
    throw new Error(`${rowLabel}: معرف UUID غير صالح (${id ?? "فارغ"})`);
  }

  const email = normalizeEmail(record["email"]);
  const phone = normalizeNullableText(record["phone"]);
  if (!email && !phone) {
    throw new Error(`${rowLabel}: البريد الإلكتروني ورقم الهاتف كلاهما فارغ`);
  }
  if (email && !email.includes("@")) {
    throw new Error(`${rowLabel}: البريد الإلكتروني غير صالح (${email})`);
  }

  const encrypted_password =
    record["encrypted_password"] === null || record["encrypted_password"] === undefined
      ? null
      : String(record["encrypted_password"]) === "" ||
          String(record["encrypted_password"]).trim().toLowerCase() === "null"
        ? null
        : String(record["encrypted_password"]);

  return {
    id: id.toLowerCase(),
    email,
    phone,
    encrypted_password,
    email_confirmed_at: normalizeTimestamp(
      record["email_confirmed_at"],
      "email_confirmed_at",
      rowLabel,
    ),
    raw_user_meta_data: parseMetaJson(record["raw_user_meta_data"], "raw_user_meta_data", rowLabel),
    raw_app_meta_data: parseMetaJson(record["raw_app_meta_data"], "raw_app_meta_data", rowLabel),
    created_at: normalizeTimestamp(record["created_at"], "created_at", rowLabel),
  };
}

/**
 * يحلّل ملف CSV (مثل المصدَّر من Supabase SQL Editor) أو JSON لصفوف `auth.users`
 * ويتحقق من الأعمدة الثمانية وأنواعها قبل إرسالها إلى الخادم.
 */
export function parseAuthUsersBackupFile(rawText: string): ParsedAuthUsersBackup {
  const cleaned = rawText.replace(/^\uFEFF/, "").trim();
  if (!cleaned) {
    return { format: "csv", rows: [], errors: ["الملف فارغ"], totalRead: 0 };
  }

  // JSON format
  if (cleaned.startsWith("[") || cleaned.startsWith("{")) {
    let parsed: unknown;
    try {
      parsed = JSON.parse(cleaned);
    } catch {
      return { format: "json", rows: [], errors: ["تعذّر قراءة ملف JSON"], totalRead: 0 };
    }

    let items: unknown[] | null = null;
    if (Array.isArray(parsed)) {
      items = parsed;
    } else if (parsed && typeof parsed === "object") {
      const obj = parsed as Record<string, unknown>;
      if (Array.isArray(obj["users"])) items = obj["users"] as unknown[];
      else if (Array.isArray(obj["rows"])) items = obj["rows"] as unknown[];
      else if (Array.isArray(obj["data"])) items = obj["data"] as unknown[];
    }

    if (!items) {
      return {
        format: "json",
        rows: [],
        errors: ["بنية JSON غير مدعومة — يجب أن يكون مصفوفة مستخدمين"],
        totalRead: 0,
      };
    }

    const rows: AuthUserBackupRow[] = [];
    const errors: string[] = [];
    items.forEach((item, idx) => {
      if (!item || typeof item !== "object" || Array.isArray(item)) {
        errors.push(`الصف ${idx + 1}: عنصر غير صالح`);
        return;
      }
      try {
        rows.push(validateAndNormalizeRecord(item as Record<string, unknown>, idx + 1));
      } catch (err) {
        errors.push(err instanceof Error ? err.message : `الصف ${idx + 1}: خطأ غير معروف`);
      }
    });

    return { format: "json", rows, errors, totalRead: items.length };
  }

  // CSV format
  const table = parseCsvRows(cleaned);
  if (table.length < 2) {
    return {
      format: "csv",
      rows: [],
      errors: ["ملف CSV لا يحتوي صفوف بيانات"],
      totalRead: 0,
    };
  }

  const headers = (table[0] ?? []).map((h) => h.trim().toLowerCase());
  const colIndex = new Map<string, number>();
  headers.forEach((h, i) => colIndex.set(h, i));

  if (!colIndex.has("id") || !colIndex.has("email")) {
    return {
      format: "csv",
      rows: [],
      errors: [
        `الأعمدة المطلوبة (id, email) غير موجودة في ترويسة الملف. المطلوب: ${AUTH_USERS_BACKUP_COLUMNS.join(", ")}`,
      ],
      totalRead: table.length - 1,
    };
  }

  const rows: AuthUserBackupRow[] = [];
  const errors: string[] = [];

  for (let i = 1; i < table.length; i += 1) {
    const cells = table[i] ?? [];
    const record: Record<string, unknown> = {};
    for (const col of AUTH_USERS_BACKUP_COLUMNS) {
      const idx = colIndex.get(col);
      record[col] = idx !== undefined ? cells[idx] : undefined;
    }
    try {
      rows.push(validateAndNormalizeRecord(record, i + 1));
    } catch (err) {
      errors.push(err instanceof Error ? err.message : `الصف ${i + 1}: خطأ غير معروف`);
    }
  }

  return { format: "csv", rows, errors, totalRead: table.length - 1 };
}
