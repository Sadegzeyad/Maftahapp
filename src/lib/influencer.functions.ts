import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

async function assertAdmin() {
  const { requireAdminCaller } = await import("@/lib/caller.server");
  await requireAdminCaller();
}

/** يسمح فقط للمؤثر صاحب الحساب أو للمدير. */
async function assertInfluencerOwner(influencerId: string) {
  const { optionalCaller } = await import("@/lib/caller.server");
  const caller = await optionalCaller();
  if (!caller) throw new Error("يجب تسجيل الدخول");
  if (caller.isAdmin) return;
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { data } = await supabaseAdmin
    .from("influencers")
    .select("user_id")
    .eq("id", influencerId)
    .maybeSingle();
  if (!data || data.user_id !== caller.userId) throw new Error("غير مصرح");
}

// Zod schemas for validation
const createInfluencerSchema = z.object({
  name: z.string().trim().min(3, "الاسم الثلاثي مطلوب"),
  phone: z.string().trim().min(7, "رقم الهاتف غير صالح"),
  email: z
    .string()
    .trim()
    .email("البريد الإلكتروني غير صالح")
    .optional()
    .nullable()
    .or(z.literal("")),
  code: z.string().trim().min(2, "الكود قصير جداً").toUpperCase(),
  commissionPercent: z.number().min(0).max(100).default(10),
  notes: z.string().trim().optional().nullable(),
  userId: z.string().uuid().optional().nullable().or(z.literal("")),
});

const updateInfluencerSchema = z.object({
  id: z.string().uuid(),
  name: z.string().trim().min(3),
  phone: z.string().trim().min(7),
  email: z.string().trim().optional().nullable().or(z.literal("")),
  code: z.string().trim().min(2).toUpperCase(),
  commissionPercent: z.number().min(0).max(100),
  status: z.enum(["active", "suspended", "pending"]),
  notes: z.string().trim().optional().nullable(),
});

const processWithdrawalSchema = z.object({
  id: z.string().uuid(),
  status: z.enum(["approved", "rejected", "completed"]),
  adminNotes: z.string().trim().optional().nullable(),
});

// 1. جلب قائمة المؤثرين بالكامل للوحة الإدارة
export const getAdminInfluencers = createServerFn({ method: "GET" }).handler(async () => {
  await assertAdmin();
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { data, error } = await supabaseAdmin
    .from("influencers")
    .select("*")
    .order("created_at", { ascending: false });

  if (error) throw new Error(error.message);
  return data || [];
});

// 2. إنشاء مؤثر جديد بالتحقق من عدم تكرار الكود
export const createInfluencer = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) => createInfluencerSchema.parse(data))
  .handler(async ({ data }) => {
    await assertAdmin();
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    const codeNormalized = data.code.trim().toUpperCase();

    // التحقق من تكرار الكود التسويقي
    const { data: existing } = await supabaseAdmin
      .from("influencers")
      .select("id")
      .eq("code", codeNormalized)
      .maybeSingle();

    if (existing) {
      throw new Error(`الكود التسويقي "${codeNormalized}" مستخدم بالفعل لمؤثر آخر`);
    }

    const { data: created, error } = await supabaseAdmin
      .from("influencers")
      .insert({
        name: data.name,
        phone: data.phone,
        email: data.email || null,
        code: codeNormalized,
        commission_percent: data.commissionPercent,
        notes: data.notes || null,
        user_id: data.userId || null,
        status: "active",
      })
      .select("*")
      .single();

    if (error) throw new Error(error.message);
    return created;
  });

// 3. تعديل بيانات المؤثر
export const updateInfluencer = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) => updateInfluencerSchema.parse(data))
  .handler(async ({ data }) => {
    await assertAdmin();
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    const codeNormalized = data.code.trim().toUpperCase();

    // التحقق من تكرار الكود مع مؤثر آخر
    const { data: existing } = await supabaseAdmin
      .from("influencers")
      .select("id")
      .eq("code", codeNormalized)
      .neq("id", data.id)
      .maybeSingle();

    if (existing) {
      throw new Error(`الكود التسويقي "${codeNormalized}" مستخدم بالفعل لمؤثر آخر`);
    }

    const { data: updated, error } = await supabaseAdmin
      .from("influencers")
      .update({
        name: data.name,
        phone: data.phone,
        email: data.email || null,
        code: codeNormalized,
        commission_percent: data.commissionPercent,
        status: data.status,
        notes: data.notes || null,
        updated_at: new Date().toISOString(),
      } as never)
      .eq("id", data.id)
      .select("*")
      .single();

    if (error) throw new Error(error.message);
    return updated;
  });

// 4. جلب مبيعات وعمولات مؤثر معين
export const getInfluencerEarnings = createServerFn({ method: "POST" })
  .inputValidator((id: unknown) => z.string().uuid().parse(id))
  .handler(async ({ data: influencerId }) => {
    await assertInfluencerOwner(influencerId);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data, error } = await supabaseAdmin
      .from("affiliate_earnings")
      .select("*")
      .eq("influencer_id", influencerId)
      .order("created_at", { ascending: false });

    if (error) throw new Error(error.message);
    return data || [];
  });

// 5. جلب كافة طلبات السحب للوحة الإدارة
export const getAdminWithdrawals = createServerFn({ method: "GET" }).handler(async () => {
  await assertAdmin();
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { data, error } = await supabaseAdmin
    .from("affiliate_withdrawals")
    .select(
      `
        *,
        influencer:influencer_id (
          name,
          phone,
          code
        )
      `,
    )
    .order("created_at", { ascending: false });

  if (error) throw new Error(error.message);
  return data || [];
});

// 6. اعتماد أو رفض طلب سحب أرباح
export const processWithdrawal = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) => processWithdrawalSchema.parse(data))
  .handler(async ({ data }) => {
    await assertAdmin();
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    const { error } = await (supabaseAdmin as any).rpc("process_influencer_withdrawal", {
      _id: data.id,
      _status: data.status,
      _notes: data.adminNotes || null,
    });
    if (error) {
      throw new Error(
        error.message.includes("already_processed") ? "تمت معالجة هذا الطلب مسبقاً" : error.message,
      );
    }
    return { ok: true };
  });

const requestWithdrawalSchema = z.object({
  influencerId: z.string().uuid(),
  amount: z.number().min(500, "الحد الأدنى للسحب هو 500 ر.ي"),
  payoutMethod: z.string().trim().min(2, "اختر طريقة استلام صحيحة"),
  payoutDetails: z.string().trim().min(5, "الرجاء إدخال بيانات حساب المستلم كاملة"),
});

// 7. تقديم طلب سحب أرباح من قبل المؤثر نفسه
export const requestInfluencerWithdrawal = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) => requestWithdrawalSchema.parse(data))
  .handler(async ({ data }) => {
    await assertInfluencerOwner(data.influencerId);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    const { data: id, error } = await (supabaseAdmin as any).rpc("request_influencer_withdrawal", {
      _inf: data.influencerId,
      _amount: data.amount,
      _method: data.payoutMethod,
      _details: data.payoutDetails,
    });
    if (error) {
      throw new Error(
        error.message.includes("insufficient_balance")
          ? "رصيدك غير كافٍ أو الحساب غير نشط"
          : error.message,
      );
    }
    return { id: id as string };
  });

const registerSelfSchema = z.object({
  name: z.string().trim().min(3, "الاسم الثلاثي مطلوب").max(80),
  phone: z.string().trim().min(7, "رقم الهاتف غير صالح").max(20),
  email: z.string().trim().email().max(120).optional().nullable().or(z.literal("")),
  code: z
    .string()
    .trim()
    .min(2, "الكود قصير جداً")
    .max(30)
    .regex(/^[A-Za-z0-9_-]+$/, "الكود يقبل حروفاً إنجليزية وأرقاماً فقط")
    .toUpperCase(),
});

// 8. تسجيل ذاتي للمؤثر وربطه بحساب المستخدم الحالي
export const registerInfluencerSelf = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) => registerSelfSchema.parse(data))
  .handler(async ({ data }) => {
    const { optionalCaller } = await import("@/lib/caller.server");
    const caller = await optionalCaller();
    if (!caller) throw new Error("يجب تسجيل الدخول أولاً");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: mine } = await supabaseAdmin
      .from("influencers")
      .select("id")
      .eq("user_id", caller.userId)
      .maybeSingle();
    if (mine) throw new Error("لديك حساب مؤثر مسجل مسبقاً");
    const code = data.code.trim().toUpperCase();
    const { data: dup } = await supabaseAdmin
      .from("influencers")
      .select("id")
      .eq("code", code)
      .maybeSingle();
    if (dup) throw new Error(`الكود "${code}" مستخدم بالفعل، اختر كوداً آخر`);
    const { data: created, error } = await supabaseAdmin
      .from("influencers")
      .insert({
        user_id: caller.userId,
        name: data.name,
        phone: data.phone,
        email: data.email || null,
        code,
        commission_percent: 10,
        status: "pending",
      })
      .select("*")
      .single();
    if (error) throw new Error(error.message);
    return created;
  });

// 9. كل سجلات الأرباح لتصدير الكشوفات (للمدير فقط)
export const getAllAffiliateEarnings = createServerFn({ method: "GET" }).handler(async () => {
  await assertAdmin();
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { data, error } = await supabaseAdmin
    .from("affiliate_earnings")
    .select("*, influencer:influencer_id (name, code)")
    .order("created_at", { ascending: false })
    .limit(10000);
  if (error) throw new Error(error.message);
  return data || [];
});
