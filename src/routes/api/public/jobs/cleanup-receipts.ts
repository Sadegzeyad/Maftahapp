import { createFileRoute } from "@tanstack/react-router";
import { authenticateCronRequest } from "@/integrations/supabase/cron-auth";
import { normalizeSupabaseRuntimeEnv } from "@/lib/supabase-runtime.server";

const MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;

/** يحذف إيصالات order-receipts/receipts/* الأقدم من 7 أيام وغير المرتبطة بأي طلب. */
export const Route = createFileRoute("/api/public/jobs/cleanup-receipts")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const authFailure = await authenticateCronRequest(request);
        if (authFailure) return authFailure;

        normalizeSupabaseRuntimeEnv();
        const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
        const bucket = supabaseAdmin.storage.from("order-receipts");
        const cutoff = Date.now() - MAX_AGE_MS;

        const { data: folders, error: listErr } = await bucket.list("receipts", { limit: 1000 });
        if (listErr) {
          console.error("[cleanup-receipts] Failed to list receipts root:", listErr.message);
          return Response.json({ error: "تعذر فحص ملفات الإيصالات" }, { status: 500 });
        }

        const candidates: string[] = [];
        for (const f of folders ?? []) {
          if (f.id) continue; // ملف مباشر وليس مجلد جلسة
          const { data: files } = await bucket.list(`receipts/${f.name}`, { limit: 100 });
          for (const x of files ?? []) {
            const t = new Date(x.created_at ?? Date.now()).getTime();
            if (x.id && t < cutoff) candidates.push(`receipts/${f.name}/${x.name}`);
          }
        }
        if (!candidates.length) return Response.json({ deleted: 0 });

        // Match both prefixed ("order-receipts/receipts/...") and unprefixed ("receipts/...") stored references
        const linked = new Set<string>();
        for (let i = 0; i < candidates.length; i += 100) {
          const slice = candidates.slice(i, i + 100);
          const refs = slice.flatMap((p) => [`order-receipts/${p}`, p]);
          const { data, error: queryErr } = await supabaseAdmin
            .from("orders")
            .select("receipt_url")
            .in("receipt_url", refs);
          if (queryErr) {
            console.error("[cleanup-receipts] Failed to check linked orders:", queryErr.message);
            return Response.json({ error: "تعذر التحقق من الطلبات المرتبطة" }, { status: 500 });
          }
          for (const o of data ?? []) {
            if (!o.receipt_url) continue;
            const normalized = o.receipt_url.startsWith("order-receipts/")
              ? o.receipt_url.slice("order-receipts/".length)
              : o.receipt_url.replace(/^\/+/, "");
            linked.add(normalized);
          }
        }

        const orphans = candidates.filter((p) => !linked.has(p));
        if (orphans.length) {
          const { error: removeErr } = await bucket.remove(orphans);
          if (removeErr) {
            console.error("[cleanup-receipts] Failed to remove orphan receipts:", removeErr.message);
            return Response.json({ error: "تعذر حذف الإيصالات غير المرتبطة" }, { status: 500 });
          }
        }
        return Response.json({ deleted: orphans.length });
      },
    },
  },
});
