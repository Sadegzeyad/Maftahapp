import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import {
  getYemeniPhoneVariants,
  phonesMatch,
  toWesternDigits,
} from "@/lib/yemen";
import {
  buildOrderActivityLog,
  canEditDeliveryNote,
  type OrderActivityEvent,
} from "@/lib/order-tracking-helpers";
import {
  isMissingColumnError,
  selectAuthorizedOrderCandidate,
} from "@/lib/order-lookup";

export type OrderItemSummary = {
  product_id?: string | null;
  product_name: string;
  quantity: number;
  price?: number | null;
  color_name?: string | null;
  size_name?: string | null;
  image?: string | null;
};

export type MyOrder = {
  id: string;
  order_number: number;
  status: string;
  payment_status?: string | null;
  customer_name?: string | null;
  total: number;
  delivery_fee?: number;
  discount?: number;
  currency_label: string;
  created_at: string;
  updated_at?: string;
  city?: string | null;
  district?: string | null;
  address?: string | null;
  payment_method?: string | null;
  notes?: string | null;
  public_token?: string | null;
  events: OrderActivityEvent[];
  items: OrderItemSummary[];
};

async function loadOrderActivityMap(
  orderRows: readonly {
    id: string;
    status: string;
    created_at: string;
    updated_at?: string | null;
  }[],
): Promise<Map<string, OrderActivityEvent[]>> {
  const result = new Map<string, OrderActivityEvent[]>();
  if (orderRows.length === 0) return result;

  const ids = orderRows.map((o) => o.id);
  const idSet = new Set(ids);

  const auditByOrder = new Map<string, { status: string; timestamp: string }[]>();
  const waByOrder = new Map<string, { template?: string | null; timestamp: string }[]>();

  try {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const [auditRes, waRes] = await Promise.all([
      supabaseAdmin
        .from("admin_audit_log")
        .select("created_at, details")
        .eq("action", "order_status_changed")
        .order("created_at", { ascending: true })
        .limit(500),
      supabaseAdmin
        .from("whatsapp_messages")
        .select("order_id, template, created_at")
        .in("order_id", ids)
        .order("created_at", { ascending: true })
        .limit(250),
    ]);

    for (const row of auditRes.data ?? []) {
      const details = (row.details ?? null) as Record<string, unknown> | null;
      const targetId = typeof details?.["targetId"] === "string" ? details["targetId"] : null;
      if (!targetId || !idSet.has(targetId)) continue;
      const inner = (details?.["details"] ?? details) as Record<string, unknown> | null;
      const nextStatus =
        typeof inner?.["toStatus"] === "string"
          ? inner["toStatus"]
          : typeof inner?.["nextStatus"] === "string"
            ? inner["nextStatus"]
            : typeof inner?.["status"] === "string"
              ? inner["status"]
              : null;
      if (!nextStatus) continue;
      const list = auditByOrder.get(targetId) ?? [];
      list.push({ status: nextStatus, timestamp: row.created_at });
      auditByOrder.set(targetId, list);
    }

    for (const row of waRes.data ?? []) {
      if (!row.order_id || !idSet.has(row.order_id)) continue;
      const list = waByOrder.get(row.order_id) ?? [];
      list.push({ template: row.template, timestamp: row.created_at });
      waByOrder.set(row.order_id, list);
    }
  } catch {
    // Timeline falls back gracefully to created_at / updated_at if auxiliary logs are unavailable
  }

  for (const o of orderRows) {
    result.set(
      o.id,
      buildOrderActivityLog({
        createdAt: o.created_at,
        updatedAt: o.updated_at ?? o.created_at,
        currentStatus: o.status,
        auditEvents: auditByOrder.get(o.id) ?? [],
        waEvents: waByOrder.get(o.id) ?? [],
      }),
    );
  }
  return result;
}

/** طلبات العميل الحالي مرتبطة بحسابه المسجّل. */
export const myOrders = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<MyOrder[]> => {
    // Ownership comes from the order's recorded account, never from an editable profile phone.
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const selectCols =
      "id, order_number, status, payment_status, total, delivery_fee, discount, currency_label, created_at, updated_at, city, district, notes, public_token, order_items(product_id, product_name, quantity, price, color_name, size_name, image)";
    const initialRes = await supabaseAdmin
      .from("orders")
      .select(selectCols)
      .eq("user_id" as never, context.userId as never)
      .is("archived_at" as never, null)
      .order("created_at", { ascending: false })
      .limit(30);

    let data = initialRes.data;
    if (initialRes.error && isMissingColumnError(initialRes.error, "archived_at")) {
      const fallback = await supabaseAdmin
        .from("orders")
        .select(selectCols)
        .eq("user_id" as never, context.userId as never)
        .order("created_at", { ascending: false })
        .limit(30);
      data = fallback.data;
    }

    const rows = (data ?? []) as unknown as (MyOrder & { order_items: OrderItemSummary[] })[];
    const activityMap = await loadOrderActivityMap(rows);

    return rows.map((o) => ({
      id: o.id,
      order_number: o.order_number,
      status: o.status,
      payment_status: o.payment_status ?? null,
      customer_name: null,
      total: Number(o.total),
      delivery_fee: Number(o.delivery_fee || 0),
      discount: Number(o.discount || 0),
      currency_label: o.currency_label,
      created_at: o.created_at,
      updated_at: o.updated_at || o.created_at,
      city: o.city ?? null,
      district: o.district ?? null,
      address: null,
      payment_method: null,
      notes: o.notes ?? null,
      public_token: o.public_token ?? null,
      events: activityMap.get(o.id) ?? [],
      items: o.order_items ?? [],
    }));
  });

const avatarSchema = z.object({ dataUrl: z.string().min(20).max(4_000_000) });

/** رفع صورة البروفايل إلى مخزن المتجر وإرجاع مسارها. */
export const uploadAvatar = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: unknown) => avatarSchema.parse(data))
  .handler(async ({ data, context }): Promise<{ path: string }> => {
    const match = /^data:(image\/[a-zA-Z+]+);base64,(.+)$/.exec(data.dataUrl);
    if (!match) throw new Error("صيغة الصورة غير مدعومة");
    const contentType = match[1] as string;
    const bytes = Buffer.from(match[2] as string, "base64");
    if (bytes.byteLength > 3 * 1024 * 1024) throw new Error("حجم الصورة كبير (الحد 3MB)");
    const ext = (contentType.split("/")[1] || "jpg").replace(/[^a-z0-9]/gi, "");
    const path = `avatars/${context.userId}-${Date.now()}.${ext}`;
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { error } = await supabaseAdmin.storage
      .from("store-images")
      .upload(path, bytes, { contentType, upsert: true });
    if (error) throw new Error(error.message);
    return { path };
  });

const phoneLoginSchema = z.object({
  phone: z.string().trim().min(7).max(20),
  password: z.string().min(6).max(72),
});

export type PhoneLoginResult = { access_token: string; refresh_token: string };

/**
 * دخول برقم الجوال: نطابق الرقم مع الملف الشخصي داخل الخادم ثم ننفّذ الدخول،
 * بحيث لا يُكشف بريد أي عميل للمتصفح.
 */
export const signInWithPhone = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) => phoneLoginSchema.parse(data))
  .handler(async ({ data }): Promise<PhoneLoginResult> => {
    const generic = new Error("بيانات الدخول غير صحيحة");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    // بحث مباشر بالرقم (بكل صيغه اليمنية والسعودية الشائعة) بدل جلب آلاف الحسابات
    const variants = getYemeniPhoneVariants(data.phone);
    const { data: rows } = await supabaseAdmin
      .from("profiles")
      .select("id, phone")
      .in("phone", variants)
      .limit(5);
    const match = ((rows ?? []) as { id: string; phone: string | null }[]).find(
      (r) => r.phone && phonesMatch(r.phone, data.phone),
    );

    let email: string | undefined;
    if (match) {
      const { data: userRes } = await supabaseAdmin.auth.admin.getUserById(match.id);
      email = userRes?.user?.email ?? undefined;
    }

    if (!email) throw generic;

    const { createClient } = await import("@supabase/supabase-js");
    const key = process.env["SUPABASE_PUBLISHABLE_KEY"]!;
    const client = createClient(process.env["SUPABASE_URL"]!, key, {
      auth: { persistSession: false, autoRefreshToken: false },
      global: {
        fetch: (input: RequestInfo | URL, init?: RequestInit) => {
          const h = new Headers(init?.headers);
          if (key.startsWith("sb_") && h.get("Authorization") === `Bearer ${key}`)
            h.delete("Authorization");
          h.set("apikey", key);
          return fetch(input, { ...init, headers: h });
        },
      },
    });

    const { data: session, error } = await client.auth.signInWithPassword({
      email,
      password: data.password,
    });
    if (error || !session.session) throw generic;
    return {
      access_token: session.session.access_token,
      refresh_token: session.session.refresh_token,
    };
  });

const trackSchema = z.object({
  orderNumber: z
    .union([z.number(), z.string()])
    .transform((val) => {
      const digits = toWesternDigits(String(val)).replace(/\D/g, "");
      const n = parseInt(digits, 10);
      return Number.isFinite(n) ? n : 0;
    })
    .pipe(z.number().int().positive()),
  phone: z.string().min(4).max(40),
  token: z.string().trim().regex(/^[0-9a-f]{8,64}$/i).optional(),
});

export type TrackedOrder = {
  id: string;
  order_number: number;
  status: string;
  payment_status?: string | null;
  customer_name?: string | null;
  total: number;
  delivery_fee?: number;
  discount?: number;
  currency_label: string;
  created_at: string;
  updated_at: string;
  city: string;
  district: string | null;
  address?: string | null;
  payment_method?: string | null;
  notes?: string | null;
  public_token?: string | null;
  events: OrderActivityEvent[];
  items: OrderItemSummary[];
};

/** متابعة الطلب للزائر برقم الطلب ورقم الجوال (بدون تسجيل دخول). */
export const trackOrder = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) => trackSchema.parse(data))
  .handler(async ({ data }): Promise<TrackedOrder | null> => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    type TrackRow = {
      id: string;
      order_number: number;
      legacy_order_number?: number | null;
      archived_at?: string | null;
      status: string;
      payment_status?: string | null;
      total: number;
      delivery_fee?: number | null;
      discount?: number | null;
      currency_label?: string | null;
      created_at: string;
      updated_at: string;
      city: string;
      district: string | null;
      notes?: string | null;
      phone: string;
      public_token: string | null;
      user_id: string | null;
      order_items: OrderItemSummary[];
    };

    const fullCols =
      "id, order_number, legacy_order_number, archived_at, status, payment_status, total, delivery_fee, discount, currency_label, created_at, updated_at, city, district, notes, phone, public_token, user_id, order_items(product_id, product_name, quantity, price, color_name, size_name, image)";
    const baseCols =
      "id, order_number, status, payment_status, total, delivery_fee, discount, currency_label, created_at, updated_at, city, district, notes, phone, public_token, user_id, order_items(product_id, product_name, quantity, price, color_name, size_name, image)";

    let { data: rows, error } = await supabaseAdmin
      .from("orders")
      .select(fullCols)
      .or(`order_number.eq.${data.orderNumber},legacy_order_number.eq.${data.orderNumber}`)
      .is("archived_at" as never, null)
      .limit(10);

    if (
      error &&
      (isMissingColumnError(error, "legacy_order_number") || isMissingColumnError(error, "archived_at"))
    ) {
      const fallback = await supabaseAdmin
        .from("orders")
        .select(baseCols)
        .eq("order_number", data.orderNumber)
        .limit(10);
      rows = fallback.data as typeof rows;
      error = fallback.error;
    }

    if (error) {
      console.error("trackOrder database error:", error);
      return null;
    }
    const candidates = (rows ?? []) as unknown as TrackRow[];
    if (candidates.length === 0) return null;

    // أولاً: نحاول المطابقة بالرمز السري + الهاتف؛ وإن لم يُطابق نتحقق من هوية المتصل (صاحب الطلب أو المدير).
    let match = selectAuthorizedOrderCandidate(
      candidates,
      {
        orderNumber: data.orderNumber,
        phone: data.phone,
        token: data.token,
        requirePhoneMatch: true,
      },
      phonesMatch,
    );

    if (!match) {
      const { optionalCaller } = await import("@/lib/caller.server");
      const caller = await optionalCaller();
      match = selectAuthorizedOrderCandidate(
        candidates,
        {
          orderNumber: data.orderNumber,
          phone: data.phone,
          token: data.token,
          caller,
          requirePhoneMatch: true,
        },
        phonesMatch,
      );
    }

    if (!match) return null;
    const { order: r, tokenOk } = match;

    const activityMap = await loadOrderActivityMap([r]);

    return {
      id: r.id,
      order_number: r.order_number,
      status: r.status,
      payment_status: r.payment_status ?? null,
      // لا نعيد الاسم أو العنوان التفصيلي أو طريقة الدفع لصفحة التتبع العامة.
      customer_name: null,
      total: Number(r.total),
      delivery_fee: Number(r.delivery_fee || 0),
      discount: Number(r.discount || 0),
      currency_label: r.currency_label || "ر.ي",
      created_at: r.created_at,
      updated_at: r.updated_at,
      city: r.city,
      district: r.district,
      address: null,
      payment_method: null,
      notes: r.notes ?? null,
      public_token: tokenOk ? r.public_token : null,
      events: activityMap.get(r.id) ?? [],
      items: (r.order_items ?? []).map((i) => ({
        product_id: i.product_id ?? null,
        product_name: i.product_name,
        quantity: i.quantity,
        price: i.price ?? null,
        color_name: i.color_name ?? null,
        size_name: i.size_name ?? null,
        image: i.image ?? null,
      })),
    };
  });

const deliveryNoteSchema = z.object({
  orderNumber: z.number().int().positive(),
  phone: z.string().trim().max(40).optional(),
  token: z.string().trim().regex(/^[0-9a-f]{8,64}$/i).optional(),
  note: z.string().trim().max(300, "ملاحظة التوصيل يجب ألا تتجاوز 300 حرف"),
});

/** تحديث ملاحظة التوصيل للطلب قبل خروجه للشحن بعد التحقق الصارم من الملكية. */
export const updateOrderDeliveryNote = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) => deliveryNoteSchema.parse(data))
  .handler(async ({ data }): Promise<{ ok: true; notes: string | null }> => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    type NoteRow = {
      id: string;
      order_number: number;
      legacy_order_number?: number | null;
      archived_at?: string | null;
      status: string;
      phone: string;
      public_token: string | null;
      user_id: string | null;
    };

    let { data: rows, error } = await supabaseAdmin
      .from("orders")
      .select("id, order_number, legacy_order_number, archived_at, status, phone, public_token, user_id")
      .or(`order_number.eq.${data.orderNumber},legacy_order_number.eq.${data.orderNumber}`)
      .is("archived_at" as never, null)
      .limit(10);

    if (
      error &&
      (isMissingColumnError(error, "legacy_order_number") || isMissingColumnError(error, "archived_at"))
    ) {
      const fallback = await supabaseAdmin
        .from("orders")
        .select("id, order_number, status, phone, public_token, user_id")
        .eq("order_number", data.orderNumber)
        .limit(10);
      rows = fallback.data as typeof rows;
      error = fallback.error;
    }

    const candidates = (rows ?? []) as unknown as NoteRow[];
    if (error || candidates.length === 0) {
      throw new Error("تعذر العثور على الطلب");
    }

    let match = selectAuthorizedOrderCandidate(
      candidates,
      {
        orderNumber: data.orderNumber,
        phone: data.phone,
        token: data.token,
        requirePhoneMatch: Boolean(data.token),
      },
      phonesMatch,
    );

    if (!match) {
      const { optionalCaller } = await import("@/lib/caller.server");
      const caller = await optionalCaller();
      match = selectAuthorizedOrderCandidate(
        candidates,
        {
          orderNumber: data.orderNumber,
          phone: data.phone,
          token: data.token,
          caller,
          requirePhoneMatch: false,
        },
        phonesMatch,
      );
    }

    if (!match) {
      throw new Error("غير مصرح بتعديل ملاحظات هذا الطلب");
    }

    const row = match.order;

    if (!canEditDeliveryNote(row.status)) {
      throw new Error("لا يمكن تعديل ملاحظة التوصيل بعد خروج الشحنة للتوصيل");
    }

    const cleanNote = data.note.trim() || null;
    const { error: updateErr } = await supabaseAdmin
      .from("orders")
      .update({ notes: cleanNote })
      .eq("id", row.id);

    if (updateErr) {
      throw new Error("تعذر حفظ ملاحظة التوصيل حالياً");
    }

    return { ok: true, notes: cleanNote };
  });

const reorderSchema = z.object({
  productIds: z.array(z.string().uuid()).min(1).max(30),
});

export type LiveReorderProduct = {
  id: string;
  name: string;
  slug: string;
  price: number;
  image: string | null;
  stock: number;
};

/** جلب الأسعار والتوفر الحالي للمنتجات عند إعادة الطلب السريع (لا يعتمد على الأسعار القديمة). */
export const resolveReorderItems = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) => reorderSchema.parse(data))
  .handler(async ({ data }): Promise<LiveReorderProduct[]> => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const uniqueIds = Array.from(new Set(data.productIds));
    const { data: rows, error } = await supabaseAdmin
      .from("products")
      .select("id, name, slug, price, discount_price, images, stock, status")
      .in("id", uniqueIds)
      .eq("status", true);

    if (error || !rows) return [];

    return rows
      .filter((p) => (p.stock ?? 0) > 0)
      .map((p) => ({
        id: p.id,
        name: p.name,
        slug: p.slug,
        price:
          p.discount_price != null && Number(p.discount_price) > 0
            ? Number(p.discount_price)
            : Number(p.price),
        image: Array.isArray(p.images) && p.images.length > 0 ? String(p.images[0]) : null,
        stock: Number(p.stock ?? 0),
      }));
  });

