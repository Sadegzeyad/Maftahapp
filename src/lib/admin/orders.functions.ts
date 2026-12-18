import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireAdminCaller } from "@/lib/caller.server";
import {
  getPageRange,
  getTotalPages,
  normalizePage,
  normalizePageSize,
} from "@/lib/admin/pagination";
import type { PaginatedResult } from "@/lib/admin/types";
import { isMissingColumnError } from "@/lib/order-lookup";

export type AdminOrderRow = {
  id: string;
  order_number: number;
  customer_name: string;
  phone: string;
  city: string | null;
  status: string;
  payment_status: string;
  total: number;
  currency_label: string;
  created_at: string;
  archived_at?: string | null;
};

const ALLOWED_SORT_KEYS = ["created_at", "total", "order_number"] as const;
type AllowedSortKey = (typeof ALLOWED_SORT_KEYS)[number];

export const fetchAdminOrdersPage = createServerFn({ method: "GET" })
  .inputValidator((q: unknown) => {
    const p = (q ?? {}) as {
      page?: number;
      perPage?: number;
      search?: string;
      status?: string;
      paymentStatus?: string;
      dateFilter?: string;
      sortKey?: string;
      sortDirection?: string;
      archivedOnly?: boolean;
    };

    const page = normalizePage(p.page);
    const perPage = normalizePageSize(p.perPage);
    const search = String(p.search ?? "")
      .replace(/[,()*%\\:."]/g, " ")
      .trim()
      .slice(0, 100);
    const status = String(p.status ?? "all")
      .trim()
      .slice(0, 50);
    const paymentStatus = String(p.paymentStatus ?? "all")
      .trim()
      .slice(0, 50);
    const dateFilter = String(p.dateFilter ?? "all")
      .trim()
      .slice(0, 20);

    const sortKey: AllowedSortKey = ALLOWED_SORT_KEYS.includes(p.sortKey as AllowedSortKey)
      ? (p.sortKey as AllowedSortKey)
      : "created_at";

    const sortDirection: "asc" | "desc" = p.sortDirection === "asc" ? "asc" : "desc";
    const archivedOnly = Boolean(p.archivedOnly);

    return {
      page,
      perPage,
      search,
      status,
      paymentStatus,
      dateFilter,
      sortKey,
      sortDirection,
      archivedOnly,
    };
  })
  .handler(async ({ data }): Promise<PaginatedResult<AdminOrderRow>> => {
    await requireAdminCaller();
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    const { from, to } = getPageRange(data.page, data.perPage);

    const buildQuery = (withArchiveColumn: boolean) => {
      const cols = withArchiveColumn
        ? "id,order_number,customer_name,phone,city,status,payment_status,total,currency_label,created_at,archived_at"
        : "id,order_number,customer_name,phone,city,status,payment_status,total,currency_label,created_at";

      let q = supabaseAdmin
        .from("orders")
        .select(cols, { count: "exact" })
        .order(data.sortKey, { ascending: data.sortDirection === "asc" })
        .range(from, to);

      if (withArchiveColumn) {
        if (data.archivedOnly) {
          q = q.not("archived_at" as never, "is", null);
        } else {
          q = q.is("archived_at" as never, null);
        }
      }

      if (data.status && data.status !== "all") {
        q = q.eq("status", data.status as never);
      }

      if (data.paymentStatus && data.paymentStatus !== "all") {
        q = q.eq("payment_status", data.paymentStatus as never);
      }

      if (data.dateFilter === "today") {
        const today = new Date();
        today.setHours(0, 0, 0, 0);
        q = q.gte("created_at", today.toISOString());
      } else if (data.dateFilter === "week") {
        const weekAgo = new Date();
        weekAgo.setDate(weekAgo.getDate() - 7);
        q = q.gte("created_at", weekAgo.toISOString());
      } else if (data.dateFilter === "month") {
        const monthAgo = new Date();
        monthAgo.setDate(monthAgo.getDate() - 30);
        q = q.gte("created_at", monthAgo.toISOString());
      }

      if (data.search) {
        const searchNum = parseInt(data.search, 10);
        if (!isNaN(searchNum) && String(searchNum) === data.search) {
          q = q.or(
            `order_number.eq.${searchNum},customer_name.ilike.%${data.search}%,phone.ilike.%${data.search}%`,
          );
        } else {
          q = q.or(`customer_name.ilike.%${data.search}%,phone.ilike.%${data.search}%`);
        }
      }

      return q;
    };

    let { data: rows, error, count } = await buildQuery(true);
    if (error && isMissingColumnError(error, "archived_at")) {
      if (data.archivedOnly) {
        return { rows: [], total: 0, page: data.page, perPage: data.perPage, totalPages: 1 };
      }
      const fallback = await buildQuery(false);
      rows = fallback.data;
      error = fallback.error;
      count = fallback.count;
    }

    if (error) {
      console.error("[fetchAdminOrdersPage] Supabase error:", error.message);
      throw new Error("تعذر جلب الطلبات من الخادم.");
    }

    const total = Number(count ?? 0);
    const totalPages = getTotalPages(total, data.perPage);

    return {
      rows: (rows as unknown as AdminOrderRow[]) ?? [],
      total,
      page: data.page,
      perPage: data.perPage,
      totalPages,
    };
  });

const archiveOrderSchema = z.object({
  orderId: z.string().uuid(),
  reason: z.string().trim().max(300).optional(),
});

/** أرشفة طلب (بدلاً من الحذف النهائي) مع تسجيل العملية في سجل التدقيق الإداري. */
export const archiveAdminOrder = createServerFn({ method: "POST" })
  .inputValidator((input: unknown) => archiveOrderSchema.parse(input))
  .handler(async ({ data }): Promise<{ ok: true; archivedAt: string }> => {
    const caller = await requireAdminCaller();
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { recordAdminAudit } = await import("@/lib/admin/audit.server");

    const { data: order } = await supabaseAdmin
      .from("orders")
      .select("id, order_number, status, total")
      .eq("id", data.orderId)
      .maybeSingle();
    if (!order) {
      throw new Error("الطلب غير موجود");
    }

    const archivedAt = new Date().toISOString();
    const { error } = await supabaseAdmin
      .from("orders")
      .update({
        archived_at: archivedAt,
        archived_by: caller.userId,
      } as never)
      .eq("id", data.orderId);

    if (error) {
      if (isMissingColumnError(error, "archived_at")) {
        throw new Error(
          "ميزة أرشفة الطلبات تحتاج تنفيذ تحديث قاعدة البيانات (003_batch_b_security_singleton_archive.sql) أولاً.",
        );
      }
      throw new Error("تعذر أرشفة الطلب حالياً.");
    }

    await recordAdminAudit({
      actorId: caller.userId,
      action: "order_archived",
      targetTable: "orders",
      targetId: data.orderId,
      details: {
        order_number: order.order_number,
        previous_status: order.status,
        total: order.total,
        reason: data.reason ?? null,
        archived_at: archivedAt,
      },
    });

    return { ok: true, archivedAt };
  });

/** استعادة طلب مؤرشف إلى القوائم النشطة مع تسجيل العملية في سجل التدقيق. */
export const restoreAdminOrder = createServerFn({ method: "POST" })
  .inputValidator((input: unknown) => z.object({ orderId: z.string().uuid() }).parse(input))
  .handler(async ({ data }): Promise<{ ok: true }> => {
    const caller = await requireAdminCaller();
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { recordAdminAudit } = await import("@/lib/admin/audit.server");

    const { data: order } = await supabaseAdmin
      .from("orders")
      .select("id, order_number")
      .eq("id", data.orderId)
      .maybeSingle();
    if (!order) {
      throw new Error("الطلب غير موجود");
    }

    const { error } = await supabaseAdmin
      .from("orders")
      .update({
        archived_at: null,
        archived_by: null,
      } as never)
      .eq("id", data.orderId);

    if (error) {
      throw new Error("تعذر استعادة الطلب المؤرشف.");
    }

    await recordAdminAudit({
      actorId: caller.userId,
      action: "order_restored",
      targetTable: "orders",
      targetId: data.orderId,
      details: { order_number: order.order_number },
    });

    return { ok: true };
  });

