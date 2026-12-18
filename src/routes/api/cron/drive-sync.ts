import { createFileRoute } from "@tanstack/react-router";
import {
  runDriveSync,
  readAutoSync,
  writeAutoSync,
  appendSyncLog,
  alertSyncFailure,
} from "@/lib/google-drive-sync.server";
import { continueBackgroundDriveSync } from "@/lib/drive-media.server";
import { verifyCronBearerHeader } from "@/lib/security/p1-guards";
import { normalizeSupabaseRuntimeEnv } from "@/lib/supabase-runtime.server";

const json = (data: unknown, init?: ResponseInit) => Response.json(data, init);

async function handleDriveSync({ request }: { request: Request }) {
  const url = new URL(request.url);
  // Reject secrets passed in query strings so credentials never leak into access logs or referrers
  if (url.searchParams.has("secret")) {
    return json(
      { error: "استخدم ترويسة Authorization: Bearer بدلاً من تمرير المفتاح في الرابط" },
      { status: 400 },
    );
  }

  const authCheck = verifyCronBearerHeader(request.headers.get("authorization"), process.env);
  if (!authCheck.ok) {
    return json({ error: authCheck.error }, { status: authCheck.status });
  }

  normalizeSupabaseRuntimeEnv();

  try {
    // 1) استئناف أي عملية رفع صور قائمة في الخلفية (توقفت بعد إغلاق المتصفح أو انتهاء المهلة)
    const queued = await continueBackgroundDriveSync();
    if (queued.handled) {
      await appendSyncLog({
        at: new Date().toISOString(),
        uploaded: queued.uploaded,
        failed: queued.failed,
        remaining: queued.remaining,
        ...(queued.failed > 0 && queued.status === "partial"
          ? { error: `مزامنة خلفية جزئية (${queued.failed} فاشلة)` }
          : {}),
      }).catch(() => {});
      return json({ ok: true, mode: "queued_sync", result: queued });
    }
    if (queued.reason === "operation_running") {
      return json({ ok: true, skipped: "operation_running" });
    }

    // 2) المزامنة الدورية المجدولة
    const s = await readAutoSync();
    const force = url.searchParams.get("force") === "1";
    if (!force) {
      if (!s.enabled) return json({ ok: true, skipped: "disabled" });
      const last = s.lastRun ? new Date(s.lastRun).getTime() : 0;
      if (Date.now() - last < s.hours * 3600_000 - 60_000) {
        return json({ ok: true, skipped: "not_due" });
      }
    }
    const result = await runDriveSync({ batchSize: s.batchSize });
    // إن بقيت صور، لا نحدّث وقت آخر مزامنة حتى تكمل الدفعات التالية
    if (result.remainingImages === 0) await writeAutoSync({ ...s, lastRun: result.timestamp });
    return json({ ok: true, mode: "scheduled_sync", result });
  } catch (e: unknown) {
    const message = e instanceof Error ? e.message : "خطأ غير متوقع أثناء المزامنة";
    console.error("[cron/drive-sync] Sync failed:", message);
    await appendSyncLog({
      at: new Date().toISOString(),
      uploaded: 0,
      failed: 0,
      remaining: -1,
      error: message.slice(0, 300),
    }).catch(() => {});
    await alertSyncFailure(message.slice(0, 300)).catch(() => {});
    return json({ ok: false, error: "تعذرت المزامنة المجدولة مع Google Drive" }, { status: 500 });
  }
}

export const Route = createFileRoute("/api/cron/drive-sync")({
  server: {
    handlers: {
      GET: async ({ request }) => handleDriveSync({ request }),
      POST: async ({ request }) => handleDriveSync({ request }),
    },
  },
});
