-- ============================================================================
-- Migration: 005_phase2_b1_indexes_fks_triggers.sql
-- Version:   v1.5.0 (Phase 2 — Batch 1: M1, M2, M3)
-- Purpose:
--   [M1] Add 10 missing performance & lookup indexes (CREATE INDEX IF NOT EXISTS):
--        - orders(status)
--        - products(created_at DESC), products(status)
--        - product_reviews(user_id), abandoned_carts(user_id)
--        - loyalty_transactions(account_id, created_at DESC)
--        - admin_audit_log(created_at DESC), whatsapp_messages(created_at DESC)
--        - coupon_redemptions(created_at DESC), affiliate_earnings(created_at DESC)
--   [M2] Add 3 missing Foreign Keys referencing auth.users(id) ON DELETE SET NULL:
--        - product_reviews.user_id   (validated)
--        - abandoned_carts.user_id   (validated)
--        - influencers.user_id       (NOT VALID to preserve existing orphan influencer)
--   [M3] Add 3 missing Triggers:
--        - on_auth_user_created on auth.users -> public.handle_new_user()
--        - trg_app_settings_updated_at on public.app_settings
--        - trg_drive_media_operations_updated_at on public.drive_media_operations
--
-- Governance:
--   - Zero data deletion or mutation (100% non-destructive).
--   - Kept under docs/database/updates/ (does NOT touch supabase/migrations/ or drizzle/).
--   - Atomic (`BEGIN; ... COMMIT;`), idempotent, and fully reversible.
-- ============================================================================

BEGIN;

-- ============================================================================
-- [M1] Missing Indexes (Non-destructive, idempotent)
-- ============================================================================
CREATE INDEX IF NOT EXISTS orders_status_idx
  ON public.orders (status);

CREATE INDEX IF NOT EXISTS products_created_at_idx
  ON public.products (created_at DESC);

CREATE INDEX IF NOT EXISTS products_status_idx
  ON public.products (status);

CREATE INDEX IF NOT EXISTS product_reviews_user_id_idx
  ON public.product_reviews (user_id);

CREATE INDEX IF NOT EXISTS abandoned_carts_user_id_idx
  ON public.abandoned_carts (user_id);

CREATE INDEX IF NOT EXISTS loyalty_transactions_account_created_at_idx
  ON public.loyalty_transactions (account_id, created_at DESC);

CREATE INDEX IF NOT EXISTS admin_audit_log_created_at_idx
  ON public.admin_audit_log (created_at DESC);

CREATE INDEX IF NOT EXISTS whatsapp_messages_created_at_idx
  ON public.whatsapp_messages (created_at DESC);

CREATE INDEX IF NOT EXISTS coupon_redemptions_created_at_idx
  ON public.coupon_redemptions (created_at DESC);

CREATE INDEX IF NOT EXISTS affiliate_earnings_created_at_idx
  ON public.affiliate_earnings (created_at DESC);

-- ============================================================================
-- [M2] Missing Foreign Keys -> auth.users(id) ON DELETE SET NULL
--      Checks for any existing FK on the column before adding to avoid duplicates.
-- ============================================================================
DO $$
BEGIN
  -- 2a) product_reviews.user_id -> auth.users(id) ON DELETE SET NULL
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint con
    JOIN pg_attribute att
      ON att.attrelid = con.conrelid AND att.attnum = ANY(con.conkey)
    WHERE con.conrelid = 'public.product_reviews'::regclass
      AND con.contype = 'f'
      AND att.attname = 'user_id'
  ) THEN
    ALTER TABLE public.product_reviews
      ADD CONSTRAINT product_reviews_user_id_fkey
      FOREIGN KEY (user_id)
      REFERENCES auth.users(id)
      ON DELETE SET NULL;
  END IF;

  -- 2b) abandoned_carts.user_id -> auth.users(id) ON DELETE SET NULL
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint con
    JOIN pg_attribute att
      ON att.attrelid = con.conrelid AND att.attnum = ANY(con.conkey)
    WHERE con.conrelid = 'public.abandoned_carts'::regclass
      AND con.contype = 'f'
      AND att.attname = 'user_id'
  ) THEN
    ALTER TABLE public.abandoned_carts
      ADD CONSTRAINT abandoned_carts_user_id_fkey
      FOREIGN KEY (user_id)
      REFERENCES auth.users(id)
      ON DELETE SET NULL;
  END IF;

  -- 2c) influencers.user_id -> auth.users(id) ON DELETE SET NULL NOT VALID
  --     (NOT VALID preserves the existing influencer row until/unless its auth user is restored)
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint con
    JOIN pg_attribute att
      ON att.attrelid = con.conrelid AND att.attnum = ANY(con.conkey)
    WHERE con.conrelid = 'public.influencers'::regclass
      AND con.contype = 'f'
      AND att.attname = 'user_id'
  ) THEN
    ALTER TABLE public.influencers
      ADD CONSTRAINT influencers_user_id_fkey
      FOREIGN KEY (user_id)
      REFERENCES auth.users(id)
      ON DELETE SET NULL
      NOT VALID;
  END IF;
END $$;

-- ============================================================================
-- [M3] Missing Triggers:
--      1) on_auth_user_created on auth.users -> public.handle_new_user()
--      2) updated_at triggers on public.app_settings & public.drive_media_operations
-- ============================================================================
DO $$
BEGIN
  -- 3a) Auto-create profile when a new auth user signs up
  IF EXISTS (
    SELECT 1
    FROM pg_proc p
    JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public'
      AND p.proname = 'handle_new_user'
      AND p.pronargs = 0
  ) THEN
    IF NOT EXISTS (
      SELECT 1
      FROM pg_trigger t
      WHERE t.tgrelid = 'auth.users'::regclass
        AND NOT t.tgisinternal
        AND t.tgname = 'on_auth_user_created'
    ) THEN
      CREATE TRIGGER on_auth_user_created
        AFTER INSERT ON auth.users
        FOR EACH ROW
        EXECUTE FUNCTION public.handle_new_user();
    END IF;
  ELSE
    RAISE EXCEPTION 'Expected trigger function public.handle_new_user() was not found.';
  END IF;
END $$;

-- Ensure public.set_updated_at() exists without overwriting an existing custom definition
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_proc p
    JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public'
      AND p.proname = 'set_updated_at'
      AND p.pronargs = 0
  ) THEN
    CREATE FUNCTION public.set_updated_at()
    RETURNS trigger
    LANGUAGE plpgsql
    SET search_path = public
    AS $fn$
    BEGIN
      NEW.updated_at = now();
      RETURN NEW;
    END;
    $fn$;
  END IF;
END $$;

-- Attach BEFORE UPDATE updated_at trigger on public.app_settings
DROP TRIGGER IF EXISTS trg_app_settings_updated_at ON public.app_settings;
CREATE TRIGGER trg_app_settings_updated_at
  BEFORE UPDATE ON public.app_settings
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

-- Attach BEFORE UPDATE updated_at trigger on public.drive_media_operations
DROP TRIGGER IF EXISTS trg_drive_media_operations_updated_at ON public.drive_media_operations;
CREATE TRIGGER trg_drive_media_operations_updated_at
  BEFORE UPDATE ON public.drive_media_operations
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

COMMIT;

-- ============================================================================
-- VERIFICATION + PHASE 2 PRE-CHECK QUERY (Run after COMMIT in one SQL tab)
-- Returns both 005 verification AND exact live DB facts needed for 006/007/008
-- ============================================================================
-- SELECT jsonb_build_object(
--   'm1_indexes_present', (
--     SELECT jsonb_agg(indexname ORDER BY indexname)
--     FROM pg_indexes
--     WHERE schemaname = 'public'
--       AND indexname IN (
--         'orders_status_idx',
--         'products_created_at_idx',
--         'products_status_idx',
--         'product_reviews_user_id_idx',
--         'abandoned_carts_user_id_idx',
--         'loyalty_transactions_account_created_at_idx',
--         'admin_audit_log_created_at_idx',
--         'whatsapp_messages_created_at_idx',
--         'coupon_redemptions_created_at_idx',
--         'affiliate_earnings_created_at_idx'
--       )
--   ),
--   'm2_fks_present', (
--     SELECT jsonb_agg(
--       jsonb_build_object(
--         'table', conrelid::regclass::text,
--         'constraint', conname,
--         'validated', convalidated,
--         'def', pg_get_constraintdef(oid)
--       )
--       ORDER BY conname
--     )
--     FROM pg_constraint
--     WHERE conname IN (
--       'product_reviews_user_id_fkey',
--       'abandoned_carts_user_id_fkey',
--       'influencers_user_id_fkey'
--     )
--   ),
--   'm3_triggers_present', (
--     SELECT jsonb_agg(
--       jsonb_build_object(
--         'table', tgrelid::regclass::text,
--         'trigger', tgname
--       )
--       ORDER BY tgname
--     )
--     FROM pg_trigger
--     WHERE NOT tgisinternal
--       AND tgname IN (
--         'on_auth_user_created',
--         'trg_app_settings_updated_at',
--         'trg_drive_media_operations_updated_at'
--       )
--   ),
--   'p1_place_order_tx_def', (
--     SELECT pg_get_functiondef(p.oid)
--     FROM pg_proc p
--     JOIN pg_namespace n ON n.oid = p.pronamespace
--     WHERE n.nspname = 'public' AND p.proname = 'place_order_tx'
--     LIMIT 1
--   ),
--   'p1_can_edit_def', (
--     SELECT pg_get_functiondef(p.oid)
--     FROM pg_proc p
--     JOIN pg_namespace n ON n.oid = p.pronamespace
--     WHERE n.nspname = 'public' AND p.proname = 'can_edit'
--     LIMIT 1
--   ),
--   'p1_policies_using_can_edit_or_audit', (
--     SELECT jsonb_agg(
--       jsonb_build_object(
--         'schema', schemaname,
--         'table', tablename,
--         'policy', policyname,
--         'cmd', cmd,
--         'roles', roles,
--         'qual', qual,
--         'with_check', with_check
--       )
--       ORDER BY schemaname, tablename, cmd, policyname
--     )
--     FROM pg_policies
--     WHERE (
--       schemaname IN ('public', 'storage')
--       AND (
--         COALESCE(qual, '') ILIKE '%can_edit%'
--         OR COALESCE(with_check, '') ILIKE '%can_edit%'
--         OR COALESCE(qual, '') ILIKE '%editor_add_only%'
--         OR COALESCE(with_check, '') ILIKE '%editor_add_only%'
--       )
--     ) OR (
--       schemaname = 'public' AND tablename = 'admin_audit_log'
--     )
--   ),
--   'p1_loyalty_mismatched_accounts', (
--     SELECT jsonb_agg(
--       jsonb_build_object(
--         'account_id', a.id,
--         'phone', a.phone,
--         'stored_points', a.points,
--         'stored_pending', a.pending_points,
--         'tx_summary', (
--           SELECT jsonb_agg(
--             jsonb_build_object('type', t.type, 'count', t.cnt, 'sum_points', t.total_pts)
--             ORDER BY t.type
--           )
--           FROM (
--             SELECT type, COUNT(*) AS cnt, SUM(points) AS total_pts
--             FROM public.loyalty_transactions
--             WHERE account_id = a.id
--             GROUP BY type
--           ) t
--         )
--       )
--       ORDER BY a.phone
--     )
--     FROM public.loyalty_accounts a
--     WHERE a.phone IN ('967772270097', '967779771624', '772270097', '779771624')
--   ),
--   'p1_legacy_receipt_refs_in_orders', (
--     SELECT COUNT(*)
--     FROM public.orders
--     WHERE receipt_url ILIKE '%1790644589448-39pzyn.webp%'
--        OR receipt_url ILIKE '%1787184653977-m55qjk.jpeg%'
--        OR receipt_url ILIKE '%1788314860615-u9hoh7.webp%'
--        OR receipt_url ILIKE '%1787184908272-fcv0bb.jpeg%'
--   ),
--   'p1_orphan_counts', jsonb_build_object(
--     'orders_orphan_users', (
--       SELECT COUNT(*) FROM public.orders o
--       WHERE o.user_id IS NOT NULL
--         AND NOT EXISTS (SELECT 1 FROM auth.users u WHERE u.id = o.user_id)
--     ),
--     'influencers_orphan_users', (
--       SELECT COUNT(*) FROM public.influencers i
--       WHERE i.user_id IS NOT NULL
--         AND NOT EXISTS (SELECT 1 FROM auth.users u WHERE u.id = i.user_id)
--     ),
--     'orders_user_id_fkey_validated', (
--       SELECT convalidated FROM pg_constraint
--       WHERE conrelid = 'public.orders'::regclass AND conname = 'orders_user_id_fkey'
--       LIMIT 1
--     )
--   )
-- ) AS batch1_and_precheck;

-- ============================================================================
-- ROLLBACK SCRIPT (005)
-- ============================================================================
-- BEGIN;
-- DROP TRIGGER IF EXISTS trg_drive_media_operations_updated_at ON public.drive_media_operations;
-- DROP TRIGGER IF EXISTS trg_app_settings_updated_at ON public.app_settings;
-- DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
-- ALTER TABLE public.influencers DROP CONSTRAINT IF EXISTS influencers_user_id_fkey;
-- ALTER TABLE public.abandoned_carts DROP CONSTRAINT IF EXISTS abandoned_carts_user_id_fkey;
-- ALTER TABLE public.product_reviews DROP CONSTRAINT IF EXISTS product_reviews_user_id_fkey;
-- DROP INDEX IF EXISTS public.affiliate_earnings_created_at_idx;
-- DROP INDEX IF EXISTS public.coupon_redemptions_created_at_idx;
-- DROP INDEX IF EXISTS public.whatsapp_messages_created_at_idx;
-- DROP INDEX IF EXISTS public.admin_audit_log_created_at_idx;
-- DROP INDEX IF EXISTS public.loyalty_transactions_account_created_at_idx;
-- DROP INDEX IF EXISTS public.abandoned_carts_user_id_idx;
-- DROP INDEX IF EXISTS public.product_reviews_user_id_idx;
-- DROP INDEX IF EXISTS public.products_status_idx;
-- DROP INDEX IF EXISTS public.products_created_at_idx;
-- DROP INDEX IF EXISTS public.orders_status_idx;
-- COMMIT;
