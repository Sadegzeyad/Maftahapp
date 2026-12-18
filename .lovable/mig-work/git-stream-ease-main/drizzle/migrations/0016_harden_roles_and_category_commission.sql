CREATE OR REPLACE FUNCTION public.has_any_role(_uid uuid, _roles app_role[])
 RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $$
  SELECT CASE
    WHEN auth.uid() IS NULL AND coalesce(auth.role(),'') <> 'service_role' THEN false
    WHEN _uid IS DISTINCT FROM auth.uid() AND coalesce(auth.role(),'') <> 'service_role'
      AND NOT EXISTS (SELECT 1 FROM public.user_roles WHERE user_id = auth.uid() AND role IN ('admin','super_admin')) THEN false
    ELSE EXISTS (SELECT 1 FROM public.user_roles WHERE user_id=_uid AND role = ANY(_roles))
  END
$$;
REVOKE EXECUTE ON FUNCTION public.has_any_role(uuid, app_role[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.has_any_role(uuid, app_role[]) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.guard_category_commission()
 RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $$
BEGIN
  IF NEW.commission_percent IS DISTINCT FROM (CASE WHEN TG_OP='UPDATE' THEN OLD.commission_percent ELSE NULL END)
     AND coalesce(auth.role(),'') <> 'service_role'
     AND NOT public.has_role(auth.uid(), 'admin') THEN
    RAISE EXCEPTION 'Only administrators can change commission rates';
  END IF;
  RETURN NEW;
END $$;
REVOKE EXECUTE ON FUNCTION public.guard_category_commission() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS trg_guard_category_commission ON public.categories;
CREATE TRIGGER trg_guard_category_commission BEFORE INSERT OR UPDATE ON public.categories
FOR EACH ROW EXECUTE FUNCTION public.guard_category_commission();