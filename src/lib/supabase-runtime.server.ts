export type SupabaseRuntimeEnv = Record<string, string | undefined>;

export type SupabaseRuntimeConfig = {
  url: string | null;
  publishableKey: string | null;
  serviceRoleKey: string | null;
};

function firstValue(...values: unknown[]): string | null {
  for (const value of values) {
    if (typeof value === "string" && value.trim()) return value.trim();
  }
  return null;
}

function asEnv(value: unknown): SupabaseRuntimeEnv {
  return value !== null && typeof value === "object"
    ? (value as SupabaseRuntimeEnv)
    : {};
}

/** قراءة موحدة وآمنة؛ المفتاح الإداري لا يقبل أي متغير ببادئة VITE_. */
export function resolveSupabaseRuntimeEnv(env: SupabaseRuntimeEnv): SupabaseRuntimeConfig {
  return {
    url: firstValue(env["SUPABASE_URL"], env["VITE_SUPABASE_URL"]),
    publishableKey: firstValue(
      env["SUPABASE_PUBLISHABLE_KEY"],
      env["VITE_SUPABASE_PUBLISHABLE_KEY"],
      env["VITE_SUPABASE_ANON_KEY"],
    ),
    serviceRoleKey: firstValue(env["SUPABASE_SERVICE_ROLE_KEY"], env["SUPABASE_SECRET_KEY"]),
  };
}

export function getSupabaseAdminEnvError(config: SupabaseRuntimeConfig): string | null {
  const missing = [
    ...(!config.url ? ["SUPABASE_URL (أو VITE_SUPABASE_URL)"] : []),
    ...(!config.serviceRoleKey
      ? ["SUPABASE_SERVICE_ROLE_KEY (أو SUPABASE_SECRET_KEY على الخادم فقط)"]
      : []),
  ];
  if (missing.length === 0) return null;
  return `إعداد الخادم غير مكتمل. المتغيرات الناقصة: ${missing.join("، ")}. للتطوير المحلي أضف القيم إلى .env، وعلى Vercel أضفها من Project Settings → Environment Variables ثم أعد النشر. لا تستخدم بادئة VITE_ مع SUPABASE_SERVICE_ROLE_KEY نهائياً حتى لا يُسرّب المفتاح إلى المتصفح.`;
}

/**
 * يملأ الأسماء القياسية التي تقرأها ملفات التكامل المولّدة، ويُستدعى عند الطلب لا أثناء تحميل الوحدة.
 * لا يطبع أو يعيد أي قيمة سرية إلى المتصفح.
 */
export function normalizeSupabaseRuntimeEnv(hostingEnv?: unknown): SupabaseRuntimeConfig {
  const host = asEnv(hostingEnv);
  const local = asEnv(process.env);
  const config = resolveSupabaseRuntimeEnv({
    SUPABASE_URL: firstValue(local["SUPABASE_URL"], host["SUPABASE_URL"]) ?? undefined,
    VITE_SUPABASE_URL:
      firstValue(local["VITE_SUPABASE_URL"], host["VITE_SUPABASE_URL"]) ?? undefined,
    SUPABASE_PUBLISHABLE_KEY:
      firstValue(local["SUPABASE_PUBLISHABLE_KEY"], host["SUPABASE_PUBLISHABLE_KEY"]) ?? undefined,
    VITE_SUPABASE_PUBLISHABLE_KEY:
      firstValue(local["VITE_SUPABASE_PUBLISHABLE_KEY"], host["VITE_SUPABASE_PUBLISHABLE_KEY"]) ??
      undefined,
    VITE_SUPABASE_ANON_KEY:
      firstValue(local["VITE_SUPABASE_ANON_KEY"], host["VITE_SUPABASE_ANON_KEY"]) ?? undefined,
    SUPABASE_SERVICE_ROLE_KEY:
      firstValue(local["SUPABASE_SERVICE_ROLE_KEY"], host["SUPABASE_SERVICE_ROLE_KEY"]) ?? undefined,
    SUPABASE_SECRET_KEY:
      firstValue(local["SUPABASE_SECRET_KEY"], host["SUPABASE_SECRET_KEY"]) ?? undefined,
  });

  if (config.url) process.env["SUPABASE_URL"] = config.url;
  if (config.publishableKey) process.env["SUPABASE_PUBLISHABLE_KEY"] = config.publishableKey;
  if (config.serviceRoleKey) process.env["SUPABASE_SERVICE_ROLE_KEY"] = config.serviceRoleKey;
  return config;
}

export function requireSupabaseAdminRuntime(): SupabaseRuntimeConfig {
  const config = normalizeSupabaseRuntimeEnv();
  const error = getSupabaseAdminEnvError(config);
  if (error) throw new Error(error);
  return config;
}
