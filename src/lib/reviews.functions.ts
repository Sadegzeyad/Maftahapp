import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

const schema = z.object({
  product_id: z.string().uuid(),
  customer_name: z.string().trim().max(60),
  rating: z.number().int().min(1).max(5),
  comment: z.string().trim().max(1000),
});

/** إرسال تقييم زائر عبر الخادم مع تنظيف المدخلات ومنع التكرار والإغراق. */
export const submitGuestReview = createServerFn({ method: "POST" })
  .inputValidator((d: unknown) => schema.parse(d))
  .handler(async ({ data }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const clean = (v: string) => v.replace(/<[^>]*>/g, "").replace(/\s+/g, " ").trim();
    const name = clean(data.customer_name) || "زائر";
    const comment = clean(data.comment);
    if (/(https?:\/\/|www\.)/i.test(comment)) throw new Error("لا يُسمح بالروابط في التقييم");
    const since = new Date(Date.now() - 60 * 60 * 1000).toISOString();
    const { count: recent } = await supabaseAdmin
      .from("product_reviews")
      .select("id", { count: "exact", head: true })
      .eq("product_id", data.product_id)
      .is("user_id", null)
      .gte("created_at", since);
    if ((recent ?? 0) >= 5) throw new Error("تم استقبال تقييمات كثيرة لهذا المنتج، حاول لاحقاً");
    const { count: dup } = await supabaseAdmin
      .from("product_reviews")
      .select("id", { count: "exact", head: true })
      .eq("product_id", data.product_id)
      .eq("customer_name", name)
      .gte("created_at", new Date(Date.now() - 24 * 3600 * 1000).toISOString());
    if ((dup ?? 0) > 0) throw new Error("سبق أن أرسلت تقييماً لهذا المنتج");
    const { error } = await supabaseAdmin.from("product_reviews").insert({
      product_id: data.product_id,
      customer_name: name,
      rating: data.rating,
      comment: comment || null,
      is_approved: false,
    });
    if (error) throw new Error("تعذّر إرسال التقييم");
    return { ok: true };
  });
