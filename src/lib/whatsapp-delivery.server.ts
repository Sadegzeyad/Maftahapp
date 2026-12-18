import { supabaseAdmin } from "@/integrations/supabase/client.server";
export async function recoverWhatsappEvents() {
  const pending = await supabaseAdmin.from("whatsapp_webhook_events").select("delivery_id").is("processed_at", null).lte("retry_at", new Date().toISOString()).order("retry_at").limit(5);
  if (pending.error) throw new Error("تعذر قراءة الرسائل المعلقة");
  for (const row of pending.data ?? []) { const result = await supabaseAdmin.rpc("whatsapp_process_event", { _delivery_id: row.delivery_id }); if (result.error) throw new Error("تعذر استعادة معالجة الرسائل"); }
}
export async function sendConnectorWhatsapp(body: string, phone: string, apiKey: string, connectionKey: string): Promise<"accepted" | "failed" | "unknown"> {
  const pending = await supabaseAdmin.from("whatsapp_outbound_attempts").insert({ phone, body }).select("id").single();
  if (pending.error || !pending.data) throw new Error("تعذر حفظ محاولة الإرسال");
  let response: Response;
  try { response = await fetch("https://connector-gateway.lovable.dev/whatsapp/messages", { method: "POST", headers: { Authorization: `Bearer ${apiKey}`, "X-Connection-Api-Key": connectionKey, "Content-Type": "application/json" }, body: JSON.stringify({ messaging_product: "whatsapp", to: phone, type: "text", text: { body } }), signal: AbortSignal.timeout(8000) }); }
  catch { const saved = await supabaseAdmin.from("whatsapp_outbound_attempts").update({ state: "unknown", error: { message: "انقطع الاتصال؛ النتيجة غير معروفة" } }).eq("id", pending.data.id); if (saved.error) throw new Error("تعذر حفظ النتيجة"); return "unknown"; }
  const raw = await response.text();
  let payload: { messages?: { id?: string }[]; error?: unknown } = {};
  try { payload = JSON.parse(raw); } catch { /* ambiguous response */ }
  const id = payload.messages?.[0]?.id;
  const state = response.ok && id ? "accepted" : response.status >= 500 || (response.ok && !id) ? "unknown" : "failed";
  if (!response.ok) console.error(`WhatsApp connector failed [${response.status}]: ${raw}`);
  const saved = await supabaseAdmin.from("whatsapp_outbound_attempts").update({ state, provider_message_id: id ?? null, error: state === "accepted" ? null : { status: response.status, details: raw.slice(0, 2000) } }).eq("id", pending.data.id);
  if (saved.error) throw new Error("تعذر حفظ النتيجة؛ لا يُعاد الإرسال تلقائياً");
  if (id) { const r = await supabaseAdmin.rpc("whatsapp_reconcile_message", { _message_id: id }); if (r.error) throw new Error("تعذر مطابقة حالة الرسالة"); }
  await recoverWhatsappEvents(); return state;
}