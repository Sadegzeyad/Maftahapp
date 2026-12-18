import { useEffect, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useSettings } from "@/lib/store";

const clamp = (v: number) => (Number.isFinite(v) ? Math.max(0, Math.min(100, v)) : 75);

/** درجة إضاءة البانرات محفوظة في إعدادات المتجر وتصل لكل الزوار */
export function useBannerLighting() {
  const qc = useQueryClient();
  const { data } = useSettings();
  const s = data as unknown as { id?: string; banner_lighting?: number } | null | undefined;
  const saved = clamp(Number(s?.banner_lighting ?? 75));
  const [level, setLevel] = useState(saved);
  useEffect(() => setLevel(saved), [saved]);
  const update = (value: number) => setLevel(clamp(value));
  const commit = async (value: number) => {
    const next = clamp(value);
    setLevel(next);
    if (!s?.id) return;
    await supabase.from("store_settings").update({ banner_lighting: next } as never).eq("id", s.id);
    await qc.invalidateQueries();
  };
  return { level, update, commit };
}
