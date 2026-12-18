import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";

const KEY = "products_category_circles_hidden";

/** هل دوائر الأقسام مخفية في صفحات المنتجات؟ (يُتحكم بها من الإعدادات الداخلية) */
export function useCategoryCirclesHidden() {
  return useQuery({
    queryKey: ["site-setting", KEY],
    queryFn: async () => {
      const { data } = await supabase
        .from("site_settings")
        .select("value")
        .eq("key", KEY)
        .maybeSingle();
      return data?.value === "true";
    },
    staleTime: 60_000,
  });
}

export function useSetCategoryCirclesHidden() {
  const qc = useQueryClient();
  return async (hidden: boolean) => {
    const value = hidden ? "true" : "false";
    const { data: existing } = await supabase
      .from("site_settings")
      .select("id")
      .eq("key", KEY)
      .maybeSingle();
    const { error } = existing?.id
      ? await supabase.from("site_settings").update({ value }).eq("id", existing.id)
      : await supabase.from("site_settings").insert({
          key: KEY,
          value,
          group: "store_features",
          description: "إخفاء دوائر الأقسام في صفحات المنتجات",
        });
    if (error) throw error;
    await qc.invalidateQueries({ queryKey: ["site-setting", KEY] });
  };
}
