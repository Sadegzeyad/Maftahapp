-- ============================================================================
-- Migration: 004_batch_c_d_checks_and_cleanup.sql
-- Version:   v1.4.0 (Batches C & D — Items [9] & [10])
-- Purpose:
--   [9]  Validate all 7 existing NOT VALID CHECK constraints across products,
--        product_option_values, order_items, orders, and product_reviews, and
--        add + validate `products_discount_price_valid_chk`
--        (`discount_price IS NULL OR (discount_price > 0 AND discount_price < price)`).
--   [10] Drop the 2 redundant indexes on `public.invoices(order_id)`
--        (`invoices_order_id_uidx`, `invoices_order_id_idx`) while verifying
--        the primary UNIQUE constraint `invoices_order_id_key` remains intact,
--        and clean up the 69 expired `meta_oauth_state_meta_*` rows in
--        `public.site_settings` (with an audit summary entry and strict guards
--        preserving active Meta configuration & credentials).
--
-- User Approval:
--   - Explicitly approved by store owner on 2026-12-11:
--     ("فعل القيود — نعم مع حذف الزوائد المنتهيه")
--   - Store owner confirmed manual pricing fix for the 2 previously invalid
--     discount_price products prior to execution.
--
-- Governance:
--   - Kept under docs/database/updates/ (does NOT touch supabase/migrations/ or drizzle/).
--   - Atomic (`BEGIN; ... COMMIT;`), idempotent, and safe to re-run.
-- ============================================================================

BEGIN;

-- ============================================================================
-- [9a] Pre-validation safety check: fail early with exact counts if any row
--      violates one of the 8 CHECK rules before validating constraints.
-- ============================================================================
DO $$
DECLARE
  v_bad_price integer;
  v_bad_stock integer;
  v_bad_discount integer;
  v_bad_opt_stock integer;
  v_bad_oi_qty integer;
  v_bad_oi_price integer;
  v_bad_order_amt integer;
  v_bad_review_rating integer;
  v_bad_discount_sample text;
BEGIN
  SELECT COUNT(*) INTO v_bad_price
  FROM public.products
  WHERE price < 0;

  SELECT COUNT(*) INTO v_bad_stock
  FROM public.products
  WHERE stock < 0;

  SELECT COUNT(*) INTO v_bad_discount
  FROM public.products
  WHERE discount_price IS NOT NULL
    AND (discount_price <= 0 OR discount_price >= price);

  SELECT COUNT(*) INTO v_bad_opt_stock
  FROM public.product_option_values
  WHERE stock < 0;

  SELECT COUNT(*) INTO v_bad_oi_qty
  FROM public.order_items
  WHERE quantity <= 0;

  SELECT COUNT(*) INTO v_bad_oi_price
  FROM public.order_items
  WHERE price < 0;

  SELECT COUNT(*) INTO v_bad_order_amt
  FROM public.orders
  WHERE subtotal < 0 OR delivery_fee < 0 OR discount < 0 OR total < 0;

  SELECT COUNT(*) INTO v_bad_review_rating
  FROM public.product_reviews
  WHERE rating < 1 OR rating > 5;

  IF v_bad_discount > 0 THEN
    SELECT string_agg(format('%s (price=%s, discount_price=%s)', name, price, discount_price), ' | ')
    INTO v_bad_discount_sample
    FROM (
      SELECT name, price, discount_price
      FROM public.products
      WHERE discount_price IS NOT NULL
        AND (discount_price <= 0 OR discount_price >= price)
      LIMIT 5
    ) s;
  END IF;

  IF v_bad_price > 0
     OR v_bad_stock > 0
     OR v_bad_discount > 0
     OR v_bad_opt_stock > 0
     OR v_bad_oi_qty > 0
     OR v_bad_oi_price > 0
     OR v_bad_order_amt > 0
     OR v_bad_review_rating > 0
  THEN
    RAISE EXCEPTION
      'CHECK pre-validation failed — products.price<0: %, products.stock<0: %, products.invalid_discount: % [%], option_values.stock<0: %, order_items.qty<=0: %, order_items.price<0: %, orders.negative_amounts: %, reviews.bad_rating: %',
      v_bad_price,
      v_bad_stock,
      v_bad_discount,
      COALESCE(v_bad_discount_sample, ''),
      v_bad_opt_stock,
      v_bad_oi_qty,
      v_bad_oi_price,
      v_bad_order_amt,
      v_bad_review_rating;
  END IF;
END $$;

-- ============================================================================
-- [9b] Ensure all 8 CHECK constraints exist and are fully VALIDATED
-- ============================================================================
DO $$
BEGIN
  -- 1. products_price_non_negative_chk
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'products_price_non_negative_chk'
      AND conrelid = 'public.products'::regclass
  ) THEN
    ALTER TABLE public.products
      ADD CONSTRAINT products_price_non_negative_chk CHECK (price >= 0);
  ELSE
    ALTER TABLE public.products
      VALIDATE CONSTRAINT products_price_non_negative_chk;
  END IF;

  -- 2. products_stock_non_negative_chk
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'products_stock_non_negative_chk'
      AND conrelid = 'public.products'::regclass
  ) THEN
    ALTER TABLE public.products
      ADD CONSTRAINT products_stock_non_negative_chk CHECK (stock >= 0);
  ELSE
    ALTER TABLE public.products
      VALIDATE CONSTRAINT products_stock_non_negative_chk;
  END IF;

  -- 3. products_discount_price_valid_chk (New validated discount rule)
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'products_discount_price_valid_chk'
      AND conrelid = 'public.products'::regclass
  ) THEN
    ALTER TABLE public.products
      ADD CONSTRAINT products_discount_price_valid_chk
      CHECK (discount_price IS NULL OR (discount_price > 0 AND discount_price < price));
  ELSE
    ALTER TABLE public.products
      VALIDATE CONSTRAINT products_discount_price_valid_chk;
  END IF;

  -- 4. product_option_values_stock_non_negative_chk
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'product_option_values_stock_non_negative_chk'
      AND conrelid = 'public.product_option_values'::regclass
  ) THEN
    ALTER TABLE public.product_option_values
      ADD CONSTRAINT product_option_values_stock_non_negative_chk CHECK (stock >= 0);
  ELSE
    ALTER TABLE public.product_option_values
      VALIDATE CONSTRAINT product_option_values_stock_non_negative_chk;
  END IF;

  -- 5. order_items_quantity_positive_chk
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'order_items_quantity_positive_chk'
      AND conrelid = 'public.order_items'::regclass
  ) THEN
    ALTER TABLE public.order_items
      ADD CONSTRAINT order_items_quantity_positive_chk CHECK (quantity > 0);
  ELSE
    ALTER TABLE public.order_items
      VALIDATE CONSTRAINT order_items_quantity_positive_chk;
  END IF;

  -- 6. order_items_price_non_negative_chk
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'order_items_price_non_negative_chk'
      AND conrelid = 'public.order_items'::regclass
  ) THEN
    ALTER TABLE public.order_items
      ADD CONSTRAINT order_items_price_non_negative_chk CHECK (price >= 0);
  ELSE
    ALTER TABLE public.order_items
      VALIDATE CONSTRAINT order_items_price_non_negative_chk;
  END IF;

  -- 7. orders_amounts_non_negative_chk
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'orders_amounts_non_negative_chk'
      AND conrelid = 'public.orders'::regclass
  ) THEN
    ALTER TABLE public.orders
      ADD CONSTRAINT orders_amounts_non_negative_chk
      CHECK (subtotal >= 0 AND delivery_fee >= 0 AND discount >= 0 AND total >= 0);
  ELSE
    ALTER TABLE public.orders
      VALIDATE CONSTRAINT orders_amounts_non_negative_chk;
  END IF;

  -- 8. product_reviews_rating_range_chk
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'product_reviews_rating_range_chk'
      AND conrelid = 'public.product_reviews'::regclass
  ) THEN
    ALTER TABLE public.product_reviews
      ADD CONSTRAINT product_reviews_rating_range_chk CHECK (rating BETWEEN 1 AND 5);
  ELSE
    ALTER TABLE public.product_reviews
      VALIDATE CONSTRAINT product_reviews_rating_range_chk;
  END IF;
END $$;

-- ============================================================================
-- [10a] Drop redundant duplicate indexes on `public.invoices(order_id)`
--       Guard: only drop duplicates when canonical UNIQUE `invoices_order_id_key`
--       is verified to exist on `public.invoices`.
-- ============================================================================
DO $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM pg_indexes
    WHERE schemaname = 'public'
      AND tablename = 'invoices'
      AND indexname = 'invoices_order_id_key'
  ) THEN
    DROP INDEX IF EXISTS public.invoices_order_id_uidx;
    DROP INDEX IF EXISTS public.invoices_order_id_idx;
  ELSE
    RAISE NOTICE 'Skipped dropping duplicate invoice indexes because invoices_order_id_key was not found.';
  END IF;
END $$;

-- ============================================================================
-- [10b] Clean up expired `meta_oauth_state_meta_*` rows in `public.site_settings`
--       Guard: strictly targets legacy `"group" = 'meta_integration'` and keys
--       matching `meta_oauth_state_meta_%` (never touches `meta_app_credentials`,
--       `meta_campaigns_list`, `meta_integration_config`, or `meta_oauth_state`).
--       Logs a non-sensitive summary entry in `public.admin_audit_log`.
-- ============================================================================
DO $$
DECLARE
  v_deleted_count integer := 0;
  v_oldest timestamptz;
  v_newest timestamptz;
BEGIN
  SELECT COUNT(*), MIN(updated_at), MAX(updated_at)
  INTO v_deleted_count, v_oldest, v_newest
  FROM public.site_settings
  WHERE "group" = 'meta_integration'
    AND key LIKE 'meta_oauth_state_meta_%'
    AND key <> 'meta_oauth_state';

  IF v_deleted_count > 0 THEN
    DELETE FROM public.site_settings
    WHERE "group" = 'meta_integration'
      AND key LIKE 'meta_oauth_state_meta_%'
      AND key <> 'meta_oauth_state';

    INSERT INTO public.admin_audit_log (action, details)
    VALUES (
      'expired_meta_oauth_states_cleaned',
      jsonb_build_object(
        'table', 'site_settings',
        'group', 'meta_integration',
        'key_prefix', 'meta_oauth_state_meta_%',
        'deleted_count', v_deleted_count,
        'oldest_updated_at', v_oldest,
        'newest_updated_at', v_newest
      )
    );
  END IF;
END $$;

COMMIT;

-- ============================================================================
-- VERIFICATION QUERY (Run after COMMIT — single JSON object for SQL Editor)
-- ============================================================================
-- SELECT jsonb_build_object(
--   'unvalidated_check_constraints', (
--     SELECT COUNT(*)
--     FROM pg_constraint c
--     JOIN pg_namespace n ON n.oid = c.connamespace
--     WHERE n.nspname = 'public'
--       AND c.contype = 'c'
--       AND NOT c.convalidated
--   ),
--   'validated_target_checks', (
--     SELECT jsonb_agg(
--       jsonb_build_object(
--         'table', conrelid::regclass::text,
--         'constraint', conname,
--         'validated', convalidated
--       )
--       ORDER BY conrelid::regclass::text, conname
--     )
--     FROM pg_constraint
--     WHERE conname IN (
--       'products_price_non_negative_chk',
--       'products_stock_non_negative_chk',
--       'products_discount_price_valid_chk',
--       'product_option_values_stock_non_negative_chk',
--       'order_items_quantity_positive_chk',
--       'order_items_price_non_negative_chk',
--       'orders_amounts_non_negative_chk',
--       'product_reviews_rating_range_chk'
--     )
--   ),
--   'invoices_order_id_indexes', (
--     SELECT jsonb_agg(indexname ORDER BY indexname)
--     FROM pg_indexes
--     WHERE schemaname = 'public'
--       AND tablename = 'invoices'
--       AND indexdef ILIKE '%(order_id)%'
--   ),
--   'remaining_expired_meta_states', (
--     SELECT COUNT(*)
--     FROM public.site_settings
--     WHERE "group" = 'meta_integration'
--       AND key LIKE 'meta_oauth_state_meta_%'
--   ),
--   'kept_meta_integration_keys', (
--     SELECT COALESCE(jsonb_agg(key ORDER BY key), '[]'::jsonb)
--     FROM public.site_settings
--     WHERE "group" = 'meta_integration'
--   )
-- ) AS batch_cd_verification;

-- ============================================================================
-- ROLLBACK SCRIPT
-- ============================================================================
-- BEGIN;
-- ALTER TABLE public.products DROP CONSTRAINT IF EXISTS products_discount_price_valid_chk;
-- -- Note: The 7 pre-existing CHECK constraints were already enforcing rules on new
-- --       writes (added in update 001) and are now validated on historical rows too.
-- -- Recreate redundant indexes only if explicitly required by legacy tooling:
-- -- CREATE UNIQUE INDEX IF NOT EXISTS invoices_order_id_uidx ON public.invoices (order_id);
-- -- CREATE INDEX IF NOT EXISTS invoices_order_id_idx ON public.invoices (order_id);
-- -- Note: Deleted `meta_oauth_state_meta_*` entries were expired single-use OAuth
-- --       nonces from Oct 2026 and are intentionally non-restorable for security.
-- COMMIT;
