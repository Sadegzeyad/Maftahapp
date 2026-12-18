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