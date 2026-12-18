import { createFileRoute } from "@tanstack/react-router";
import { verifyWebhookRequest } from "@lovable.dev/webhooks-js";
export const Route = createFileRoute("/api/public/whatsapp/webhook")({ server: { handlers: { POST: async ({ request }) => {
  const secret = process.env["WHATSAPP_API_KEY"];
  if (!secret) return new Response("Receiver unavailable", { status: 503 });
  const deliveryId = request.headers.get("X-Lovable-Delivery")?.trim(), event = request.headers.get("X-Lovable-Event")?.trim();
  if (!deliveryId || !event) return new Response("Missing delivery headers", { status: 400 });
  let verified;
  try { verified = await verifyWebhookRequest({ req: request, secret, maxBodyBytes: 4 * 1024 * 1024 }); } catch { return new Response("Unauthorized", { status: 401 }); }
  try {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { recoverWhatsappEvents } = await import("@/lib/whatsapp-delivery.server");
    const stored = await supabaseAdmin.from("whatsapp_webhook_events").upsert({ delivery_id: deliveryId, event, payload: JSON.parse(verified.body) }, { onConflict: "delivery_id", ignoreDuplicates: true });
    if (stored.error) throw stored.error;
    const existing = await supabaseAdmin.from("whatsapp_webhook_events").select("event,payload").eq("delivery_id", deliveryId).single();
    if (existing.error) throw existing.error;
    const canonical = (value: unknown): string => {
      if (Array.isArray(value)) return `[${value.map(canonical).join(",")}]`;
      if (value && typeof value === "object") return `{${Object.entries(value).sort(([a], [b]) => a.localeCompare(b)).map(([k,v]) => `${JSON.stringify(k)}:${canonical(v)}`).join(",")}}`;
      return JSON.stringify(value) ?? "null";
    };
    if (existing.data.event !== event || canonical(existing.data.payload) !== canonical(JSON.parse(verified.body))) return new Response("Conflicting delivery", { status: 409 });
    const processed = await supabaseAdmin.rpc("whatsapp_process_event", { _delivery_id: deliveryId });
    if (processed.error || processed.data !== true) throw new Error("Processing incomplete");
    await recoverWhatsappEvents(); return new Response("OK");
  } catch { return new Response("Delivery not processed", { status: 503 }); }
} } } });