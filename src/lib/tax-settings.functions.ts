import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { assertAdminContext, assertStaffContext } from "@/lib/admin-guard.server";
import {
  DEFAULT_TAX_SETTINGS,
  normalizeTaxSettings,
  type StoreTaxSettings,
} from "@/lib/security/p1-guards";
import { normalizeSupabaseRuntimeEnv } from "@/lib/supabase-runtime.server";

const TAX_SETTINGS_KEY = "store_tax_settings";

export const getTaxSettingsServer = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<StoreTaxSettings> => {
    await assertStaffContext(context, "غير مصرح بقراءة إعدادات الضريبة");
    normalizeSupabaseRuntimeEnv();
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    const { data, error } = await supabaseAdmin
      .from("site_settings")
      .select("value")
      .eq("key", TAX_SETTINGS_KEY)
      .maybeSingle();

    if (error || !data?.value) return { ...DEFAULT_TAX_SETTINGS };
    try {
      return normalizeTaxSettings(JSON.parse(data.value));
    } catch {
      return { ...DEFAULT_TAX_SETTINGS };
    }
  });

export const saveTaxSettingsServer = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => normalizeTaxSettings(input))
  .handler(async ({ data, context }): Promise<StoreTaxSettings> => {
    await assertAdminContext(context, "غير مصرح بتعديل إعدادات الضريبة");
    normalizeSupabaseRuntimeEnv();
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    if (data.vatEnabled && data.vatNumber.length > 0 && data.vatNumber.length !== 15) {
      throw new Error("الرقم الضريبي (ZATCA) يجب أن يتكون من 15 رقماً بالضبط أو يُترك فارغاً");
    }

    const { error } = await supabaseAdmin.from("site_settings").upsert(
      {
        key: TAX_SETTINGS_KEY,
        value: JSON.stringify(data),
        group: "internal",
        description: "إعدادات ضريبة القيمة المضافة والرقم الضريبي للفواتير",
      },
      { onConflict: "key" },
    );
    if (error) throw new Error(error.message);

    const { recordAdminAudit } = await import("@/lib/admin/audit.server");
    const actorEmail = (context.claims as { email?: string } | null)?.email ?? null;
    await recordAdminAudit({
      actorId: context.userId,
      actorEmail,
      action: "settings_updated",
      targetTable: "site_settings",
      targetId: TAX_SETTINGS_KEY,
      details: { vatEnabled: data.vatEnabled, vatRate: data.vatRate, hasVatNumber: Boolean(data.vatNumber) },
    });

    return data;
  });
