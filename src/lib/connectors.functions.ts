import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { connectorKey, connectorToggleSchema } from "./connectors-state";

export const setConnectorEnabled = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => connectorToggleSchema.parse(input))
  .handler(async ({ data, context }) => {
    const { requireAdminCaller } = await import("./caller.server");
    await requireAdminCaller();
    const { error } = await context.supabase.from("app_settings").upsert({
      key: connectorKey,
      value: data.enabled,
      updated_at: new Date().toISOString(),
    }, { onConflict: "key" });
    if (error) throw new Error(error.message);
    return { enabled: data.enabled };
  });