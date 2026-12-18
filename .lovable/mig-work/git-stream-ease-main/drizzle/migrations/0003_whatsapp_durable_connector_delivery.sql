CREATE TABLE public.whatsapp_outbound_attempts (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), phone text NOT NULL, body text NOT NULL, provider text NOT NULL DEFAULT 'connector', provider_message_id text UNIQUE, state text NOT NULL DEFAULT 'pending', error jsonb, created_at timestamptz NOT NULL DEFAULT now());
GRANT SELECT ON public.whatsapp_outbound_attempts TO authenticated;
GRANT ALL ON public.whatsapp_outbound_attempts TO service_role;
ALTER TABLE public.whatsapp_outbound_attempts ENABLE ROW LEVEL SECURITY;
CREATE POLICY whatsapp_outbound_staff_read ON public.whatsapp_outbound_attempts FOR SELECT TO authenticated USING (public.is_staff(auth.uid()));
CREATE TABLE public.whatsapp_webhook_events (delivery_id text PRIMARY KEY, event text NOT NULL, payload jsonb NOT NULL, received_at timestamptz NOT NULL DEFAULT now(), processed_at timestamptz, processing_error text, retry_at timestamptz NOT NULL DEFAULT now());
GRANT SELECT ON public.whatsapp_webhook_events TO authenticated;
GRANT ALL ON public.whatsapp_webhook_events TO service_role;
ALTER TABLE public.whatsapp_webhook_events ENABLE ROW LEVEL SECURITY;
CREATE POLICY whatsapp_events_staff_read ON public.whatsapp_webhook_events FOR SELECT TO authenticated USING (public.is_staff(auth.uid()));
CREATE INDEX whatsapp_events_pending ON public.whatsapp_webhook_events (retry_at) WHERE processed_at IS NULL;
CREATE TABLE public.whatsapp_message_statuses (delivery_id text NOT NULL REFERENCES public.whatsapp_webhook_events(delivery_id), message_id text NOT NULL, status text NOT NULL, provider_timestamp timestamptz, errors jsonb, PRIMARY KEY (delivery_id, message_id, status));
GRANT SELECT ON public.whatsapp_message_statuses TO authenticated;
GRANT ALL ON public.whatsapp_message_statuses TO service_role;
ALTER TABLE public.whatsapp_message_statuses ENABLE ROW LEVEL SECURITY;
CREATE POLICY whatsapp_status_staff_read ON public.whatsapp_message_statuses FOR SELECT TO authenticated USING (public.is_staff(auth.uid()));
CREATE INDEX whatsapp_status_message_id ON public.whatsapp_message_statuses(message_id);
CREATE FUNCTION public.whatsapp_reconcile_message(_message_id text) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE latest_status text;
BEGIN
 SELECT status INTO latest_status FROM public.whatsapp_message_statuses WHERE message_id=_message_id ORDER BY COALESCE(provider_timestamp,'epoch'::timestamptz) DESC, CASE status WHEN 'read' THEN 4 WHEN 'delivered' THEN 3 WHEN 'failed' THEN 2 WHEN 'sent' THEN 1 ELSE 0 END DESC LIMIT 1;
 UPDATE public.whatsapp_outbound_attempts a SET state=CASE WHEN a.state='read' THEN 'read' WHEN a.state='delivered' AND latest_status IN ('sent','accepted') THEN a.state ELSE COALESCE(latest_status,a.state) END WHERE a.provider_message_id=_message_id;
END $$;
REVOKE ALL ON FUNCTION public.whatsapp_reconcile_message(text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.whatsapp_reconcile_message(text) TO service_role;
CREATE FUNCTION public.whatsapp_process_event(_delivery_id text) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE r public.whatsapp_webhook_events%ROWTYPE; v jsonb; s jsonb; msg_id text; stamp timestamptz;
BEGIN
 SELECT * INTO r FROM public.whatsapp_webhook_events WHERE delivery_id=_delivery_id FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Missing delivery'; END IF;
 IF r.processed_at IS NOT NULL THEN RETURN true; END IF;
 v:=r.payload->'entry'->0->'changes'->0->'value';
 FOR s IN SELECT value FROM jsonb_array_elements(COALESCE(v->'statuses','[]'::jsonb)) LOOP
  msg_id:=s->>'id';
  IF msg_id IS NULL OR s->>'status' IS NULL THEN RAISE EXCEPTION 'Missing status identity'; END IF;
  stamp:=CASE WHEN s->>'timestamp' ~ '^\d+$' THEN to_timestamp((s->>'timestamp')::double precision) ELSE NULL END;
  INSERT INTO public.whatsapp_message_statuses(delivery_id,message_id,status,provider_timestamp,errors) VALUES (_delivery_id,msg_id,s->>'status',stamp,s->'errors') ON CONFLICT(delivery_id,message_id,status) DO UPDATE SET provider_timestamp=COALESCE(whatsapp_message_statuses.provider_timestamp,excluded.provider_timestamp),errors=COALESCE(excluded.errors,whatsapp_message_statuses.errors);
  PERFORM public.whatsapp_reconcile_message(msg_id);
 END LOOP;
 UPDATE public.whatsapp_webhook_events SET processed_at=now(),processing_error=NULL WHERE delivery_id=_delivery_id;
 RETURN true;
EXCEPTION WHEN OTHERS THEN
 UPDATE public.whatsapp_webhook_events SET processing_error=SQLERRM,retry_at=now()+interval '5 minutes' WHERE delivery_id=_delivery_id;
 RETURN false;
END $$;
REVOKE ALL ON FUNCTION public.whatsapp_process_event(text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.whatsapp_process_event(text) TO service_role;