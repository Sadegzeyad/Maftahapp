import { supabase } from "@/integrations/supabase/client";
import { z } from "zod";
import { dailyBudgetSchema } from "./ads-validation";

export const YEMEN_CITIES = ["صنعاء", "عدن", "تعز", "المكلا", "إب"];
export const adDraftSchema = z.object({
  id: z.string().uuid().optional(),
  name: z.string().trim().min(3).max(80),
  product_id: z.string().uuid().nullable(),
  daily_budget: dailyBudgetSchema,
  headline: z.string().max(40),
  message: z.string().max(125),
  image_url: z.string().nullable(),
  link_url: z.string().nullable(),
  status: z.string().default("draft"),
  meta_campaign_id: z.string().nullable().optional(),
  meta_ad_id: z.string().nullable().optional(),
});
export type AdDraftInput = z.infer<typeof adDraftSchema>;

// RLS يقصر الوصول على المشرفين
export async function listAdDrafts() {
  const { data, error } = await supabase.from("ad_drafts").select("*").order("created_at", { ascending: false }).limit(50);
  if (error) throw new Error(error.message);
  return data;
}
export async function saveAdDraft(input: AdDraftInput) {
  const v = adDraftSchema.parse(input);
  const { id, meta_campaign_id, meta_ad_id, ...rest } = v;
  const row = { ...rest, meta_campaign_id: meta_campaign_id ?? null, meta_ad_id: meta_ad_id ?? null, country: "YE", cities: YEMEN_CITIES };
  const q = id ? supabase.from("ad_drafts").update(row).eq("id", id) : supabase.from("ad_drafts").insert(row);
  const { data, error } = await q.select("id").single();
  if (error) throw new Error(error.message);
  return data.id as string;
}
export async function deleteAdDraft(id: string) {
  const { error } = await supabase.from("ad_drafts").delete().eq("id", id);
  if (error) throw new Error(error.message);
}
