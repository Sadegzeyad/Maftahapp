/** Constant-time equality comparison for bearer tokens and secrets (isomorphic). */
export function safeTokenEqual(
  provided: string | null | undefined,
  expected: string | null | undefined,
): boolean {
  if (!provided || !expected) return false;
  const encoder = new TextEncoder();
  const a = encoder.encode(provided);
  const b = encoder.encode(expected);
  const maxLen = Math.max(a.length, b.length);
  let diff = a.length ^ b.length;
  for (let i = 0; i < maxLen; i += 1) {
    diff |= (a[i] ?? 0) ^ (b[i] ?? 0);
  }
  return diff === 0;
}

/**
 * Validates cron bearer authorization strictly via HTTP header (never URL query params).
 * Supports CRON_SECRET as well as LOVABLE_CRON_SECRET / LOVABLE_CRON_SECRET_PREVIOUS.
 */
export function verifyCronBearerHeader(
  authHeader: string | null,
  env: Record<string, string | undefined>,
): { ok: true } | { ok: false; status: 401 | 503; error: string } {
  const candidates = [
    env["CRON_SECRET"],
    env["LOVABLE_CRON_SECRET"],
    env["LOVABLE_CRON_SECRET_PREVIOUS"],
  ]
    .map((v) => v?.trim() ?? "")
    .filter(Boolean);

  if (candidates.length === 0) {
    return { ok: false, status: 503, error: "المزامنة المجدولة غير مهيأة على الخادم" };
  }

  if (!authHeader || !authHeader.startsWith("Bearer ")) {
    return { ok: false, status: 401, error: "غير مصرح بالدخول" };
  }

  const token = authHeader.slice("Bearer ".length).trim();
  if (!token) {
    return { ok: false, status: 401, error: "غير مصرح بالدخول" };
  }

  for (const expected of candidates) {
    if (safeTokenEqual(token, expected)) {
      return { ok: true };
    }
  }

  return { ok: false, status: 401, error: "غير مصرح بالدخول" };
}

/** Sanitizes and validates a tracked storefront path. Rejects admin, non-relative, or malformed paths. */
export function sanitizeTrackPath(rawPath: unknown): string | null {
  if (typeof rawPath !== "string") return null;
  const cleaned = rawPath.replace(/[\r\n\0\t]/g, "").trim().slice(0, 300);
  if (!cleaned.startsWith("/") || cleaned.startsWith("//")) return null;
  if (cleaned === "/admin" || cleaned.startsWith("/admin/")) return null;
  if (cleaned.startsWith("/api/")) return null;
  return cleaned;
}

/** Simple sliding-window in-memory rate limiter for lightweight public endpoints. */
export function createWindowRateLimiter(maxRequests: number, windowMs: number) {
  const buckets = new Map<string, { count: number; resetAt: number }>();

  return {
    allow(key: string, nowMs = Date.now()): boolean {
      const normalized = key.trim() || "unknown";
      // Periodic cleanup to keep memory bounded
      if (buckets.size > 2000) {
        for (const [k, v] of buckets.entries()) {
          if (v.resetAt <= nowMs) buckets.delete(k);
        }
      }

      const existing = buckets.get(normalized);
      if (!existing || existing.resetAt <= nowMs) {
        buckets.set(normalized, { count: 1, resetAt: nowMs + windowMs });
        return true;
      }

      if (existing.count >= maxRequests) return false;
      existing.count += 1;
      return true;
    },
  };
}

/** Validates allowed OAuth redirect origins to prevent open-redirect / callback hijacking. */
export function resolveAllowedMetaOrigin(rawOrigin: string | undefined, siteUrl?: string): string {
  const fallback = (siteUrl || "https://ehabstore.com").replace(/\/+$/, "");
  if (!rawOrigin) return fallback;
  try {
    const parsed = new URL(rawOrigin.trim());
    const allowedHosts = new Set(["ehabstore.com", "www.ehabstore.com", "git-stream-ease.lovable.app"]);
    if (siteUrl) {
      try {
        allowedHosts.add(new URL(siteUrl).hostname);
      } catch {
        /* ignore invalid SITE_URL */
      }
    }
    const isLovableOrPreview =
      parsed.hostname.endsWith(".lovable.app") ||
      parsed.hostname.endsWith(".run.app") ||
      parsed.hostname === "localhost" ||
      parsed.hostname === "127.0.0.1";
    const isAllowed = allowedHosts.has(parsed.hostname) || isLovableOrPreview;
    if (!isAllowed) return fallback;
    if (parsed.protocol !== "https:" && parsed.hostname !== "localhost" && parsed.hostname !== "127.0.0.1") {
      return fallback;
    }
    return parsed.origin;
  } catch {
    return fallback;
  }
}

/**
 * Enforces privilege hierarchy for admin-initiated customer password reset / recovery link generation.
 * Regular admins may only act on standard customer/non-admin accounts; only super_admin may target admins.
 */
export function canManageTargetAccountPassword(
  actorRoles: readonly string[],
  targetRoles: readonly string[],
): { allowed: true } | { allowed: false; reason: string } {
  const actorIsSuper = actorRoles.includes("super_admin");
  const actorIsAdmin = actorIsSuper || actorRoles.includes("admin");
  if (!actorIsAdmin) {
    return { allowed: false, reason: "غير مصرح لك بإدارة كلمات المرور" };
  }

  const targetIsSuper = targetRoles.includes("super_admin");
  const targetIsAdmin = targetRoles.includes("admin");

  if (targetIsSuper && !actorIsSuper) {
    return { allowed: false, reason: "لا يمكن تعديل كلمة مرور حساب المدير الأعلى إلا بواسطة مدير أعلى" };
  }
  if (targetIsAdmin && !actorIsSuper) {
    return { allowed: false, reason: "لا يمكن لمدير عادي تعديل كلمة مرور حساب مدير آخر" };
  }
  return { allowed: true };
}

export type StoreTaxSettings = {
  vatEnabled: boolean;
  vatRate: number;
  vatNumber: string;
};

export const DEFAULT_TAX_SETTINGS: StoreTaxSettings = {
  vatEnabled: false,
  vatRate: 0,
  vatNumber: "",
};

/** Normalizes store VAT/tax configuration without inventing fake VAT numbers. */
export function normalizeTaxSettings(raw: unknown): StoreTaxSettings {
  const obj = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  const vatEnabled = obj["vatEnabled"] === true;
  const rawRate = Number(obj["vatRate"]);
  const vatRate =
    vatEnabled && Number.isFinite(rawRate) && rawRate > 0 && rawRate <= 50
      ? Math.round(rawRate * 100) / 100
      : 0;
  const vatNumber =
    typeof obj["vatNumber"] === "string"
      ? obj["vatNumber"].replace(/[^\d]/g, "").slice(0, 20)
      : "";

  return {
    vatEnabled: vatEnabled && vatRate > 0,
    vatRate: vatEnabled && vatRate > 0 ? vatRate : 0,
    vatNumber,
  };
}

/** Computes tax breakdown for an invoice total given the configured tax settings. */
export function computeInvoiceTaxBreakdown(
  totalAmount: number,
  tax: StoreTaxSettings,
): { taxableAmount: number; vatAmount: number; totalAmount: number; hasValidZatcaVat: boolean } {
  const total = Math.max(0, Number(totalAmount) || 0);
  if (!tax.vatEnabled || tax.vatRate <= 0) {
    return {
      taxableAmount: total,
      vatAmount: 0,
      totalAmount: total,
      hasValidZatcaVat: false,
    };
  }
  const divisor = 1 + tax.vatRate / 100;
  const taxableAmount = total / divisor;
  const vatAmount = total - taxableAmount;
  const hasValidZatcaVat = tax.vatNumber.length === 15;
  return {
    taxableAmount,
    vatAmount,
    totalAmount: total,
    hasValidZatcaVat,
  };
}

/** Builds a clean WhatsApp recovery message using the current store origin (never a hardcoded preview URL). */
export function buildAbandonedCartWhatsappMessage(params: {
  customerName: string;
  items: ReadonlyArray<{ name: string; quantity: number }>;
  total: number;
  currency: string;
  couponCode: string;
  storeOrigin: string;
  storeName?: string;
}): string {
  const storeName = params.storeName?.trim() || "مفتاح الجمال";
  const safeOrigin = params.storeOrigin.replace(/\/+$/, "");
  const cartUrl = safeOrigin ? `${safeOrigin}/cart` : "/cart";
  const itemsList = params.items.map((i) => `• ${i.name} (عدد ${i.quantity})`).join("\n");
  const couponNote = params.couponCode.trim()
    ? `\n\nولأننا نسعد بخدمتك، أرفقنا لك كود خصم خاص (${params.couponCode.trim()}) لإتمام طلبك الآن:`
    : "\n\nيمكنك إكمال طلبك بسهولة عبر الرابط التالي:";

  return `مرحباً أختي/أخي ${params.customerName} 🌸\n\nنود تذكيرك بأنك تركت بعض المنتجات الرائعة في سلة التسوق بمتجر ${storeName}:\n${itemsList}\n\nالإجمالي: ${params.total} ${params.currency}${couponNote}\n${cartUrl}\n\nإذا كنت بحاجة لأي استشارة بخصوص المنتجات، نحن هنا لمساعدتك دائماً!`;
}

/** Allowed routes for restricted staff roles (editor, editor_add_only, viewer). */
export const RESTRICTED_STAFF_ALLOWED_PATHS = [
  "/admin/orders",
  "/admin/products",
  "/admin/delivery",
  "/admin/payments",
  "/admin/content",
  "/admin/banners",
  "/admin/currencies",
] as const;

export function isPathAllowedForRestrictedStaff(pathname: string): boolean {
  return RESTRICTED_STAFF_ALLOWED_PATHS.some(
    (p) => pathname === p || pathname.startsWith(`${p}/`),
  );
}
