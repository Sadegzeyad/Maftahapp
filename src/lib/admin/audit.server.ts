import { buildAuditDetailsPayload } from "@/lib/security/p0-guards";
import { normalizeSupabaseRuntimeEnv } from "@/lib/supabase-runtime.server";

export type AuditActionType =
  | "order_status_changed"
  | "order_archived"
  | "order_restored"
  | "order_deleted"
  | "legacy_receipts_copied_private"
  | "legacy_receipts_removed_public"
  | "product_created"
  | "product_updated"
  | "product_deleted"
  | "inventory_updated"
  | "settings_updated"
  | "assistant_settings_updated"
  | "product_costs_updated"
  | "secrets_status_viewed"
  | "loyalty_points_adjusted"
  | "coupon_created"
  | "coupon_deleted"
  | "drive_database_exported"
  | "drive_database_restored"
  | "customer_recovery_link_generated"
  | "customer_password_reset"
  | "auth_users_exported"
  | "auth_users_imported"
  | "notification_campaign_logged";

export type RecordAuditParams = {
  actorId?: string | null;
  actorEmail?: string | null;
  action: AuditActionType | string;
  targetTable?: string | null;
  targetId?: string | null;
  details?: Record<string, unknown> | null;
  ip?: string | null;
};

/**
 * تسجل عملية إدارية في سجل التدقيق admin_audit_log.
 * تعمل داخل الخادم فقط ولا تسرب استثناءات قد توقف سير العمل الأساسي.
 */
export async function recordAdminAudit(params: RecordAuditParams): Promise<void> {
  try {
    normalizeSupabaseRuntimeEnv();
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    const sanitizedDetails = buildAuditDetailsPayload({
      targetTable: params.targetTable,
      targetId: params.targetId,
      ip: params.ip,
      details: params.details,
    });

    const { error } = await supabaseAdmin.from("admin_audit_log").insert({
      actor_id: params.actorId ?? null,
      actor_email: params.actorEmail ?? null,
      action: params.action,
      details: sanitizedDetails as never,
    });

    if (error) {
      console.warn("[AdminAudit] Failed to insert audit log:", error.message);
    }
  } catch (err) {
    console.error("[AdminAudit] Unexpected error while recording audit:", err);
  }
}
