-- ============================================================================
-- Migration: 008_phase2_b4_loyalty_reconcile_and_orphans.sql
-- Version:   v1.8.0 (Phase 2 — Batch 4: D1, D2)
-- Purpose:
--   [D1] Reconcile mismatched loyalty account balances from verified net
--        `loyalty_transactions` sums after snapshotting original values into
--        `public.loyalty_balance_fixes` (with RLS enabled, admin-only read):
--          - 967772270097: points 276 -> 303, pending_points 146 -> 161
--          - 967779771624: points 152 -> 188, pending_points 180 -> 180
--        (Live pre-check on 2026-12-11 verified 0 redeem/adjust rows on both accounts.)
--   [D2] Preserve orphan `orders.user_id` values in `orders.legacy_user_id`,
--        clear the 12 orphan `user_id` references, and `VALIDATE CONSTRAINT`
--        on `orders_user_id_fkey` so all future and existing rows are validated.
--        (If missing `auth.users` rows are later restored from full backup,
--         `legacy_user_id` allows instant 1-query re-linking.)
--
-- Governance:
--   - Kept under docs/database/updates/ (does NOT touch supabase/migrations/ or drizzle/).
--   - Atomic (`BEGIN; ... COMMIT;`), idempotent, audited, and 100% reversible.
-- ============================================================================

BEGIN;

-- ============================================================================
-- [D1] Snapshot & Reconcile Loyalty Balances from `public.loyalty_transactions`
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.loyalty_balance_fixes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id uuid NOT NULL REFERENCES public.loyalty_accounts(id) ON DELETE CASCADE,
  phone text NOT NULL,
  old_points integer NOT NULL,
  old_pending_points integer NOT NULL,
  new_points integer NOT NULL,
  new_pending_points integer NOT NULL,
  reason text NOT NULL DEFAULT 'phase2_d1_tx_reconcile',
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.loyalty_balance_fixes ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Admins read loyalty_balance_fixes" ON public.loyalty_balance_fixes;
CREATE POLICY "Admins read loyalty_balance_fixes"
  ON public.loyalty_balance_fixes FOR SELECT TO authenticated
  USING ((SELECT public.is_admin((SELECT auth.uid()))));

REVOKE INSERT, UPDATE, DELETE ON public.loyalty_balance_fixes FROM authenticated, anon;

DO $$
DECLARE
  v_rec record;
  v_fixed_count integer := 0;
BEGIN
  FOR v_rec IN
    SELECT
      a.id AS account_id,
      a.phone,
      a.points AS old_points,
      a.pending_points AS old_pending,
      GREATEST(
        0,
        COALESCE(SUM(t.points) FILTER (WHERE t.type NOT IN ('pending', 'cancelled')), 0)
      )::integer AS expected_points,
      GREATEST(
        0,
        COALESCE(SUM(t.points) FILTER (WHERE t.type = 'pending'), 0)
      )::integer AS expected_pending
    FROM public.loyalty_accounts a
    LEFT JOIN public.loyalty_transactions t ON t.account_id = a.id
    GROUP BY a.id, a.phone, a.points, a.pending_points
    HAVING a.points <> GREATEST(
             0,
             COALESCE(SUM(t.points) FILTER (WHERE t.type NOT IN ('pending', 'cancelled')), 0)
           )::integer
        OR a.pending_points <> GREATEST(
             0,
             COALESCE(SUM(t.points) FILTER (WHERE t.type = 'pending'), 0)
           )::integer
  LOOP
    INSERT INTO public.loyalty_balance_fixes (
      account_id,
      phone,
      old_points,
      old_pending_points,
      new_points,
      new_pending_points,
      reason
    )
    VALUES (
      v_rec.account_id,
      v_rec.phone,
      v_rec.old_points,
      v_rec.old_pending,
      v_rec.expected_points,
      v_rec.expected_pending,
      'phase2_d1_tx_reconcile'
    );

    UPDATE public.loyalty_accounts
    SET points = v_rec.expected_points,
        pending_points = v_rec.expected_pending,
        updated_at = now()
    WHERE id = v_rec.account_id;

    v_fixed_count := v_fixed_count + 1;
  END LOOP;

  IF v_fixed_count > 0 THEN
    INSERT INTO public.admin_audit_log (action, details)
    VALUES (
      'loyalty_balances_reconciled',
      jsonb_build_object(
        'fixed_accounts_count', v_fixed_count,
        'snapshot_table', 'public.loyalty_balance_fixes'
      )
    );
  END IF;
END $$;

-- ============================================================================
-- [D2] Preserve 12 Orphan `orders.user_id` -> `orders.legacy_user_id` & Validate FK
-- ============================================================================
ALTER TABLE public.orders
  ADD COLUMN IF NOT EXISTS legacy_user_id uuid NULL;

CREATE INDEX IF NOT EXISTS orders_legacy_user_id_idx
  ON public.orders (legacy_user_id)
  WHERE legacy_user_id IS NOT NULL;

DO $$
DECLARE
  v_orphans integer := 0;
BEGIN
  UPDATE public.orders o
  SET legacy_user_id = COALESCE(o.legacy_user_id, o.user_id),
      user_id = NULL
  WHERE o.user_id IS NOT NULL
    AND NOT EXISTS (SELECT 1 FROM auth.users u WHERE u.id = o.user_id);

  GET DIAGNOSTICS v_orphans = ROW_COUNT;

  IF v_orphans > 0 THEN
    INSERT INTO public.admin_audit_log (action, details)
    VALUES (
      'orders_orphan_users_archived_to_legacy',
      jsonb_build_object(
        'orders_updated', v_orphans,
        'preserved_in_column', 'orders.legacy_user_id'
      )
    );
  END IF;
END $$;

-- Validate `orders_user_id_fkey` now that 0 orphan user_ids remain
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.orders'::regclass
      AND conname = 'orders_user_id_fkey'
  ) THEN
    ALTER TABLE public.orders VALIDATE CONSTRAINT orders_user_id_fkey;
  ELSE
    ALTER TABLE public.orders
      ADD CONSTRAINT orders_user_id_fkey
      FOREIGN KEY (user_id)
      REFERENCES auth.users(id)
      ON DELETE SET NULL;
  END IF;
END $$;

COMMIT;

-- ============================================================================
-- OPTIONAL HELPER: Run ONLY AFTER restoring missing `auth.users` from backup
-- ============================================================================
-- UPDATE public.orders o
-- SET user_id = o.legacy_user_id
-- FROM auth.users u
-- WHERE o.user_id IS NULL
--   AND o.legacy_user_id IS NOT NULL
--   AND u.id = o.legacy_user_id;

-- ============================================================================
-- FINAL PHASE 2 VERIFICATION QUERY (Covers 005 + 006 + 007 + 008 in one JSON)
-- ============================================================================
-- SELECT jsonb_build_object(
--   'm1_indexes_count', (
--     SELECT COUNT(*) FROM pg_indexes
--     WHERE schemaname = 'public'
--       AND indexname IN (
--         'orders_status_idx', 'products_created_at_idx', 'products_status_idx',
--         'product_reviews_user_id_idx', 'abandoned_carts_user_id_idx',
--         'loyalty_transactions_account_created_at_idx', 'admin_audit_log_created_at_idx',
--         'whatsapp_messages_created_at_idx', 'coupon_redemptions_created_at_idx',
--         'affiliate_earnings_created_at_idx'
--       )
--   ),
--   'm2_d2_fks', (
--     SELECT jsonb_agg(
--       jsonb_build_object('table', conrelid::regclass::text, 'constraint', conname, 'validated', convalidated, 'def', pg_get_constraintdef(oid))
--       ORDER BY conname
--     )
--     FROM pg_constraint
--     WHERE conname IN (
--       'orders_user_id_fkey', 'product_reviews_user_id_fkey',
--       'abandoned_carts_user_id_fkey', 'influencers_user_id_fkey',
--       'invoices_order_id_fkey'
--     )
--   ),
--   'm3_m7_triggers', (
--     SELECT jsonb_agg(jsonb_build_object('table', tgrelid::regclass::text, 'trigger', tgname) ORDER BY tgname)
--     FROM pg_trigger
--     WHERE NOT tgisinternal
--       AND tgname IN (
--         'on_auth_user_created', 'trg_app_settings_updated_at',
--         'trg_drive_media_operations_updated_at', 'trg_orders_stock_sync'
--       )
--   ),
--   'm5_can_edit_excludes_add_only', (
--     SELECT pg_get_functiondef(p.oid) NOT ILIKE '%editor_add_only%'
--     FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
--     WHERE n.nspname = 'public' AND p.proname = 'can_edit' LIMIT 1
--   ),
--   'm5_can_insert_exists', EXISTS (
--     SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
--     WHERE n.nspname = 'public' AND p.proname = 'can_insert'
--   ),
--   'm6_audit_log_mutating_policies', (
--     SELECT COUNT(*) FROM pg_policies
--     WHERE schemaname = 'public' AND tablename = 'admin_audit_log' AND cmd IN ('UPDATE', 'DELETE')
--   ),
--   'm8_loyalty_rpcs', (
--     SELECT jsonb_agg(p.proname ORDER BY p.proname)
--     FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
--     WHERE n.nspname = 'public' AND p.proname IN ('confirm_order_points', 'cancel_order_points')
--   ),
--   'd1_mismatched_loyalty_accounts_remaining', (
--     SELECT COUNT(*) FROM (
--       SELECT a.id
--       FROM public.loyalty_accounts a
--       LEFT JOIN public.loyalty_transactions t ON t.account_id = a.id
--       GROUP BY a.id, a.points, a.pending_points
--       HAVING a.points <> GREATEST(0, COALESCE(SUM(t.points) FILTER (WHERE t.type NOT IN ('pending', 'cancelled')), 0))::integer
--           OR a.pending_points <> GREATEST(0, COALESCE(SUM(t.points) FILTER (WHERE t.type = 'pending'), 0))::integer
--     ) x
--   ),
--   'd2_orders_orphan_users_remaining', (
--     SELECT COUNT(*) FROM public.orders o
--     WHERE o.user_id IS NOT NULL
--       AND NOT EXISTS (SELECT 1 FROM auth.users u WHERE u.id = o.user_id)
--   ),
--   'd2_orders_with_legacy_user_id', (
--     SELECT COUNT(*) FROM public.orders WHERE legacy_user_id IS NOT NULL
--   )
-- ) AS phase2_full_verification;

-- ============================================================================
-- ROLLBACK SCRIPT (008)
-- ============================================================================
-- BEGIN;
-- -- Restore D1 original loyalty balances from latest snapshot
-- UPDATE public.loyalty_accounts a
-- SET points = f.old_points,
--     pending_points = f.old_pending_points,
--     updated_at = now()
-- FROM (
--   SELECT DISTINCT ON (account_id) account_id, old_points, old_pending_points
--   FROM public.loyalty_balance_fixes
--   WHERE reason = 'phase2_d1_tx_reconcile'
--   ORDER BY account_id, created_at DESC
-- ) f
-- WHERE a.id = f.account_id;
--
-- -- Restore D2 original orphan user_ids (requires dropping validated FK first)
-- ALTER TABLE public.orders DROP CONSTRAINT IF EXISTS orders_user_id_fkey;
-- UPDATE public.orders
-- SET user_id = legacy_user_id
-- WHERE user_id IS NULL AND legacy_user_id IS NOT NULL;
-- ALTER TABLE public.orders
--   ADD CONSTRAINT orders_user_id_fkey
--   FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE SET NULL NOT VALID;
-- COMMIT;
