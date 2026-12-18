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