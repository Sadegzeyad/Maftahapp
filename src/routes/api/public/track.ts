import { createFileRoute } from "@tanstack/react-router";
import { createWindowRateLimiter, sanitizeTrackPath } from "@/lib/security/p1-guards";
import { normalizeSupabaseRuntimeEnv } from "@/lib/supabase-runtime.server";

const trackRateLimiter = createWindowRateLimiter(60, 60_000);

function getClientIpKey(request: Request): string {
  const cf = request.headers.get("cf-connecting-ip")?.trim();
  if (cf) return cf;
  const xff = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  if (xff) return xff;
  return request.headers.get("x-real-ip")?.trim() || "anon";
}

/** يسجل زيارة صفحة: الدولة من ترويسة الشبكة ونوع الجهاز من المتصفح */
export const Route = createFileRoute("/api/public/track")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        try {
          const contentLength = Number(request.headers.get("content-length") || 0);
          if (contentLength > 4096) {
            return new Response("payload too large", { status: 413 });
          }

          if (!trackRateLimiter.allow(getClientIpKey(request))) {
            return new Response("rate limited", { status: 429 });
          }

          const body = (await request.json().catch(() => null)) as {
            path?: unknown;
            referrer?: unknown;
            sessionId?: unknown;
          } | null;

          const path = sanitizeTrackPath(body?.path);
          if (!path) {
            return new Response("skipped", { status: 200 });
          }

          const ua = (request.headers.get("user-agent") ?? "").toLowerCase();
          const device = /tablet|ipad/.test(ua)
            ? "تابلت"
            : /mobile|android|iphone|ipod/.test(ua)
              ? "جوال"
              : "كمبيوتر";
          const countryHeader =
            request.headers.get("cf-ipcountry") ?? request.headers.get("x-country-code") ?? "";
          const country = /^[A-Z]{2}$/.test(countryHeader) ? countryHeader : null;

          const referrer =
            typeof body?.referrer === "string"
              ? body.referrer.replace(/[\r\n\0]/g, "").slice(0, 500) || null
              : null;
          const sessionId =
            typeof body?.sessionId === "string"
              ? body.sessionId.replace(/[^A-Za-z0-9_-]/g, "").slice(0, 64) || null
              : null;

          normalizeSupabaseRuntimeEnv();
          const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
          await supabaseAdmin.from("page_views").insert({
            path,
            referrer,
            session_id: sessionId,
            country,
            device,
          });
          return new Response("ok", { status: 200 });
        } catch {
          return new Response("ok", { status: 200 });
        }
      },
    },
  },
});
