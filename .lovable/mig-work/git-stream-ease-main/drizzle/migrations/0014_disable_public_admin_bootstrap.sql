CREATE OR REPLACE FUNCTION public.claim_first_admin()
RETURNS boolean
LANGUAGE sql
SECURITY INVOKER
SET search_path = public
AS $function$
  SELECT false;
$function$;
REVOKE EXECUTE ON FUNCTION public.claim_first_admin() FROM PUBLIC, anon, authenticated;
COMMENT ON FUNCTION public.claim_first_admin() IS 'DEPRECATED: public administrator self-claim is disabled. Administrator roles must be provisioned through a trusted administrative process.';