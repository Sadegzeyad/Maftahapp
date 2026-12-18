import { z } from "zod";

export const dailyBudgetSchema = z.number().int().min(1).max(10);
export const campaignIdSchema = z.string().regex(/^\d{6,30}$/);
export const adCopySchema = z.object({
  headline: z.string().trim().min(1).max(39),
  text: z.string().trim().min(1).max(124),
  interests: z.array(z.string().trim().min(1).max(80)).min(6).max(10),
}).strict();