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