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
CREATE OR REPLACE FUNCTION public.whatsapp_reconcile_message(_message_id text) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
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
CREATE OR REPLACE FUNCTION public.whatsapp_reconcile_message(_message_id text) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE latest_status text;
BEGIN
 SELECT status INTO latest_status FROM public.whatsapp_message_statuses WHERE message_id=_message_id ORDER BY CASE status WHEN 'read' THEN 5 WHEN 'delivered' THEN 4 WHEN 'failed' THEN 3 WHEN 'sent' THEN 2 ELSE 1 END DESC, COALESCE(provider_timestamp,'epoch'::timestamptz) DESC LIMIT 1;
 UPDATE public.whatsapp_outbound_attempts a SET state=CASE WHEN a.state='read' THEN 'read' WHEN a.state='delivered' AND latest_status IN ('sent','accepted','failed') THEN a.state WHEN a.state='failed' AND latest_status IN ('sent','accepted') THEN a.state ELSE COALESCE(latest_status,a.state) END WHERE a.provider_message_id=_message_id;
END $$;
REVOKE ALL ON FUNCTION public.whatsapp_reconcile_message(text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.whatsapp_reconcile_message(text) TO service_role;
CREATE TABLE public.suppliers (
  id text PRIMARY KEY DEFAULT gen_random_uuid()::text,
  name text NOT NULL,
  company_name text,
  phone text NOT NULL DEFAULT '',
  alt_phone text,
  email text,
  city text,
  address text,
  notes text,
  balance numeric NOT NULL DEFAULT 0,
  payment_terms text,
  supplied_categories text[] NOT NULL DEFAULT '{}',
  status text NOT NULL DEFAULT 'active',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.suppliers TO authenticated;
GRANT ALL ON public.suppliers TO service_role;
ALTER TABLE public.suppliers ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Admins manage suppliers" ON public.suppliers FOR ALL TO authenticated
  USING (public.has_any_role(auth.uid(), ARRAY['admin','super_admin']::public.app_role[]))
  WITH CHECK (public.has_any_role(auth.uid(), ARRAY['admin','super_admin']::public.app_role[]));
CREATE TRIGGER suppliers_updated_at BEFORE UPDATE ON public.suppliers FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TABLE public.abandoned_carts (
  id text PRIMARY KEY DEFAULT gen_random_uuid()::text,
  session_id text,
  user_id uuid,
  customer_name text NOT NULL DEFAULT '',
  phone text NOT NULL DEFAULT '',
  city text,
  items jsonb NOT NULL DEFAULT '[]'::jsonb,
  total numeric NOT NULL DEFAULT 0,
  status text NOT NULL DEFAULT 'pending',
  notes text,
  contacted_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  last_updated timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.abandoned_carts TO authenticated;
GRANT ALL ON public.abandoned_carts TO service_role;
ALTER TABLE public.abandoned_carts ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Staff manage abandoned carts" ON public.abandoned_carts FOR ALL TO authenticated
  USING (public.has_any_role(auth.uid(), ARRAY['admin','super_admin']::public.app_role[]))
  WITH CHECK (public.has_any_role(auth.uid(), ARRAY['admin','super_admin']::public.app_role[]));
CREATE INDEX abandoned_carts_status_idx ON public.abandoned_carts (status, last_updated DESC);

CREATE TABLE public.ad_drafts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  product_id uuid,
  daily_budget integer NOT NULL DEFAULT 5,
  headline text NOT NULL DEFAULT '',
  message text NOT NULL DEFAULT '',
  image_url text,
  link_url text,
  country text NOT NULL DEFAULT 'YE',
  cities text[] NOT NULL DEFAULT ARRAY['صنعاء','عدن','تعز','المكلا','إب'],
  status text NOT NULL DEFAULT 'draft',
  meta_campaign_id text,
  meta_ad_id text,
  created_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.ad_drafts TO authenticated;
GRANT ALL ON public.ad_drafts TO service_role;
ALTER TABLE public.ad_drafts ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Admins manage ad drafts" ON public.ad_drafts FOR ALL TO authenticated
USING (public.has_any_role(auth.uid(), ARRAY['admin','super_admin']::app_role[]))
WITH CHECK (public.has_any_role(auth.uid(), ARRAY['admin','super_admin']::app_role[]));
CREATE TRIGGER ad_drafts_updated_at BEFORE UPDATE ON public.ad_drafts FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
CREATE TABLE public.app_settings (
  key text PRIMARY KEY CHECK (key = 'lovable_connector_enabled'),
  value boolean NOT NULL DEFAULT false,
  connector_id text,
  connected_at timestamptz,
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE ON public.app_settings TO authenticated;
GRANT SELECT ON public.app_settings TO anon;
GRANT ALL ON public.app_settings TO service_role;
ALTER TABLE public.app_settings ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Public connector enable preference" ON public.app_settings FOR SELECT TO anon, authenticated USING (key = 'lovable_connector_enabled');
CREATE POLICY "Administrators insert connector preference" ON public.app_settings FOR INSERT TO authenticated WITH CHECK (public.has_any_role(auth.uid(), ARRAY['admin','super_admin']::public.app_role[]));
CREATE POLICY "Administrators update connector preference" ON public.app_settings FOR UPDATE TO authenticated USING (public.has_any_role(auth.uid(), ARRAY['admin','super_admin']::public.app_role[])) WITH CHECK (public.has_any_role(auth.uid(), ARRAY['admin','super_admin']::public.app_role[]));
REVOKE SELECT ON public.app_settings FROM anon, authenticated;
GRANT SELECT (key, value) ON public.app_settings TO anon, authenticated;
GRANT SELECT ON public.app_settings TO authenticated;
COMMENT ON TABLE public.app_settings IS 'Local app connector enable preference only. Not proof of provider authorization; never store secrets here.';
CREATE OR REPLACE FUNCTION public.import_rows_tx(_table text, _rows jsonb, _on_conflict text)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $$
DECLARE
  v_cols text;
  v_conf text;
  v_upd text;
  v_n integer;
BEGIN
  IF _table IN ('user_roles','admin_audit_log','permissions','role_permissions','profiles') THEN
    RAISE EXCEPTION 'TABLE_BLOCKED:%', _table;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema='public' AND table_name=_table) THEN
    RAISE EXCEPTION 'TABLE_UNKNOWN:%', _table;
  END IF;
  IF jsonb_typeof(_rows) <> 'array' OR jsonb_array_length(_rows) = 0 THEN RETURN 0; END IF;
  -- أي مفتاح غير موجود كعمود يرفض الدفعة كاملة
  IF EXISTS (
    SELECT 1 FROM jsonb_array_elements(_rows) r, jsonb_object_keys(r) k
    WHERE NOT EXISTS (SELECT 1 FROM information_schema.columns c
      WHERE c.table_schema='public' AND c.table_name=_table AND c.column_name=k)
  ) THEN RAISE EXCEPTION 'UNKNOWN_COLUMN'; END IF;

  SELECT string_agg(DISTINCT quote_ident(k), ',') INTO v_cols
    FROM jsonb_array_elements(_rows) r, jsonb_object_keys(r) k;
  SELECT string_agg(quote_ident(trim(x)), ',') INTO v_conf FROM unnest(string_to_array(_on_conflict, ',')) x;
  SELECT string_agg(format('%1$s = EXCLUDED.%1$s', c), ',') INTO v_upd
    FROM unnest(string_to_array(v_cols, ',')) c
    WHERE c NOT IN (SELECT quote_ident(trim(x)) FROM unnest(string_to_array(_on_conflict, ',')) x);

  EXECUTE format(
    'INSERT INTO public.%I (%s) SELECT %s FROM jsonb_populate_recordset(NULL::public.%I, $1) ON CONFLICT (%s) %s',
    _table, v_cols, v_cols, _table, v_conf,
    CASE WHEN v_upd IS NULL THEN 'DO NOTHING' ELSE 'DO UPDATE SET ' || v_upd END
  ) USING _rows;
  GET DIAGNOSTICS v_n = ROW_COUNT;
  RETURN v_n;
END;
$$;
REVOKE ALL ON FUNCTION public.import_rows_tx(text, jsonb, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.import_rows_tx(text, jsonb, text) TO service_role;
CREATE TABLE public.drive_media_operations (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), owner_id uuid NOT NULL, kind text NOT NULL, status text NOT NULL DEFAULT 'running', state jsonb NOT NULL DEFAULT '{}'::jsonb, expires_at timestamptz NOT NULL DEFAULT now() + interval '5 minutes', created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now());
GRANT ALL ON public.drive_media_operations TO service_role;
ALTER TABLE public.drive_media_operations ENABLE ROW LEVEL SECURITY;
CREATE UNIQUE INDEX drive_media_one_running ON public.drive_media_operations ((status)) WHERE status = 'running';
REVOKE ALL ON FUNCTION public.place_order_tx(jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.place_order_tx(jsonb) TO service_role;

CREATE OR REPLACE FUNCTION public.import_table_columns(_table text)
RETURNS TABLE(column_name text)
LANGUAGE sql STABLE SECURITY INVOKER SET search_path = ''
AS $$
  SELECT c.column_name::text FROM information_schema.columns c
  WHERE c.table_schema = 'public' AND c.table_name = _table
$$;
REVOKE ALL ON FUNCTION public.import_table_columns(text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.import_table_columns(text) TO service_role;
CREATE POLICY "Administrators read private order receipts" ON storage.objects FOR SELECT TO authenticated USING (bucket_id = 'order-receipts' AND (public.has_role(auth.uid(), 'admin'::public.app_role) OR public.has_role(auth.uid(), 'super_admin'::public.app_role)));
CREATE POLICY "store media admin insert" ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (bucket_id = 'store-media' AND (storage.foldername(name))[1] <> 'receipts' AND public.has_role(auth.uid(), 'admin'::public.app_role));
CREATE POLICY "store media admin update" ON storage.objects FOR UPDATE TO authenticated
  USING (bucket_id = 'store-media' AND public.has_role(auth.uid(), 'admin'::public.app_role))
  WITH CHECK (bucket_id = 'store-media' AND (storage.foldername(name))[1] <> 'receipts' AND public.has_role(auth.uid(), 'admin'::public.app_role));
