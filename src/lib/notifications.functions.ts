import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { assertAdminContext, assertStaffContext } from "@/lib/admin-guard.server";
import { normalizeSupabaseRuntimeEnv } from "@/lib/supabase-runtime.server";

const LOGS_KEY = "admin_web_notifications_log";

export type NotificationCampaignLog = {
  id: string;
  title: string;
  body: string;
  url: string;
  sentAt: string;
  sentBy: string | null;
  deliveryMode: "local_preview" | "saved_record";
};

const createLogSchema = z.object({
  title: z.string().trim().min(1).max(160),
  body: z.string().trim().min(1).max(500),
  url: z
    .string()
    .trim()
    .max(300)
    .refine((v) => v === "" || v.startsWith("/") || v.startsWith("https://"), "رابط غير صالح"),
  localPreviewShown: z.boolean(),
});

async function readLogsRaw(): Promise<NotificationCampaignLog[]> {
  normalizeSupabaseRuntimeEnv();
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { data } = await supabaseAdmin
    .from("site_settings")
    .select("value")
    .eq("key", LOGS_KEY)
    .maybeSingle();
  if (!data?.value) return [];
  try {
    const parsed = JSON.parse(data.value);
    return Array.isArray(parsed) ? (parsed as NotificationCampaignLog[]).slice(0, 50) : [];
  } catch {
    return [];
  }
}

export const getNotificationLogsServer = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<NotificationCampaignLog[]> => {
    await assertStaffContext(context, "غير مصرح بقراءة سجل الإشعارات");
    return readLogsRaw();
  });

export const saveNotificationLogServer = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => createLogSchema.parse(input))
  .handler(async ({ data, context }): Promise<NotificationCampaignLog[]> => {
    await assertAdminContext(context, "غير مصرح بتسجيل حملات الإشعارات");
    normalizeSupabaseRuntimeEnv();
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    const existing = await readLogsRaw();
    const actorEmail = (context.claims as { email?: string } | null)?.email ?? null;
    const entry: NotificationCampaignLog = {
      id: `notif-${crypto.randomUUID().slice(0, 8)}`,
      title: data.title,
      body: data.body,
      url: data.url || "/",
      sentAt: new Date().toISOString(),
      sentBy: actorEmail,
      deliveryMode: data.localPreviewShown ? "local_preview" : "saved_record",
    };

    const next = [entry, ...existing].slice(0, 30);
    const { error } = await supabaseAdmin.from("site_settings").upsert(
      {
        key: LOGS_KEY,
        value: JSON.stringify(next),
        group: "notifications",
        description: "سجل حملات ومعاينات إشعارات الويب في لوحة التحكم",
      },
      { onConflict: "key" },
    );
    if (error) throw new Error(error.message);

    const { recordAdminAudit } = await import("@/lib/admin/audit.server");
    await recordAdminAudit({
      actorId: context.userId,
      actorEmail,
      action: "notification_campaign_logged",
      targetTable: "site_settings",
      targetId: LOGS_KEY,
      details: { title: entry.title, deliveryMode: entry.deliveryMode },
    });

    return next;
  });

export const clearNotificationLogsServer = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<{ ok: true }> => {
    await assertAdminContext(context, "غير مصرح بمسح سجل الإشعارات");
    normalizeSupabaseRuntimeEnv();
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    const { error } = await supabaseAdmin.from("site_settings").upsert(
      {
        key: LOGS_KEY,
        value: "[]",
        group: "notifications",
        description: "سجل حملات ومعاينات إشعارات الويب في لوحة التحكم",
      },
      { onConflict: "key" },
    );
    if (error) throw new Error(error.message);
    return { ok: true };
  });
