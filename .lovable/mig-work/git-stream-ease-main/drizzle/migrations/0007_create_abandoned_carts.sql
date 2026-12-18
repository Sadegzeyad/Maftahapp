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
INSERT INTO public.abandoned_carts (id, customer_name, phone, city, items, total, status, notes, contacted_at, created_at, last_updated)
SELECT e->>'id', COALESCE(e->>'customer_name',''), COALESCE(e->>'phone',''), e->>'city', COALESCE(e->'items','[]'::jsonb),
  COALESCE(NULLIF(e->>'total','')::numeric,0), COALESCE(e->>'status','pending'), e->>'notes', NULLIF(e->>'contacted_at','')::timestamptz,
  COALESCE(NULLIF(e->>'created_at','')::timestamptz, now()), COALESCE(NULLIF(e->>'last_updated','')::timestamptz, now())
FROM public.site_settings s, jsonb_array_elements(CASE WHEN jsonb_typeof(s.value::jsonb)='array' THEN s.value::jsonb ELSE '[]'::jsonb END) e
WHERE s.key = 'admin_abandoned_carts_list' AND s.value IS NOT NULL AND s.value <> ''
  AND COALESCE(e->>'id','') <> '' AND e->>'id' NOT IN ('cart-101','cart-102','cart-103')
ON CONFLICT (id) DO NOTHING;