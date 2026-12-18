import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { createWindowRateLimiter } from "@/lib/security/p1-guards";
import { normalizeSupabaseRuntimeEnv } from "@/lib/supabase-runtime.server";

const captureLimiter = createWindowRateLimiter(20, 60_000);

const captureSchema = z.object({
  sessionId: z.string().trim().min(6).max(64),
  customerName: z.string().trim().min(2).max(80),
  phone: z.string().trim().min(7).max(20),
  city: z.string().trim().max(60).optional().nullable(),
  total: z.number().nonnegative().max(100_000_000),
  items: z
    .array(
      z.object({
        id: z.string().trim().min(1).max(64),
        name: z.string().trim().min(1).max(160),
        price: z.number().nonnegative().max(100_000_000),
        quantity: z.number().int().min(1).max(99),
        image: z.string().trim().max(500).optional().nullable(),
        sku: z.string().trim().max(80).optional().nullable(),
      }),
    )
    .min(1)
    .max(50),
});

/**
 * يسجّل السلة المتروكة في قاعدة البيانات عندما يبدأ العميل بإدخال بياناته في صفحة إتمام الطلب.
 * يتم تحديث السجل لنفس الجلسة أو رقم الهاتف دون تكرار، وتُعلّم "recovered" تلقائياً عند إتمام الطلب.
 */
export const captureAbandonedCart = createServerFn({ method: "POST" })
  .inputValidator((input: unknown) => captureSchema.parse(input))
  .handler(async ({ data }): Promise<{ ok: boolean }> => {
    const cleanPhone = data.phone.replace(/[^\d+]/g, "").slice(0, 20);
    if (cleanPhone.replace(/\D/g, "").length < 7) return { ok: false };
    if (!captureLimiter.allow(data.sessionId)) return { ok: false };

    normalizeSupabaseRuntimeEnv();
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { optionalCaller } = await import("@/lib/caller.server");
    const caller = await optionalCaller().catch(() => null);

    const now = new Date().toISOString();
    const computedTotal =
      data.total > 0
        ? data.total
        : data.items.reduce((acc, it) => acc + it.price * it.quantity, 0);

    // ابحث عن سلة غير مكتملة لنفس الجلسة أو نفس الهاتف لتحديثها بدلاً من التكرار
    const { data: existing } = await supabaseAdmin
      .from("abandoned_carts")
      .select("id, status")
      .or(`session_id.eq.${data.sessionId},phone.eq.${cleanPhone}`)
      .in("status", ["pending", "contacted"])
      .order("last_updated", { ascending: false })
      .limit(1)
      .maybeSingle();

    if (existing?.id) {
      await supabaseAdmin
        .from("abandoned_carts")
        .update({
          customer_name: data.customerName,
          phone: cleanPhone,
          city: data.city || null,
          items: data.items as unknown as never,
          total: Math.round(computedTotal * 100) / 100,
          session_id: data.sessionId,
          user_id: caller?.userId ?? null,
          last_updated: now,
        })
        .eq("id", existing.id);
      return { ok: true };
    }

    await supabaseAdmin.from("abandoned_carts").insert({
      customer_name: data.customerName,
      phone: cleanPhone,
      city: data.city || null,
      items: data.items as unknown as never,
      total: Math.round(computedTotal * 100) / 100,
      status: "pending",
      session_id: data.sessionId,
      user_id: caller?.userId ?? null,
      created_at: now,
      last_updated: now,
    });

    return { ok: true };
  });
