import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { requireSupabaseAdminRuntime } from "./supabase-runtime.server";

/** يتحقق من الإعداد قبل أول استخدام للعميل الإداري، فيظهر خطأ عربي واضح بدلاً من فشل مبهم. */
export function getStoreSupabaseAdmin() {
  requireSupabaseAdminRuntime();
  return supabaseAdmin;
}

export function getSupabaseServerUrl(): string {
  return requireSupabaseAdminRuntime().url!;
}
