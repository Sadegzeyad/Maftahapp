export const ADMIN_ROLES = ["super_admin", "admin"] as const;
export const STAFF_ROLES = [
  "super_admin",
  "admin",
  "editor",
  "editor_add_only",
  "viewer",
] as const;

export type AppRoleName = (typeof STAFF_ROLES)[number] | string;

export function isAdminRole(roles: readonly AppRoleName[]): boolean {
  return roles.some((r) => r === "admin" || r === "super_admin");
}

export function isStaffRole(roles: readonly AppRoleName[]): boolean {
  return roles.some((r) => (STAFF_ROLES as readonly string[]).includes(r));
}

export type AssistantProviderKeys = {
  gemini: string;
  openai: string;
  deepseek: string;
  grok: string;
  claude: string;
};

export const EMPTY_PROVIDER_KEYS: AssistantProviderKeys = {
  gemini: "",
  openai: "",
  deepseek: "",
  grok: "",
  claude: "",
};

export type AssistantSettingsLike = {
  providerKeys: AssistantProviderKeys;
  systemPrompt?: string;
  [key: string]: unknown;
};

/** Strips sensitive API keys and internal system prompts before exposing to public callers or localStorage. */
export function sanitizeAssistantSettingsForPublic<T extends AssistantSettingsLike>(
  settings: T,
): T {
  return {
    ...settings,
    providerKeys: { ...EMPTY_PROVIDER_KEYS },
    systemPrompt: "",
  };
}

/** Splits assistant configuration into a non-secret public/internal payload and a secrets-only payload. */
export function splitAssistantSettingsForStorage<T extends AssistantSettingsLike>(settings: T): {
  publicConfig: T;
  secretConfig: { providerKeys: AssistantProviderKeys; systemPrompt: string };
} {
  return {
    publicConfig: sanitizeAssistantSettingsForPublic(settings),
    secretConfig: {
      providerKeys: {
        gemini: settings.providerKeys?.gemini ?? "",
        openai: settings.providerKeys?.openai ?? "",
        deepseek: settings.providerKeys?.deepseek ?? "",
        grok: settings.providerKeys?.grok ?? "",
        claude: settings.providerKeys?.claude ?? "",
      },
      systemPrompt: settings.systemPrompt ?? "",
    },
  };
}

/**
 * Validates and resolves an order payment receipt path strictly inside the private `order-receipts` bucket.
 * Rejects public `store-images` bucket URLs, foreign origins, path traversal (`..`), and non-`receipts/` paths.
 */
export function resolveReceiptStoragePath(
  rawReceiptUrl: string,
  supabaseOrigin?: string | null,
): { bucket: "order-receipts"; path: string } {
  const trimmed = rawReceiptUrl.trim();
  if (!trimmed) throw new Error("الإيصال غير موجود");

  let path = trimmed;

  if (path.startsWith("order-receipts/")) {
    path = path.slice("order-receipts/".length);
  } else if (path.startsWith("store-images/")) {
    throw new Error("مسار إيصال غير مصرح به: يجب أن يكون الإيصال داخل المخزن الخاص");
  } else if (path.startsWith("http://") || path.startsWith("https://")) {
    let url: URL;
    try {
      url = new URL(path);
    } catch {
      throw new Error("رابط إيصال غير صالح");
    }
    if (url.protocol !== "https:") throw new Error("رابط إيصال غير صالح");
    if (!supabaseOrigin) throw new Error("إعدادات الخادم غير مكتملة");
    const expectedOrigin = new URL(supabaseOrigin).origin;
    if (url.origin !== expectedOrigin) throw new Error("رابط إيصال غير صالح");

    const match = /^\/storage\/v1\/object\/(?:public|sign)\/([^/]+)\/(.+)$/.exec(url.pathname);
    if (!match?.[1] || !match[2]) throw new Error("رابط إيصال غير صالح");
    if (match[1] !== "order-receipts") {
      throw new Error("مسار إيصال غير مصرح به: يجب أن يكون الإيصال داخل المخزن الخاص");
    }
    try {
      path = decodeURIComponent(match[2]);
    } catch {
      throw new Error("رابط إيصال غير صالح");
    }
  }

  path = path.replace(/^\/+/, "");
  if (
    !path.startsWith("receipts/") ||
    path.includes("..") ||
    path.includes("\\") ||
    /[\r\n\0]/.test(path)
  ) {
    throw new Error("مسار إيصال غير صالح");
  }

  return { bucket: "order-receipts", path };
}

const DRIVE_FILE_ID_RE = /^[A-Za-z0-9_-]{5,128}$/;

export function isValidDriveFileId(fileId: string): boolean {
  return DRIVE_FILE_ID_RE.test(fileId.trim());
}

/** Filters candidate table names for Google Drive restore against blocked tables and an allowed restore order. */
export function filterDriveRestoreTables(
  candidateOrder: readonly string[],
  blockedTables: ReadonlySet<string>,
  tablesData: Record<string, unknown>,
): { allowed: string[]; skippedBlocked: string[] } {
  const allowed: string[] = [];
  const skippedBlocked: string[] = [];
  const seenBlocked = new Set<string>();

  for (const key of Object.keys(tablesData)) {
    if (blockedTables.has(key) && Array.isArray(tablesData[key]) && (tablesData[key] as unknown[]).length > 0) {
      seenBlocked.add(key);
    }
  }

  for (const table of candidateOrder) {
    if (blockedTables.has(table)) {
      seenBlocked.add(table);
      continue;
    }
    const rows = tablesData[table];
    if (Array.isArray(rows) && rows.length > 0) {
      allowed.push(table);
    }
  }

  for (const b of seenBlocked) skippedBlocked.push(b);
  return { allowed, skippedBlocked };
}

const SENSITIVE_KEY_RE = /(password|token|secret|key|authorization|cookie)/i;

export type AuditJsonPrimitive = string | number | boolean | null;
export type AuditJsonValue =
  | AuditJsonPrimitive
  | AuditJsonValue[]
  | { [key: string]: AuditJsonValue };
export type AuditJsonObject = { [key: string]: AuditJsonValue };

/** Recursively redacts sensitive keys from audit metadata objects and coerces values to JSON-safe types. */
export function sanitizeAuditDetails(value: unknown, depth = 0): AuditJsonValue {
  if (depth > 5) return "[TRUNCATED]";
  if (value === null || value === undefined) return null;
  if (typeof value === "string" || typeof value === "boolean") return value;
  if (typeof value === "number") return Number.isFinite(value) ? value : String(value);
  if (Array.isArray(value)) return value.map((item) => sanitizeAuditDetails(item, depth + 1));
  if (typeof value === "object") {
    const out: AuditJsonObject = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (v === undefined) continue;
      if (SENSITIVE_KEY_RE.test(k)) {
        out[k] = "[PROTECTED]";
      } else {
        out[k] = sanitizeAuditDetails(v, depth + 1);
      }
    }
    return out;
  }
  return String(value);
}

/**
 * Builds the `details` JSON object stored in the 6-column `admin_audit_log` table,
 * preserving targetTable, targetId, and ip inside `_meta` while sanitizing all secrets.
 */
export function buildAuditDetailsPayload(params: {
  targetTable?: string | null | undefined;
  targetId?: string | null | undefined;
  ip?: string | null | undefined;
  details?: Record<string, unknown> | null | undefined;
}): AuditJsonObject {
  const sanitized = sanitizeAuditDetails(params.details ?? {});
  const cleaned: AuditJsonObject =
    sanitized && typeof sanitized === "object" && !Array.isArray(sanitized)
      ? (sanitized as AuditJsonObject)
      : {};
  const meta: Record<string, string> = {};
  if (params.targetTable) meta["target_table"] = params.targetTable;
  if (params.targetId) meta["target_id"] = params.targetId;
  if (params.ip) meta["ip"] = params.ip;

  if (Object.keys(meta).length > 0) {
    return { ...cleaned, _meta: meta };
  }
  return cleaned;
}

export type NormalizedAuditRow = {
  id: string;
  actor_id: string | null;
  actor_email: string | null;
  action: string;
  target_table: string | null;
  target_id: string | null;
  details: AuditJsonObject | null;
  ip: string | null;
  created_at: string;
};

/**
 * Hydrates a raw row from the 6-column `admin_audit_log` table into the UI `AuditLogRow` shape,
 * supporting both direct columns (if present in future migrations) and embedded `details._meta`.
 */
export function normalizeAuditLogRow(raw: Record<string, unknown>): NormalizedAuditRow {
  const sanitizedRaw =
    raw["details"] && typeof raw["details"] === "object" && !Array.isArray(raw["details"])
      ? sanitizeAuditDetails(raw["details"])
      : null;
  const rawDetails: AuditJsonObject | null =
    sanitizedRaw && typeof sanitizedRaw === "object" && !Array.isArray(sanitizedRaw)
      ? { ...(sanitizedRaw as AuditJsonObject) }
      : null;

  const meta =
    rawDetails &&
    rawDetails["_meta"] &&
    typeof rawDetails["_meta"] === "object" &&
    !Array.isArray(rawDetails["_meta"])
      ? (rawDetails["_meta"] as AuditJsonObject)
      : null;

  const pickString = (direct: unknown, fromMeta: unknown, fromDetails?: unknown): string | null => {
    for (const candidate of [direct, fromMeta, fromDetails]) {
      if (typeof candidate === "string" && candidate.trim()) return candidate.trim();
    }
    return null;
  };

  const target_table = pickString(
    raw["target_table"],
    meta?.["target_table"],
    rawDetails?.["target_table"],
  );
  const target_id = pickString(raw["target_id"], meta?.["target_id"], rawDetails?.["target_id"]);
  const ip = pickString(raw["ip"], meta?.["ip"], rawDetails?.["ip"]);

  if (rawDetails && "_meta" in rawDetails) {
    delete rawDetails["_meta"];
  }

  return {
    id: String(raw["id"] ?? ""),
    actor_id: typeof raw["actor_id"] === "string" ? raw["actor_id"] : null,
    actor_email: typeof raw["actor_email"] === "string" ? raw["actor_email"] : null,
    action: String(raw["action"] ?? ""),
    target_table,
    target_id,
    details: rawDetails && Object.keys(rawDetails).length > 0 ? rawDetails : null,
    ip,
    created_at: String(raw["created_at"] ?? ""),
  };
}
