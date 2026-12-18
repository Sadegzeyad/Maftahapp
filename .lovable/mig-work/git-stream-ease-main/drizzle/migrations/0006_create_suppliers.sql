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
INSERT INTO public.suppliers (id, name, company_name, phone, alt_phone, email, city, address, notes, balance, payment_terms, status, created_at)
SELECT COALESCE(NULLIF(e->>'id',''), gen_random_uuid()::text), COALESCE(NULLIF(e->>'name',''),'مورد'), e->>'company_name', COALESCE(e->>'phone',''), e->>'whatsapp', e->>'email', e->>'city', e->>'address', e->>'notes',
  COALESCE(NULLIF(e->>'balance','')::numeric,0), e->>'payment_terms', COALESCE(e->>'status','active'), COALESCE(NULLIF(e->>'created_at','')::timestamptz, now())
FROM public.site_settings s, jsonb_array_elements(CASE WHEN jsonb_typeof(s.value::jsonb)='array' THEN s.value::jsonb ELSE '[]'::jsonb END) e
WHERE s.key IN ('admin_suppliers_catalog','admin_suppliers') AND s.value IS NOT NULL AND s.value <> ''
ON CONFLICT (id) DO NOTHING;