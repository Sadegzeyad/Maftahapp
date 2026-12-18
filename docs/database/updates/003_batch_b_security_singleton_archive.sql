-- ============================================================================
-- Migration: 003_batch_b_security_singleton_archive.sql
-- Version:   v1.3.0 (Batch B — Items [3], [5] & [6])
-- Purpose:
--   [3] Tighten site_settings RLS so non-admin staff cannot read sensitive
--       groups ('meta', 'meta_integration', 'backup', 'internal',
--       'notifications', 'secrets', 'inventory') and cannot mutate site_settings;
--       introduce `public.can_modify(_uid uuid)` (excludes `editor_add_only`)
--       and enforce it on catalog & storage UPDATE policies.
--   [5] Deduplicate `store_settings` and `loyalty_settings` using the user-
--       approved canonical newest rows and enforce Singleton unique indexes.
--   [6] Add Soft Archive columns (`archived_at`, `archived_by`) on `orders`,
--       partial index for active orders, and update `dashboard_stats(p_days)`
--       to exclude archived orders.
--
-- Approved Canonical Rows (User-Confirmed on 2026-12-11):
--   - store_settings KEEP:   64d922e0-ec57-43b8-880d-1c560b968916
--   - store_settings DELETE: 5a53f82e-2944-4c29-a942-1cef75b81cb6
--   - loyalty_settings KEEP:   3193fd36-12a5-4b65-9199-7ff2806914bc
--   - loyalty_settings DELETE: 67f84a43-aca3-4c8a-8b89-b65202671909
--
-- Governance:
--   - Kept under docs/database/updates/ (does NOT touch supabase/migrations/ or drizzle/).
--   - Idempotent & safe to re-run.
-- ============================================================================

BEGIN;

-- ============================================================================
-- [3a] Separate `can_modify` (super_admin, admin, editor) from `can_edit`
--      (`can_edit` remains for INSERT so `editor_add_only` can add new items;
--       `can_modify` is enforced on UPDATE/DELETE so `editor_add_only` cannot
--       alter or overwrite existing records or media).
-- ============================================================================
CREATE OR REPLACE FUNCTION public.can_modify(_uid uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.user_roles
    WHERE user_id = _uid
      AND role IN ('super_admin'::public.app_role, 'admin'::public.app_role, 'editor'::public.app_role)
  );
$$;

REVOKE ALL ON FUNCTION public.can_modify(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.can_modify(uuid) TO authenticated, service_role;

-- ============================================================================
-- [3b] Tighten site_settings RLS:
--      - `anon`: public non-sensitive groups only (blocks both `meta` and `meta_integration`)
--      - `authenticated` staff: public + non-sensitive groups only; `is_admin` reads all
--      - `INSERT` / `UPDATE` / `DELETE`: strictly `is_admin` ONLY
-- ============================================================================
DROP POLICY IF EXISTS "Anyone reads public settings" ON public.site_settings;
CREATE POLICY "Anyone reads public settings"
  ON public.site_settings
  FOR SELECT
  TO anon
  USING (
    "group" NOT IN ('meta', 'meta_integration', 'backup', 'internal', 'notifications', 'secrets', 'inventory')
    AND key NOT ILIKE '%token%'
    AND key NOT ILIKE '%secret%'
    AND key NOT ILIKE '%credential%'
    AND key NOT ILIKE '%oauth%'
    AND key NOT ILIKE '%cost%'
  );

DROP POLICY IF EXISTS "Read public settings or staff" ON public.site_settings;
CREATE POLICY "Read public settings or staff"
  ON public.site_settings
  FOR SELECT
  TO authenticated
  USING (
    (
      "group" NOT IN ('meta', 'meta_integration', 'backup', 'internal', 'notifications', 'secrets', 'inventory')
      AND key NOT ILIKE '%token%'
      AND key NOT ILIKE '%secret%'
      AND key NOT ILIKE '%credential%'
      AND key NOT ILIKE '%oauth%'
      AND key NOT ILIKE '%cost%'
    )
    OR (SELECT public.is_admin((SELECT auth.uid())))
  );

DROP POLICY IF EXISTS "Staff insert site_settings" ON public.site_settings;
CREATE POLICY "Staff insert site_settings"
  ON public.site_settings
  FOR INSERT
  TO authenticated
  WITH CHECK ((SELECT public.is_admin((SELECT auth.uid()))));

DROP POLICY IF EXISTS "Staff update site_settings" ON public.site_settings;
CREATE POLICY "Staff update site_settings"
  ON public.site_settings
  FOR UPDATE
  TO authenticated
  USING ((SELECT public.is_admin((SELECT auth.uid()))))
  WITH CHECK ((SELECT public.is_admin((SELECT auth.uid()))));

DROP POLICY IF EXISTS "Staff delete site_settings" ON public.site_settings;
CREATE POLICY "Staff delete site_settings"
  ON public.site_settings
  FOR DELETE
  TO authenticated
  USING ((SELECT public.is_admin((SELECT auth.uid()))));

-- ============================================================================
-- [3c] Enforce `can_modify` on Storage UPDATE policies (exclude editor_add_only)
-- ============================================================================
DROP POLICY IF EXISTS "Editors update store images" ON storage.objects;
CREATE POLICY "Editors update store images"
  ON storage.objects
  FOR UPDATE
  TO authenticated
  USING (
    bucket_id = ANY (ARRAY['store-images'::text, 'product-images'::text])
    AND (SELECT public.can_modify((SELECT auth.uid())))
  )
  WITH CHECK (
    bucket_id = ANY (ARRAY['store-images'::text, 'product-images'::text])
    AND coalesce((storage.foldername(name))[1], '') NOT IN ('receipts', 'order-receipts')
    AND (SELECT public.can_modify((SELECT auth.uid())))
  );

DROP POLICY IF EXISTS "store media editors update" ON storage.objects;
CREATE POLICY "store media editors update"
  ON storage.objects
  FOR UPDATE
  TO authenticated
  USING (
    bucket_id = 'store-media'::text
    AND (SELECT public.can_modify((SELECT auth.uid())))
  )
  WITH CHECK (
    bucket_id = 'store-media'::text
    AND coalesce((storage.foldername(name))[1], '') NOT IN ('receipts', 'order-receipts')
    AND (SELECT public.can_modify((SELECT auth.uid())))
  );

-- Upgrade UPDATE policies on catalog tables that still reference `can_edit` -> `can_modify`
DO $$
DECLARE
  v_pol record;
  v_new_qual text;
  v_new_check text;
  v_sql text;
BEGIN
  FOR v_pol IN
    SELECT schemaname, tablename, policyname, roles, qual, with_check
    FROM pg_policies
    WHERE schemaname = 'public'
      AND cmd = 'UPDATE'
      AND tablename IN (
        'products', 'categories', 'brands', 'banners',
        'product_categories', 'product_colors', 'product_options',
        'product_option_values', 'product_prices', 'testimonials'
      )
      AND (
        COALESCE(qual, '') ILIKE '%can_edit%'
        OR COALESCE(with_check, '') ILIKE '%can_edit%'
      )
  LOOP
    v_new_qual := regexp_replace(COALESCE(v_pol.qual, 'true'), 'can_edit\(', 'can_modify(', 'gi');
    v_new_check := regexp_replace(COALESCE(v_pol.with_check, v_new_qual), 'can_edit\(', 'can_modify(', 'gi');

    EXECUTE format('DROP POLICY IF EXISTS %I ON %I.%I', v_pol.policyname, v_pol.schemaname, v_pol.tablename);

    v_sql := format(
      'CREATE POLICY %I ON %I.%I FOR UPDATE TO %s USING (%s) WITH CHECK (%s)',
      v_pol.policyname,
      v_pol.schemaname,
      v_pol.tablename,
      array_to_string(v_pol.roles, ', '),
      v_new_qual,
      v_new_check
    );
    EXECUTE v_sql;
  END LOOP;
END $$;

-- ============================================================================
-- [5] Deduplicate `store_settings` & `loyalty_settings` (User-Approved Rows)
--     + Enforce Singleton Unique Index on both tables
-- ============================================================================

-- Archive snapshot of deleted duplicate rows into admin_audit_log before removal
INSERT INTO public.admin_audit_log (action, details)
SELECT
  'settings_duplicate_removed',
  jsonb_build_object(
    'table', 'store_settings',
    'kept_id', '64d922e0-ec57-43b8-880d-1c560b968916',
    'removed_row', to_jsonb(s)
  )
FROM public.store_settings s
WHERE s.id = '5a53f82e-2944-4c29-a942-1cef75b81cb6'::uuid
  AND EXISTS (
    SELECT 1 FROM public.store_settings
    WHERE id = '64d922e0-ec57-43b8-880d-1c560b968916'::uuid
  );

DELETE FROM public.store_settings
WHERE id = '5a53f82e-2944-4c29-a942-1cef75b81cb6'::uuid
  AND EXISTS (
    SELECT 1 FROM public.store_settings
    WHERE id = '64d922e0-ec57-43b8-880d-1c560b968916'::uuid
  );

INSERT INTO public.admin_audit_log (action, details)
SELECT
  'settings_duplicate_removed',
  jsonb_build_object(
    'table', 'loyalty_settings',
    'kept_id', '3193fd36-12a5-4b65-9199-7ff2806914bc',
    'removed_row', to_jsonb(l)
  )
FROM public.loyalty_settings l
WHERE l.id = '67f84a43-aca3-4c8a-8b89-b65202671909'::uuid
  AND EXISTS (
    SELECT 1 FROM public.loyalty_settings
    WHERE id = '3193fd36-12a5-4b65-9199-7ff2806914bc'::uuid
  );

DELETE FROM public.loyalty_settings
WHERE id = '67f84a43-aca3-4c8a-8b89-b65202671909'::uuid
  AND EXISTS (
    SELECT 1 FROM public.loyalty_settings
    WHERE id = '3193fd36-12a5-4b65-9199-7ff2806914bc'::uuid
  );

-- Enforce strictly at most 1 row in each singleton settings table
CREATE UNIQUE INDEX IF NOT EXISTS store_settings_singleton_uidx
  ON public.store_settings ((true));

CREATE UNIQUE INDEX IF NOT EXISTS loyalty_settings_singleton_uidx
  ON public.loyalty_settings ((true));

-- ============================================================================
-- [6] Soft Archive on `public.orders` + Exclude Archived Orders from Stats RPC
-- ============================================================================
ALTER TABLE public.orders
  ADD COLUMN IF NOT EXISTS archived_at timestamptz NULL,
  ADD COLUMN IF NOT EXISTS archived_by uuid NULL REFERENCES auth.users(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS orders_active_created_at_idx
  ON public.orders (created_at DESC)
  WHERE archived_at IS NULL;

CREATE OR REPLACE FUNCTION public.dashboard_stats(p_days integer DEFAULT 30)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_days integer := GREATEST(1, LEAST(365, COALESCE(p_days, 30)));
  v_since timestamptz := now() - make_interval(days => v_days);
  v_today_start timestamptz := date_trunc('day', now());
  v_total_sales numeric := 0;
  v_orders_count integer := 0;
  v_new_orders_today integer := 0;
  v_non_cancelled_count integer := 0;
  v_avg_order_value numeric := 0;
  v_low_stock_count integer := 0;
  v_profit_available boolean := false;
  v_top_products jsonb := '[]'::jsonb;
BEGIN
  IF coalesce(auth.role(), '') <> 'service_role'
     AND NOT public.is_admin(auth.uid())
  THEN
    RAISE EXCEPTION 'Unauthorized: admin access required';
  END IF;

  SELECT
    COALESCE(SUM(CASE WHEN o.status NOT IN ('cancelled', 'returned') THEN o.total ELSE 0 END), 0),
    COUNT(*)::integer,
    COUNT(*) FILTER (WHERE o.created_at >= v_today_start)::integer,
    COUNT(*) FILTER (WHERE o.status NOT IN ('cancelled', 'returned'))::integer
  INTO
    v_total_sales,
    v_orders_count,
    v_new_orders_today,
    v_non_cancelled_count
  FROM public.orders o
  WHERE o.created_at >= v_since
    AND o.archived_at IS NULL;

  IF v_non_cancelled_count > 0 THEN
    v_avg_order_value := ROUND((v_total_sales / v_non_cancelled_count)::numeric, 2);
  END IF;

  SELECT COUNT(*)::integer
  INTO v_low_stock_count
  FROM public.products p
  WHERE p.status = true
    AND p.stock <= 5;

  SELECT EXISTS (
    SELECT 1
    FROM public.products p
    WHERE p.cost_price IS NOT NULL
      AND p.cost_price > 0
  )
  INTO v_profit_available;

  SELECT COALESCE(
    jsonb_agg(
      jsonb_build_object(
        'id', t.product_id,
        'name', t.product_name,
        'sold', t.sold,
        'revenue', t.revenue
      )
      ORDER BY t.sold DESC, t.revenue DESC
    ),
    '[]'::jsonb
  )
  INTO v_top_products
  FROM (
    SELECT
      oi.product_id,
      MAX(oi.product_name) AS product_name,
      SUM(oi.quantity)::integer AS sold,
      ROUND(SUM(oi.price * oi.quantity)::numeric, 2) AS revenue
    FROM public.order_items oi
    JOIN public.orders o ON o.id = oi.order_id
    WHERE o.created_at >= v_since
      AND o.archived_at IS NULL
      AND o.status NOT IN ('cancelled', 'returned')
    GROUP BY oi.product_id, CASE WHEN oi.product_id IS NULL THEN oi.product_name ELSE NULL END
    ORDER BY sold DESC, revenue DESC
    LIMIT 10
  ) t;

  RETURN jsonb_build_object(
    'total_sales', v_total_sales,
    'orders_count', v_orders_count,
    'new_orders_today', v_new_orders_today,
    'non_cancelled_count', v_non_cancelled_count,
    'avg_order_value', v_avg_order_value,
    'low_stock_count', v_low_stock_count,
    'profit_available', v_profit_available,
    'top_products', v_top_products
  );
END;
$$;

REVOKE ALL ON FUNCTION public.dashboard_stats(integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.dashboard_stats(integer) TO authenticated, service_role;

COMMIT;

-- ============================================================================
-- VERIFICATION QUERY (Run after COMMIT)
-- ============================================================================
-- SELECT jsonb_build_object(
--   'store_settings_count', (SELECT COUNT(*) FROM public.store_settings),
--   'loyalty_settings_count', (SELECT COUNT(*) FROM public.loyalty_settings),
--   'can_modify_exists', EXISTS (SELECT 1 FROM pg_proc WHERE pronamespace = 'public'::regnamespace AND proname = 'can_modify'),
--   'orders_archived_cols', (
--     SELECT array_agg(column_name ORDER BY column_name)
--     FROM information_schema.columns
--     WHERE table_schema = 'public' AND table_name = 'orders' AND column_name IN ('archived_at', 'archived_by')
--   ),
--   'site_settings_policies', (
--     SELECT jsonb_agg(jsonb_build_object('policy', policyname, 'cmd', cmd, 'qual', qual, 'with_check', with_check))
--     FROM pg_policies WHERE schemaname = 'public' AND tablename = 'site_settings'
--   )
-- );

-- ============================================================================
-- ROLLBACK SCRIPT
-- ============================================================================
-- BEGIN;
-- DROP INDEX IF EXISTS public.store_settings_singleton_uidx;
-- DROP INDEX IF EXISTS public.loyalty_settings_singleton_uidx;
-- DROP INDEX IF EXISTS public.orders_active_created_at_idx;
-- -- Note: Removed duplicate settings rows were archived in admin_audit_log
-- --       under action = 'settings_duplicate_removed' if restoration is ever needed.
-- UPDATE public.orders SET archived_at = NULL, archived_by = NULL WHERE archived_at IS NOT NULL;
-- ALTER TABLE public.orders DROP COLUMN IF EXISTS archived_by;
-- ALTER TABLE public.orders DROP COLUMN IF EXISTS archived_at;
-- -- Restore prior site_settings policies if needed (from verification_report snapshot)
-- COMMIT;
