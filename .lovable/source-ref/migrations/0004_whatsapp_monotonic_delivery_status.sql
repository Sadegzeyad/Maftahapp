CREATE OR REPLACE FUNCTION public.whatsapp_reconcile_message(_message_id text) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE latest_status text;
BEGIN
 SELECT status INTO latest_status FROM public.whatsapp_message_statuses WHERE message_id=_message_id ORDER BY CASE status WHEN 'read' THEN 5 WHEN 'delivered' THEN 4 WHEN 'failed' THEN 3 WHEN 'sent' THEN 2 ELSE 1 END DESC, COALESCE(provider_timestamp,'epoch'::timestamptz) DESC LIMIT 1;
 UPDATE public.whatsapp_outbound_attempts a SET state=CASE WHEN a.state='read' THEN 'read' WHEN a.state='delivered' AND latest_status IN ('sent','accepted','failed') THEN a.state WHEN a.state='failed' AND latest_status IN ('sent','accepted') THEN a.state ELSE COALESCE(latest_status,a.state) END WHERE a.provider_message_id=_message_id;
END $$;
REVOKE ALL ON FUNCTION public.whatsapp_reconcile_message(text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.whatsapp_reconcile_message(text) TO service_role;