import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { z } from "zod";
import { defaultWaTemplates, fillTemplate, type WaTemplateKey } from "@/lib/wa-templates";

export type WhatsappAutomation = {
  confirm: boolean;
  status: boolean;
  abandoned: boolean;
  templates: Record<WaTemplateKey, string>;
};

export const DEFAULT_WHATSAPP_AUTOMATION: WhatsappAutomation = {
  confirm: true,
  status: true,
  abandoned: false,
  templates: defaultWaTemplates,
};

const KEY = "whatsapp_automation";

async function assertOrderManager(context: {
  supabase: { rpc: (fn: string, args: Record<string, string>) => Promise<{ data: unknown }> };
  userId: string;
}) {
  for (const role of ["super_admin", "admin"]) {
    const { data } = await context.supabase.rpc("has_role", {
      _user_id: context.userId,
      _role: role,
    });
    if (data) return;
  }
  throw new Error("غير مصرح");
}

export const getWhatsappAutomation = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await assertOrderManager(context as never);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data } = await supabaseAdmin
      .from("site_settings")
      .select("value")
      .eq("key", KEY)
      .maybeSingle();
    if (!data?.value) return DEFAULT_WHATSAPP_AUTOMATION;
    try {
      const saved = JSON.parse(data.value) as Partial<WhatsappAutomation>;
      return {
        ...DEFAULT_WHATSAPP_AUTOMATION,
        ...saved,
        templates: { ...defaultWaTemplates, ...saved.templates },
      };
    } catch {
      return DEFAULT_WHATSAPP_AUTOMATION;
    }
  });

export const saveWhatsappAutomation = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: WhatsappAutomation) => input)
  .handler(async ({ data, context }) => {
    await assertOrderManager(context as never);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const value = JSON.stringify(data);
    const { data: current } = await supabaseAdmin
      .from("site_settings")
      .select("id")
      .eq("key", KEY)
      .maybeSingle();
    if (current?.id) {
      await supabaseAdmin.from("site_settings").update({ value }).eq("id", current.id);
    } else {
      await supabaseAdmin.from("site_settings").insert({
        key: KEY,
        value,
        group: "notifications",
        description: "إعدادات وقوالب رسائل واتساب التلقائية",
      });
    }
    return { ok: true };
  });

const ALL_ORDER_STATUSES = [
  "new",
  "reviewing",
  "confirmed",
  "processing",
  "ready",
  "shipped",
  "delivered",
  "completed",
  "cancelled",
  "returned",
  "no_contact",
  "on_hold",
] as const;

const statusSchema = z.object({
  orderId: z.string().uuid(),
  status: z.enum(ALL_ORDER_STATUSES),
  previousStatus: z.enum(ALL_ORDER_STATUSES).optional(),
  origin: z.string().trim().max(200).optional(),
});

const STATUS_TEMPLATE: Partial<Record<(typeof ALL_ORDER_STATUSES)[number], WaTemplateKey>> = {
  confirmed: "confirm",
  processing: "processing",
  shipped: "shipped",
  delivered: "delivered",
};

export const sendAutomaticOrderStatus = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => statusSchema.parse(input))
  .handler(async ({ data, context }) => {
    await assertOrderManager(context as never);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { recordAdminAudit } = await import("@/lib/admin/audit.server");
    const { buildOrderTrackingUrl } = await import("@/lib/order-tracking-helpers");

    const [{ data: row }, { data: saved }] = await Promise.all([
      supabaseAdmin.from("orders").select("*").eq("id", data.orderId).maybeSingle(),
      supabaseAdmin.from("site_settings").select("value").eq("key", KEY).maybeSingle(),
    ]);
    if (!row) return { sent: false };

    // Always persist a verified timestamped status transition for the customer timeline
    await recordAdminAudit({
      actorId: (context as { userId?: string }).userId ?? null,
      action: "order_status_changed",
      targetTable: "orders",
      targetId: row.id,
      details: {
        orderNumber: row.order_number,
        fromStatus: data.previousStatus ?? null,
        toStatus: data.status,
      },
    });

    const key = STATUS_TEMPLATE[data.status];
    if (!key) return { sent: false };

    let config = DEFAULT_WHATSAPP_AUTOMATION;
    try {
      const parsed = saved?.value ? (JSON.parse(saved.value) as Partial<WhatsappAutomation>) : {};
      config = { ...config, ...parsed, templates: { ...config.templates, ...parsed.templates } };
    } catch {
      /* استخدم الإعدادات الافتراضية */
    }
    if (!config.status) return { sent: false };

    const { data: store } = await supabaseAdmin
      .from("store_settings")
      .select("store_name")
      .limit(1)
      .maybeSingle();

    const siteOrigin =
      data.origin || process.env["SITE_URL"] || process.env["PUBLIC_SITE_URL"] || "";
    const trackingUrl = buildOrderTrackingUrl({
      origin: siteOrigin,
      orderNumber: row.order_number,
      phone: row.phone,
      token: row.public_token,
    });

    const body = fillTemplate(config.templates[key], {
      name: row.customer_name,
      order: row.order_number,
      total: `${row.total} ${row.currency_label}`,
      city: row.city,
      store: store?.store_name ?? "متجرنا",
      delivery: `${row.delivery_fee ?? 0} ${row.currency_label}`,
      trackingUrl,
    });
    const { sendWhatsappText } = await import("@/lib/notify.server");
    const sent = await sendWhatsappText(body, row.phone);
    await supabaseAdmin.from("whatsapp_messages").insert({
      order_id: row.id,
      phone: row.phone,
      template: `auto_${key}`,
      body,
    });
    return { sent };
  });

const bulkAuditSchema = z.object({
  orderIds: z.array(z.string().uuid()).min(1).max(100),
  status: z.enum(ALL_ORDER_STATUSES),
});

export const recordBulkOrderStatusAudit = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => bulkAuditSchema.parse(input))
  .handler(async ({ data, context }) => {
    await assertOrderManager(context as never);
    const { recordAdminAudit } = await import("@/lib/admin/audit.server");
    const actorId = (context as { userId?: string }).userId ?? null;
    await Promise.all(
      data.orderIds.map((orderId) =>
        recordAdminAudit({
          actorId,
          action: "order_status_changed",
          targetTable: "orders",
          targetId: orderId,
          details: { toStatus: data.status, bulk: true },
        }),
      ),
    );
    return { ok: true };
  });
