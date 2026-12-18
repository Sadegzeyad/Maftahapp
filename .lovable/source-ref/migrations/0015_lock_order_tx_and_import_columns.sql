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