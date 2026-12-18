import { createServerFn } from "@tanstack/react-start";
import { requireAdminCaller } from "@/lib/caller.server";
import {
  getPageRange,
  getTotalPages,
  normalizePage,
  normalizePageSize,
} from "@/lib/admin/pagination";
import type { PaginatedResult } from "@/lib/admin/types";
import { normalizeAuditLogRow, type NormalizedAuditRow } from "@/lib/security/p0-guards";
import { normalizeSupabaseRuntimeEnv } from "@/lib/supabase-runtime.server";

export type AuditLogRow = NormalizedAuditRow;

export const ACTION_LABELS: Record<string, string> = {
  order_status_changed: "تعديل حالة طلب",
  order_deleted: "حذف طلب",
  product_created: "إضافة منتج جديد",
  product_updated: "تعديل بيانات منتج",
  product_deleted: "حذف منتج",
  inventory_updated: "تعديل مخزون المنتجات",
  settings_updated: "تحديث إعدادات المتجر",
  assistant_settings_updated: "تحديث إعدادات المساعد الذكي",
  product_costs_updated: "تحديث أسعار تكلفة الموردين",
  secrets_status_viewed: "فحص حالة المتغيرات البيئية",
  loyalty_points_adjusted: "تعديل نقاط ولاء العميل",
  coupon_created: "إنشاء قسيمة تخفيض",
  coupon_deleted: "حذف قسيمة تخفيض",
  drive_database_exported: "تصدير قاعدة البيانات إلى Drive",
  drive_database_restored: "استعادة قاعدة البيانات من Drive",
  customer_recovery_link_generated: "توليد رابط استعادة حساب عميل",
  customer_password_reset: "إعادة تعيين كلمة مرور عميل",
  notification_campaign_logged: "تسجيل حملة إشعارات ويب",
};

export const fetchAdminAuditLogs = createServerFn({ method: "GET" })
  .inputValidator((input?: unknown) => {
    const p = (input ?? {}) as {
      page?: number;
      perPage?: number;
      action?: string;
      search?: string;
      days?: number;
    };

    const page = normalizePage(p.page);
    const perPage = normalizePageSize(p.perPage);
    const action = String(p.action ?? "all").trim();
    const search = String(p.search ?? "")
      .trim()
      .slice(0, 100);
    const days = Math.max(1, Math.min(365, Number(p.days || 30)));

    return { page, perPage, action, search, days };
  })
  .handler(async ({ data }): Promise<PaginatedResult<AuditLogRow>> => {
    await requireAdminCaller();
    normalizeSupabaseRuntimeEnv();
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    const { from, to } = getPageRange(data.page, data.perPage);
    const sinceDate = new Date(Date.now() - data.days * 24 * 60 * 60 * 1000).toISOString();

    let q = supabaseAdmin
      .from("admin_audit_log")
      .select("id,actor_id,actor_email,action,details,created_at", {
        count: "exact",
      })
      .gte("created_at", sinceDate)
      .order("created_at", { ascending: false })
      .range(from, to);

    if (data.action && data.action !== "all") {
      q = q.eq("action", data.action);
    }

    const term = data.search
      ? String(data.search)
          .replace(/[^\p{L}\p{N}\s@._-]/gu, "")
          .slice(0, 100)
      : "";
    if (term) {
      q = q.or(`action.ilike.%${term}%,actor_email.ilike.%${term}%`);
    }

    const { data: rows, error, count } = await q;

    if (error) {
      console.warn("[fetchAdminAuditLogs] Query warning:", error.message);
      return {
        rows: [],
        total: 0,
        page: data.page,
        perPage: data.perPage,
        totalPages: 1,
      };
    }

    const total = Number(count ?? 0);
    const totalPages = getTotalPages(total, data.perPage);

    return {
      rows: (rows ?? []).map((r) => normalizeAuditLogRow(r as unknown as Record<string, unknown>)),
      total,
      page: data.page,
      perPage: data.perPage,
      totalPages,
    };
  });
