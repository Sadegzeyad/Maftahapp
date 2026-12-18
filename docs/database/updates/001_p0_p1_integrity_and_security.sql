-- ============================================================================
-- UPDATE 001: P0 + P1 Database Integrity, Security RLS & Missing RPC Pack
-- ============================================================================
-- Target      : Supabase SQL Editor (PostgreSQL)
-- Version     : v1.1.0
-- Date        : 2026-12-10
-- Idempotent  : YES (Safe to run multiple times without breaking live data)
-- Scope       :
--   [P0-1] Fix product_categories.category_id FK (SET NULL -> CASCADE)
--   [P0-2] Protect historical order_items, affiliate_earnings & coupon_redemptions
--   [P0-3] Fix guard_category_commission() trigger (commission_percent + INSERT + is_admin)
--   [P0-4] Harden RLS on site_settings, role_permissions, admin_audit_log, deletes & store-media
--   [P0-5] Create missing public.dashboard_stats(p_days integer) RPC
--   [P1-1] Clean orphan refs & add missing FKs (orders.user_id, order_items.option_value_id, ad_drafts.product_id)
--   [P1-2] Add safe unique index on invoices(order_id) when no duplicates exist
--   [P1-3] Add non-destructive CHECK (... NOT VALID) constraints on prices, stock & quantities
-- ============================================================================

BEGIN;

-- ============================================================================
-- [P0-1] Fix product_categories.category_id FK contradiction
--        category_id is NOT NULL, so ON DELETE SET NULL fails with 23502.
--        Replace with ON DELETE CASCADE.
-- ============================================================================
DO $$
DECLARE
  fk_name text;
BEGIN
  FOR fk_name IN
    SELECT con.conname
    FROM pg_constraint con
    JOIN pg_class rel ON rel.oid = con.conrelid
    JOIN pg_namespace nsp ON nsp.oid = rel.relnamespace
    JOIN pg_attribute att ON att.attrelid = con.conrelid AND att.attnum = ANY(con.conkey)
    WHERE nsp.nspname = 'public'
      AND rel.relname = 'product_categories'
      AND con.contype = 'f'
      AND att.attname = 'category_id'
  LOOP
    EXECUTE format('ALTER TABLE public.product_categories DROP CONSTRAINT IF EXISTS %I', fk_name);
  END LOOP;
END $$;

ALTER TABLE public.product_categories
  ADD CONSTRAINT product_categories_category_id_fkey
  FOREIGN KEY (category_id)
  REFERENCES public.categories(id)
  ON DELETE CASCADE;

-- ============================================================================
-- [P0-2] Protect historical financial & order records from accidental CASCADE
-- ============================================================================

-- 2a) order_items.product_id -> ON DELETE SET NULL (preserve historical orders)
ALTER TABLE public.order_items
  ALTER COLUMN product_id DROP NOT NULL;

DO $$
DECLARE
  fk_name text;
BEGIN
  FOR fk_name IN
    SELECT con.conname
    FROM pg_constraint con
    JOIN pg_class rel ON rel.oid = con.conrelid
    JOIN pg_namespace nsp ON nsp.oid = rel.relnamespace
    JOIN pg_attribute att ON att.attrelid = con.conrelid AND att.attnum = ANY(con.conkey)
    WHERE nsp.nspname = 'public'
      AND rel.relname = 'order_items'
      AND con.contype = 'f'
      AND att.attname = 'product_id'
  LOOP
    EXECUTE format('ALTER TABLE public.order_items DROP CONSTRAINT IF EXISTS %I', fk_name);
  END LOOP;
END $$;

ALTER TABLE public.order_items
  ADD CONSTRAINT order_items_product_id_fkey
  FOREIGN KEY (product_id)
  REFERENCES public.products(id)
  ON DELETE SET NULL;

-- 2b) affiliate_earnings.influencer_id -> ON DELETE RESTRICT
DO $$
DECLARE
  fk_name text;
BEGIN
  FOR fk_name IN
    SELECT con.conname
    FROM pg_constraint con
    JOIN pg_class rel ON rel.oid = con.conrelid
    JOIN pg_namespace nsp ON nsp.oid = rel.relnamespace
    JOIN pg_attribute att ON att.attrelid = con.conrelid AND att.attnum = ANY(con.conkey)
    WHERE nsp.nspname = 'public'
      AND rel.relname = 'affiliate_earnings'
      AND con.contype = 'f'
      AND att.attname = 'influencer_id'
  LOOP
    EXECUTE format('ALTER TABLE public.affiliate_earnings DROP CONSTRAINT IF EXISTS %I', fk_name);
  END LOOP;
END $$;

ALTER TABLE public.affiliate_earnings
  ADD CONSTRAINT affiliate_earnings_influencer_id_fkey
  FOREIGN KEY (influencer_id)
  REFERENCES public.influencers(id)
  ON DELETE RESTRICT;

-- 2c) coupon_redemptions.coupon_id -> ON DELETE RESTRICT
DO $$
DECLARE
  fk_name text;
BEGIN
  FOR fk_name IN
    SELECT con.conname
    FROM pg_constraint con
    JOIN pg_class rel ON rel.oid = con.conrelid
    JOIN pg_namespace nsp ON nsp.oid = rel.relnamespace
    JOIN pg_attribute att ON att.attrelid = con.conrelid AND att.attnum = ANY(con.conkey)
    WHERE nsp.nspname = 'public'
      AND rel.relname = 'coupon_redemptions'
      AND con.contype = 'f'
      AND att.attname = 'coupon_id'
  LOOP
    EXECUTE format('ALTER TABLE public.coupon_redemptions DROP CONSTRAINT IF EXISTS %I', fk_name);
  END LOOP;
END $$;

ALTER TABLE public.coupon_redemptions
  ADD CONSTRAINT coupon_redemptions_coupon_id_fkey
  FOREIGN KEY (coupon_id)
  REFERENCES public.discount_coupons(id)
  ON DELETE RESTRICT;

-- ============================================================================
-- [P0-3] Fix guard_category_commission() trigger function
--        Uses real column `commission_percent`, handles INSERT safely, and
--        permits both admin & super_admin via public.is_admin(auth.uid()).
-- ============================================================================
CREATE OR REPLACE FUNCTION public.guard_category_commission()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NEW.commission_percent IS DISTINCT FROM (CASE WHEN TG_OP = 'UPDATE' THEN OLD.commission_percent ELSE NULL END)
     AND coalesce(auth.role(), '') <> 'service_role'
     AND NOT public.is_admin(auth.uid())
  THEN
    RAISE EXCEPTION 'Only administrators may modify category commission rates';
  END IF;
  RETURN NEW;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.guard_category_commission() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_guard_category_commission ON public.categories;
CREATE TRIGGER trg_guard_category_commission
  BEFORE INSERT OR UPDATE ON public.categories
  FOR EACH ROW
  EXECUTE FUNCTION public.guard_category_commission();

-- ============================================================================
-- [P0-4] Security & RLS Hardening (site_settings, role_permissions, audit & media)
-- ============================================================================

-- Migrate legacy exposed cost map into secrets group
INSERT INTO public.site_settings (key, value, "group", description)
SELECT
  'admin_product_costs_secret',
  value,
  'secrets',
  'أسعار التكلفة السرية وربط المنتجات بالموردين'
FROM public.site_settings
WHERE key = 'admin_product_costs_map'
ON CONFLICT (key) DO UPDATE
  SET value = EXCLUDED.value,
      "group" = 'secrets',
      updated_at = now();

DELETE FROM public.site_settings WHERE key = 'admin_product_costs_map';

-- Move legacy AI assistant settings out of public-readable store_features group
UPDATE public.site_settings
SET "group" = 'internal', updated_at = now()
WHERE key = 'store_ai_assistant_settings'
  AND "group" = 'store_features';

-- Tighten site_settings RLS
DROP POLICY IF EXISTS "Anyone reads public settings" ON public.site_settings;
CREATE POLICY "Anyone reads public settings"
  ON public.site_settings
  FOR SELECT
  TO anon
  USING (
    "group" NOT IN ('meta', 'backup', 'internal', 'notifications', 'secrets', 'inventory', 'store_features')
    AND key NOT ILIKE '%token%'
    AND key NOT ILIKE '%secret%'
    AND key NOT ILIKE '%cost%'
  );

DROP POLICY IF EXISTS "Read public settings or staff" ON public.site_settings;
CREATE POLICY "Read public settings or staff"
  ON public.site_settings
  FOR SELECT
  TO authenticated
  USING (
    (
      "group" NOT IN ('meta', 'backup', 'internal', 'notifications', 'secrets', 'inventory', 'store_features')
      AND key NOT ILIKE '%token%'
      AND key NOT ILIKE '%secret%'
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

-- Restrict role_permissions mutations strictly to super_admin
DROP POLICY IF EXISTS "Staff insert role_permissions" ON public.role_permissions;
CREATE POLICY "Staff insert role_permissions"
  ON public.role_permissions
  FOR INSERT
  TO authenticated
  WITH CHECK ((SELECT public.has_role((SELECT auth.uid()), 'super_admin')));

DROP POLICY IF EXISTS "Staff update role_permissions" ON public.role_permissions;
CREATE POLICY "Staff update role_permissions"
  ON public.role_permissions
  FOR UPDATE
  TO authenticated
  USING ((SELECT public.has_role((SELECT auth.uid()), 'super_admin')))
  WITH CHECK ((SELECT public.has_role((SELECT auth.uid()), 'super_admin')));

DROP POLICY IF EXISTS "Staff delete role_permissions" ON public.role_permissions;
CREATE POLICY "Staff delete role_permissions"
  ON public.role_permissions
  FOR DELETE
  TO authenticated
  USING ((SELECT public.has_role((SELECT auth.uid()), 'super_admin')));

-- Restrict catalog/content DELETEs to admins only
DROP POLICY IF EXISTS "Staff delete products" ON public.products;
CREATE POLICY "Staff delete products" ON public.products FOR DELETE TO authenticated
  USING ((SELECT public.is_admin((SELECT auth.uid()))));

DROP POLICY IF EXISTS "Staff delete categories" ON public.categories;
CREATE POLICY "Staff delete categories" ON public.categories FOR DELETE TO authenticated
  USING ((SELECT public.is_admin((SELECT auth.uid()))));

DROP POLICY IF EXISTS "Staff delete brands" ON public.brands;
CREATE POLICY "Staff delete brands" ON public.brands FOR DELETE TO authenticated
  USING ((SELECT public.is_admin((SELECT auth.uid()))));

DROP POLICY IF EXISTS "Staff delete banners" ON public.banners;
CREATE POLICY "Staff delete banners" ON public.banners FOR DELETE TO authenticated
  USING ((SELECT public.is_admin((SELECT auth.uid()))));

DROP POLICY IF EXISTS "Staff delete delivery_zones" ON public.delivery_zones;
CREATE POLICY "Staff delete delivery_zones" ON public.delivery_zones FOR DELETE TO authenticated
  USING ((SELECT public.is_admin((SELECT auth.uid()))));

DROP POLICY IF EXISTS "Staff delete loyalty_rewards" ON public.loyalty_rewards;
CREATE POLICY "Staff delete loyalty_rewards" ON public.loyalty_rewards FOR DELETE TO authenticated
  USING ((SELECT public.is_admin((SELECT auth.uid()))));

DROP POLICY IF EXISTS "Staff delete product_categories" ON public.product_categories;
CREATE POLICY "Staff delete product_categories" ON public.product_categories FOR DELETE TO authenticated
  USING ((SELECT public.is_admin((SELECT auth.uid()))));

DROP POLICY IF EXISTS "Staff delete product_colors" ON public.product_colors;
CREATE POLICY "Staff delete product_colors" ON public.product_colors FOR DELETE TO authenticated
  USING ((SELECT public.is_admin((SELECT auth.uid()))));

DROP POLICY IF EXISTS "Staff delete product_option_values" ON public.product_option_values;
CREATE POLICY "Staff delete product_option_values" ON public.product_option_values FOR DELETE TO authenticated
  USING ((SELECT public.is_admin((SELECT auth.uid()))));

DROP POLICY IF EXISTS "Staff delete product_options" ON public.product_options;
CREATE POLICY "Staff delete product_options" ON public.product_options FOR DELETE TO authenticated
  USING ((SELECT public.is_admin((SELECT auth.uid()))));

DROP POLICY IF EXISTS "Staff delete product_prices" ON public.product_prices;
CREATE POLICY "Staff delete product_prices" ON public.product_prices FOR DELETE TO authenticated
  USING ((SELECT public.is_admin((SELECT auth.uid()))));

DROP POLICY IF EXISTS "Staff delete testimonials" ON public.testimonials;
CREATE POLICY "Staff delete testimonials" ON public.testimonials FOR DELETE TO authenticated
  USING ((SELECT public.is_admin((SELECT auth.uid()))));

DROP POLICY IF EXISTS "Staff delete themes" ON public.themes;
CREATE POLICY "Staff delete themes" ON public.themes FOR DELETE TO authenticated
  USING ((SELECT public.is_admin((SELECT auth.uid()))));

-- Protect admin_audit_log from tampering
DROP POLICY IF EXISTS "Staff update admin_audit_log" ON public.admin_audit_log;
DROP POLICY IF EXISTS "Staff insert admin_audit_log" ON public.admin_audit_log;
CREATE POLICY "Staff insert admin_audit_log" ON public.admin_audit_log FOR INSERT TO authenticated
  WITH CHECK ((SELECT public.is_admin((SELECT auth.uid()))));

-- Align store-media bucket policies (editors write catalog media; receipts folders blocked)
DROP POLICY IF EXISTS "Admins manage store-media" ON storage.objects;
DROP POLICY IF EXISTS "Admin upload store-media" ON storage.objects;
DROP POLICY IF EXISTS "Admin update store-media" ON storage.objects;
DROP POLICY IF EXISTS "Admin delete store-media" ON storage.objects;
DROP POLICY IF EXISTS "store media admin insert" ON storage.objects;
DROP POLICY IF EXISTS "store media editors insert" ON storage.objects;
DROP POLICY IF EXISTS "store media admin update" ON storage.objects;
DROP POLICY IF EXISTS "store media editors update" ON storage.objects;

CREATE POLICY "store media editors insert"
  ON storage.objects
  FOR INSERT
  TO authenticated
  WITH CHECK (
    bucket_id = 'store-media'
    AND coalesce((storage.foldername(name))[1], '') NOT IN ('receipts', 'order-receipts')
    AND (SELECT public.can_edit((SELECT auth.uid())))
  );

CREATE POLICY "store media editors update"
  ON storage.objects
  FOR UPDATE
  TO authenticated
  USING (
    bucket_id = 'store-media'
    AND (SELECT public.can_edit((SELECT auth.uid())))
  )
  WITH CHECK (
    bucket_id = 'store-media'
    AND coalesce((storage.foldername(name))[1], '') NOT IN ('receipts', 'order-receipts')
    AND (SELECT public.can_edit((SELECT auth.uid())))
  );

CREATE POLICY "Admins delete store-media"
  ON storage.objects
  FOR DELETE
  TO authenticated
  USING (
    bucket_id = 'store-media'
    AND (SELECT public.is_admin((SELECT auth.uid())))
  );

-- ============================================================================
-- [P0-5] Create missing public.dashboard_stats(p_days integer) RPC
--        Called by src/lib/admin/dashboard.functions.ts
-- ============================================================================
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
  WHERE o.created_at >= v_since;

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

-- ============================================================================
-- [P1-1] Clean orphan references & add missing Foreign Keys + Indexes
-- ============================================================================

-- 1a) orders.user_id -> auth.users(id) ON DELETE SET NULL
UPDATE public.orders o
SET user_id = NULL
WHERE o.user_id IS NOT NULL
  AND NOT EXISTS (SELECT 1 FROM auth.users u WHERE u.id = o.user_id);

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'orders_user_id_fkey'
      AND conrelid = 'public.orders'::regclass
  ) THEN
    ALTER TABLE public.orders
      ADD CONSTRAINT orders_user_id_fkey
      FOREIGN KEY (user_id)
      REFERENCES auth.users(id)
      ON DELETE SET NULL;
  END IF;
END $$;

-- 1b) order_items.option_value_id -> product_option_values(id) ON DELETE SET NULL
UPDATE public.order_items oi
SET option_value_id = NULL
WHERE oi.option_value_id IS NOT NULL
  AND NOT EXISTS (SELECT 1 FROM public.product_option_values v WHERE v.id = oi.option_value_id);

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'order_items_option_value_id_fkey'
      AND conrelid = 'public.order_items'::regclass
  ) THEN
    ALTER TABLE public.order_items
      ADD CONSTRAINT order_items_option_value_id_fkey
      FOREIGN KEY (option_value_id)
      REFERENCES public.product_option_values(id)
      ON DELETE SET NULL;
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS order_items_option_value_id_idx
  ON public.order_items (option_value_id);

-- 1c) ad_drafts.product_id -> products(id) ON DELETE SET NULL
UPDATE public.ad_drafts a
SET product_id = NULL
WHERE a.product_id IS NOT NULL
  AND NOT EXISTS (SELECT 1 FROM public.products p WHERE p.id = a.product_id);

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'ad_drafts_product_id_fkey'
      AND conrelid = 'public.ad_drafts'::regclass
  ) THEN
    ALTER TABLE public.ad_drafts
      ADD CONSTRAINT ad_drafts_product_id_fkey
      FOREIGN KEY (product_id)
      REFERENCES public.products(id)
      ON DELETE SET NULL;
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS ad_drafts_product_id_idx
  ON public.ad_drafts (product_id);

-- ============================================================================
-- [P1-2] Safe unique index on invoices(order_id)
--        Only creates the unique index if no duplicate order_id rows exist,
--        avoiding transaction rollback on legacy databases with duplicates.
-- ============================================================================
DO $$
DECLARE
  dup_count integer;
BEGIN
  SELECT COUNT(*)
  INTO dup_count
  FROM (
    SELECT order_id
    FROM public.invoices
    GROUP BY order_id
    HAVING COUNT(*) > 1
  ) d;

  IF dup_count = 0 THEN
    CREATE UNIQUE INDEX IF NOT EXISTS invoices_order_id_uidx
      ON public.invoices (order_id);
  ELSE
    RAISE NOTICE 'Skipped invoices_order_id_uidx: found % order(s) with multiple invoices. Deduplicate public.invoices first, then re-run.', dup_count;
  END IF;
END $$;

-- ============================================================================
-- [P1-3] Non-destructive numeric & domain CHECK constraints (NOT VALID)
--        Enforces rules on all new/updated rows immediately without failing on
--        any historical out-of-range row.
-- ============================================================================
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'products_price_non_negative_chk' AND conrelid = 'public.products'::regclass) THEN
    ALTER TABLE public.products ADD CONSTRAINT products_price_non_negative_chk CHECK (price >= 0) NOT VALID;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'products_stock_non_negative_chk' AND conrelid = 'public.products'::regclass) THEN
    ALTER TABLE public.products ADD CONSTRAINT products_stock_non_negative_chk CHECK (stock >= 0) NOT VALID;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'product_option_values_stock_non_negative_chk' AND conrelid = 'public.product_option_values'::regclass) THEN
    ALTER TABLE public.product_option_values ADD CONSTRAINT product_option_values_stock_non_negative_chk CHECK (stock >= 0) NOT VALID;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'order_items_quantity_positive_chk' AND conrelid = 'public.order_items'::regclass) THEN
    ALTER TABLE public.order_items ADD CONSTRAINT order_items_quantity_positive_chk CHECK (quantity > 0) NOT VALID;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'order_items_price_non_negative_chk' AND conrelid = 'public.order_items'::regclass) THEN
    ALTER TABLE public.order_items ADD CONSTRAINT order_items_price_non_negative_chk CHECK (price >= 0) NOT VALID;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'orders_amounts_non_negative_chk' AND conrelid = 'public.orders'::regclass) THEN
    ALTER TABLE public.orders ADD CONSTRAINT orders_amounts_non_negative_chk CHECK (subtotal >= 0 AND delivery_fee >= 0 AND discount >= 0 AND total >= 0) NOT VALID;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'product_reviews_rating_range_chk' AND conrelid = 'public.product_reviews'::regclass) THEN
    ALTER TABLE public.product_reviews ADD CONSTRAINT product_reviews_rating_range_chk CHECK (rating BETWEEN 1 AND 5) NOT VALID;
  END IF;
END $$;

COMMIT;

-- ============================================================================
-- POST-RUN VERIFICATION QUERY (Optional — run separately to inspect results)
-- ============================================================================
-- SELECT conname, conrelid::regclass AS table_name, pg_get_constraintdef(oid) AS definition
-- FROM pg_constraint
-- WHERE conname IN (
--   'product_categories_category_id_fkey',
--   'order_items_product_id_fkey',
--   'affiliate_earnings_influencer_id_fkey',
--   'coupon_redemptions_coupon_id_fkey',
--   'orders_user_id_fkey',
--   'order_items_option_value_id_fkey',
--   'ad_drafts_product_id_fkey'
-- )
-- ORDER BY table_name, conname;
--
-- SELECT public.dashboard_stats(30);
