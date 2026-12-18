import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { assertAdminContext, assertSuperAdminContext } from "@/lib/admin-guard.server";
import type { AuthUserBackupRow } from "@/lib/auth-users-backup";
import { canManageTargetAccountPassword } from "@/lib/security/p1-guards";
import { normalizeSupabaseRuntimeEnv } from "@/lib/supabase-runtime.server";

export type { AuthUserBackupRow };

export type AuthUsersImportResult = {
  total: number;
  inserted: number;
  updated: number;
  skipped: number;
  conflicts: number;
  relinked_orders: number;
  errors: string[];
};

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function isMissingRpcError(err: unknown): boolean {
  if (!err || typeof err !== "object") return false;
  const e = err as { code?: unknown; message?: unknown };
  const code = typeof e.code === "string" ? e.code : "";
  const msg = typeof e.message === "string" ? e.message : "";
  return (
    code === "PGRST202" ||
    code === "42883" ||
    msg.includes("Could not find the function") ||
    msg.includes("export_auth_users_backup") ||
    msg.includes("import_auth_users_backup")
  );
}

async function findAuthUserByEmail(
  supabaseAdmin: typeof import("@/integrations/supabase/client.server").supabaseAdmin,
  normalizedEmail: string,
): Promise<{ id: string; email?: string | undefined } | null> {
  for (let page = 1; page <= 25; page += 1) {
    const { data, error } = await supabaseAdmin.auth.admin.listUsers({ page, perPage: 200 });
    if (error) throw error;
    const match = data.users.find((u) => (u.email ?? "").toLowerCase() === normalizedEmail);
    if (match) return match;
    if (data.users.length < 200) break;
  }
  return null;
}

async function getTargetRoles(
  supabaseAdmin: typeof import("@/integrations/supabase/client.server").supabaseAdmin,
  targetUserId: string,
): Promise<string[]> {
  const { data } = await supabaseAdmin
    .from("user_roles")
    .select("role")
    .eq("user_id", targetUserId);
  return ((data ?? []) as { role: string }[]).map((r) => r.role);
}

/**
 * تصدير نسخة حسابات المستخدمين المطابقة تماماً للأعمدة الثمانية في `auth.users`:
 * `id, email, phone, encrypted_password, email_confirmed_at, raw_user_meta_data, raw_app_meta_data, created_at`
 * مقيد بالمدير الأعلى (`super_admin`) فقط لاحتوائه على تجزئات كلمات المرور.
 */
export const exportAuthUsersBackup = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<AuthUserBackupRow[]> => {
    await assertSuperAdminContext(
      context,
      "تصدير حسابات auth.users بتجزئات كلمات المرور مخصص للمدير الأعلى (super_admin) فقط",
    );
    normalizeSupabaseRuntimeEnv();
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    const rpcClient = supabaseAdmin as unknown as {
      rpc: (
        fn: string,
        params?: Record<string, unknown>,
      ) => Promise<{
        data: AuthUserBackupRow[] | null;
        error: { message?: string; code?: string } | null;
      }>;
    };

    const { data, error } = await rpcClient.rpc("export_auth_users_backup");
    if (error) {
      if (isMissingRpcError(error)) {
        throw new Error(
          "يرجى أولاً تنفيذ ملف الترحيل 009_phase2_auth_users_backup_rpcs.sql في Supabase SQL Editor لتفعيل تصدير الأعمدة الثمانية من auth.users",
        );
      }
      throw new Error(error.message ?? "تعذّر تصدير حسابات المستخدمين");
    }

    const rows: AuthUserBackupRow[] = (data ?? []).map((row) => ({
      id: String(row.id),
      email: row.email ?? null,
      phone: row.phone ?? null,
      encrypted_password: row.encrypted_password ?? null,
      email_confirmed_at: row.email_confirmed_at ?? null,
      raw_user_meta_data: row.raw_user_meta_data ?? null,
      raw_app_meta_data: row.raw_app_meta_data ?? null,
      created_at: row.created_at ?? null,
    }));

    const { recordAdminAudit } = await import("@/lib/admin/audit.server");
    const actorEmail = (context.claims as { email?: string } | null)?.email ?? null;
    await recordAdminAudit({
      actorId: context.userId,
      actorEmail,
      action: "auth_users_exported",
      targetTable: "auth.users",
      details: { count: rows.length },
    });

    return rows;
  });

/**
 * استيراد واستعادة حسابات المستخدمين (`auth.users`) بالأعمدة الثمانية المطابقة
 * مع الحفاظ على المعرّفات وتجزئات كلمات المرور وإعادة ربط الطلبات عبر `legacy_user_id`.
 * مقيد بالمدير الأعلى (`super_admin`) فقط.
 */
export const importAuthUsersBackup = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: { rows: AuthUserBackupRow[]; overwriteExisting?: boolean }) => {
    if (!input || !Array.isArray(input.rows) || input.rows.length === 0) {
      throw new Error("ملف الاستيراد لا يحتوي أي صفوف صالحة");
    }
    if (input.rows.length > 5000) {
      throw new Error("الحد الأقصى للدفعة الواحدة هو 5000 مستخدم");
    }

    const normalizedRows: AuthUserBackupRow[] = input.rows.map((row, idx) => {
      const id = typeof row?.id === "string" ? row.id.trim().toLowerCase() : "";
      if (!UUID_RE.test(id)) {
        throw new Error(`الصف ${idx + 1}: معرف UUID غير صالح`);
      }
      const email =
        typeof row?.email === "string" && row.email.trim() ? row.email.trim().toLowerCase() : null;
      const phone = typeof row?.phone === "string" && row.phone.trim() ? row.phone.trim() : null;
      if (!email && !phone) {
        throw new Error(`الصف ${idx + 1}: البريد الإلكتروني ورقم الهاتف فارغان`);
      }
      const rawUserMeta =
        row?.raw_user_meta_data &&
        typeof row.raw_user_meta_data === "object" &&
        !Array.isArray(row.raw_user_meta_data)
          ? row.raw_user_meta_data
          : null;
      const rawAppMeta =
        row?.raw_app_meta_data &&
        typeof row.raw_app_meta_data === "object" &&
        !Array.isArray(row.raw_app_meta_data)
          ? row.raw_app_meta_data
          : null;

      return {
        id,
        email,
        phone,
        encrypted_password:
          typeof row?.encrypted_password === "string" && row.encrypted_password
            ? row.encrypted_password
            : null,
        email_confirmed_at:
          typeof row?.email_confirmed_at === "string" && row.email_confirmed_at.trim()
            ? row.email_confirmed_at.trim()
            : null,
        raw_user_meta_data: rawUserMeta,
        raw_app_meta_data: rawAppMeta,
        created_at:
          typeof row?.created_at === "string" && row.created_at.trim()
            ? row.created_at.trim()
            : null,
      };
    });

    return {
      rows: normalizedRows,
      overwriteExisting: input.overwriteExisting === true,
    };
  })
  .handler(async ({ data, context }): Promise<AuthUsersImportResult> => {
    await assertSuperAdminContext(
      context,
      "استيراد حسابات auth.users مخصص للمدير الأعلى (super_admin) فقط",
    );
    normalizeSupabaseRuntimeEnv();
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    const rpcClient = supabaseAdmin as unknown as {
      rpc: (
        fn: string,
        params: Record<string, unknown>,
      ) => Promise<{
        data: AuthUsersImportResult | null;
        error: { message?: string; code?: string } | null;
      }>;
    };

    const { data: result, error } = await rpcClient.rpc("import_auth_users_backup", {
      _users: data.rows,
      _overwrite_existing: data.overwriteExisting,
    });

    if (error || !result) {
      if (isMissingRpcError(error)) {
        throw new Error(
          "يرجى أولاً تنفيذ ملف الترحيل 009_phase2_auth_users_backup_rpcs.sql في Supabase SQL Editor لتفعيل استيراد حسابات auth.users",
        );
      }
      throw new Error(error?.message ?? "تعذّر استيراد حسابات المستخدمين");
    }

    const { recordAdminAudit } = await import("@/lib/admin/audit.server");
    const actorEmail = (context.claims as { email?: string } | null)?.email ?? null;
    await recordAdminAudit({
      actorId: context.userId,
      actorEmail,
      action: "auth_users_imported",
      targetTable: "auth.users",
      details: {
        total: result.total,
        inserted: result.inserted,
        updated: result.updated,
        skipped: result.skipped,
        conflicts: result.conflicts,
        relinked_orders: result.relinked_orders,
        overwriteExisting: data.overwriteExisting,
      },
    });

    return result;
  });

/**
 * يُنشئ رابط استعادة كلمة مرور لعميل نسي كلمته.
 * يمنع المدير العادي من استهداف حساب مدير آخر أو مدير أعلى، ويسجّل العملية في سجل التدقيق.
 */
export const createCustomerRecoveryLink = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: { email: string; redirectTo?: string }) => {
    const email = (input?.email ?? "").trim().toLowerCase();
    if (!email || !email.includes("@")) throw new Error("أدخل بريد العميل بشكل صحيح");
    const rt = input?.redirectTo;
    let redirectTo: string | undefined;
    if (typeof rt === "string" && rt) {
      try {
        const u = new URL(rt, "https://local.invalid");
        const site = process.env["SITE_URL"] ?? "https://ehabstore.com";
        const allowed = new Set([
          "local.invalid",
          "ehabstore.com",
          "www.ehabstore.com",
          "git-stream-ease.lovable.app",
        ]);
        if (
          !allowed.has(u.hostname) ||
          (u.hostname !== "local.invalid" && u.protocol !== "https:")
        ) {
          throw new Error("bad");
        }
        redirectTo = new URL(
          u.pathname + u.search,
          u.hostname === "local.invalid" ? site : u.origin,
        ).toString();
      } catch {
        throw new Error("رابط التحويل غير مسموح");
      }
    }
    return { email, redirectTo };
  })
  .handler(async ({ data, context }): Promise<{ link: string }> => {
    const { roles: actorRoles } = await assertAdminContext(context, "غير مصرح");
    normalizeSupabaseRuntimeEnv();
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    const targetUser = await findAuthUserByEmail(supabaseAdmin, data.email);
    if (!targetUser) {
      throw new Error("لم يتم العثور على حساب مسجل بهذا البريد");
    }

    const targetRoles = await getTargetRoles(supabaseAdmin, targetUser.id);
    const guard = canManageTargetAccountPassword(actorRoles, targetRoles);
    if (!guard.allowed) {
      throw new Error(guard.reason);
    }

    const { data: link, error } = await supabaseAdmin.auth.admin.generateLink({
      type: "recovery",
      email: data.email,
      ...(data.redirectTo ? { options: { redirectTo: data.redirectTo } } : {}),
    });
    if (error || !link?.properties?.action_link) {
      throw new Error(error?.message ?? "تعذّر إنشاء رابط الاستعادة");
    }

    const { recordAdminAudit } = await import("@/lib/admin/audit.server");
    const actorEmail = (context.claims as { email?: string } | null)?.email ?? null;
    await recordAdminAudit({
      actorId: context.userId,
      actorEmail,
      action: "customer_recovery_link_generated",
      targetTable: "auth.users",
      targetId: targetUser.id,
      details: { targetEmail: data.email },
    });

    return { link: link.properties.action_link };
  });

/**
 * تعيين كلمة مرور جديدة ومباشرة لعميل من قبل الإدارة.
 * محمية ضد تصعيد الصلاحيات (لا يمكن لمدير عادي تغيير كلمة مرور مدير آخر أو مدير أعلى).
 */
export const setCustomerPasswordDirectly = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: { email: string; newPassword: string }) => {
    const email = (input?.email ?? "").trim().toLowerCase();
    const newPassword = (input?.newPassword ?? "").trim();
    if (!email || !email.includes("@")) throw new Error("يرجى إدخال بريد العميل بشكل صحيح");
    if (!newPassword || newPassword.length < 6) {
      throw new Error("كلمة المرور يجب أن لا تقل عن 6 خانات");
    }
    return { email, newPassword };
  })
  .handler(async ({ data, context }): Promise<{ success: boolean; message: string }> => {
    const { roles: actorRoles } = await assertAdminContext(context, "غير مصرح");
    normalizeSupabaseRuntimeEnv();
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    const targetUser = await findAuthUserByEmail(supabaseAdmin, data.email);
    if (!targetUser) {
      throw new Error("لم يتم العثور على حساب مسجل بهذا البريد");
    }

    const targetRoles = await getTargetRoles(supabaseAdmin, targetUser.id);
    const guard = canManageTargetAccountPassword(actorRoles, targetRoles);
    if (!guard.allowed) {
      throw new Error(guard.reason);
    }

    const { error: updateErr } = await supabaseAdmin.auth.admin.updateUserById(targetUser.id, {
      password: data.newPassword,
    });
    if (updateErr) {
      throw new Error(updateErr.message || "تعذر تحديث كلمة المرور");
    }

    const { recordAdminAudit } = await import("@/lib/admin/audit.server");
    const actorEmail = (context.claims as { email?: string } | null)?.email ?? null;
    await recordAdminAudit({
      actorId: context.userId,
      actorEmail,
      action: "customer_password_reset",
      targetTable: "auth.users",
      targetId: targetUser.id,
      details: { targetEmail: data.email },
    });

    return {
      success: true,
      message: `تم تعيين كلمة المرور الجديدة للحساب (${data.email}) بنجاح`,
    };
  });
