-- ============================================================================
-- Migration: 007_phase2_b3_stock_trigger_and_atomic_loyalty.sql
-- Version:   v1.7.0 (Phase 2 — Batch 3: M7, M8)
-- Purpose:
--   [M7] Automatic stock restoration & re-deduction trigger on `public.orders`:
--        - Mirrors the exact deduction logic verified in `public.place_order_tx`
--          (always adjusts `products.stock` AND adjusts `product_option_values.stock`
--           when `option_value_id IS NOT NULL`).
--        - Fires ONLY on `AFTER UPDATE OF status` when transitioning between
--          active status and cancelled/returned status (zero double-restock).
--        - Uses deterministic ordering + row locks to avoid deadlocks and
--          enforces `stock >= quantity` on reactivation (raises `OUT_OF_STOCK:...`).
--   [M8] Atomic loyalty point settlement RPCs:
--        - `public.confirm_order_points(_order_id uuid) RETURNS integer`
--        - `public.cancel_order_points(_order_id uuid) RETURNS integer`
--        - Locks target `loyalty_accounts` & `loyalty_transactions` rows with
--          `FOR UPDATE`, processes each pending order at most once, and updates
--          balances + transaction statuses atomically in one DB transaction.
--        - Restricted strictly to `service_role` (called by admin server fn).
--
-- Governance:
--   - Kept under docs/database/updates/ (does NOT touch supabase/migrations/ or drizzle/).
--   - Atomic (`BEGIN; ... COMMIT;`), idempotent, and fully reversible.
-- ============================================================================

BEGIN;

-- ============================================================================
-- [M7] Stock Sync Trigger on `public.orders` Status Transitions
-- ============================================================================
CREATE OR REPLACE FUNCTION public.sync_order_stock_on_status_change()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_was_cancelled boolean;
  v_is_cancelled boolean;
  v_item record;
  v_updated integer;
BEGIN
  IF OLD.status IS NOT DISTINCT FROM NEW.status THEN
    RETURN NEW;
  END IF;

  v_was_cancelled := OLD.status IN ('cancelled'::public.order_status, 'returned'::public.order_status);
  v_is_cancelled  := NEW.status IN ('cancelled'::public.order_status, 'returned'::public.order_status);

  -- No stock movement for active -> active or cancelled <-> returned transitions
  IF v_was_cancelled = v_is_cancelled THEN
    RETURN NEW;
  END IF;

  -- Active -> Cancelled / Returned: restore stock to option values and products
  IF NOT v_was_cancelled AND v_is_cancelled THEN
    FOR v_item IN
      SELECT oi.product_id, oi.option_value_id, oi.quantity, oi.product_name
      FROM public.order_items oi
      WHERE oi.order_id = NEW.id
      ORDER BY oi.product_id NULLS LAST, oi.option_value_id NULLS LAST
    LOOP
      IF v_item.option_value_id IS NOT NULL THEN
        UPDATE public.product_option_values
        SET stock = stock + v_item.quantity,
            updated_at = now()
        WHERE id = v_item.option_value_id;
      END IF;

      IF v_item.product_id IS NOT NULL THEN
        UPDATE public.products
        SET stock = stock + v_item.quantity,
            updated_at = now()
        WHERE id = v_item.product_id;
      END IF;
    END LOOP;

    RETURN NEW;
  END IF;

  -- Cancelled / Returned -> Active: re-deduct stock with non-negative guard
  IF v_was_cancelled AND NOT v_is_cancelled THEN
    FOR v_item IN
      SELECT oi.product_id, oi.option_value_id, oi.quantity, oi.product_name
      FROM public.order_items oi
      WHERE oi.order_id = NEW.id
      ORDER BY oi.product_id NULLS LAST, oi.option_value_id NULLS LAST
    LOOP
      IF v_item.option_value_id IS NOT NULL THEN
        UPDATE public.product_option_values
        SET stock = stock - v_item.quantity,
            updated_at = now()
        WHERE id = v_item.option_value_id
          AND stock >= v_item.quantity;
        GET DIAGNOSTICS v_updated = ROW_COUNT;
        IF v_updated = 0 AND EXISTS (
          SELECT 1 FROM public.product_option_values WHERE id = v_item.option_value_id
        ) THEN
          RAISE EXCEPTION 'OUT_OF_STOCK:%', v_item.product_name;
        END IF;
      END IF;

      IF v_item.product_id IS NOT NULL THEN
        UPDATE public.products
        SET stock = stock - v_item.quantity,
            updated_at = now()
        WHERE id = v_item.product_id
          AND stock >= v_item.quantity;
        GET DIAGNOSTICS v_updated = ROW_COUNT;
        IF v_updated = 0 AND EXISTS (
          SELECT 1 FROM public.products WHERE id = v_item.product_id
        ) THEN
          RAISE EXCEPTION 'OUT_OF_STOCK:%', v_item.product_name;
        END IF;
      END IF;
    END LOOP;
  END IF;

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.sync_order_stock_on_status_change() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_orders_stock_sync ON public.orders;
CREATE TRIGGER trg_orders_stock_sync
  AFTER UPDATE OF status ON public.orders
  FOR EACH ROW
  WHEN (OLD.status IS DISTINCT FROM NEW.status)
  EXECUTE FUNCTION public.sync_order_stock_on_status_change();

-- ============================================================================
-- [M8] Atomic Loyalty Order Point Confirmation & Cancellation RPCs
-- ============================================================================
CREATE OR REPLACE FUNCTION public.confirm_order_points(_order_id uuid)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_order_number integer;
  v_total_confirmed integer := 0;
BEGIN
  SELECT o.order_number
  INTO v_order_number
  FROM public.orders o
  WHERE o.id = _order_id;

  IF NOT FOUND THEN
    RETURN 0;
  END IF;

  -- Lock involved loyalty_accounts rows first in deterministic order
  PERFORM 1
  FROM public.loyalty_accounts a
  WHERE a.id IN (
    SELECT DISTINCT lt.account_id
    FROM public.loyalty_transactions lt
    WHERE lt.order_id = _order_id
      AND lt.type = 'pending'
  )
  ORDER BY a.id
  FOR UPDATE;

  -- Atomically flip pending transactions -> earn and update balances once
  WITH locked_tx AS (
    SELECT lt.id, lt.account_id, lt.points
    FROM public.loyalty_transactions lt
    WHERE lt.order_id = _order_id
      AND lt.type = 'pending'
    ORDER BY lt.id
    FOR UPDATE
  ),
  confirmed AS (
    UPDATE public.loyalty_transactions t
    SET type = 'earn',
        description = format('نقاط مؤكدة للطلب #%s', v_order_number)
    FROM locked_tx l
    WHERE t.id = l.id
    RETURNING l.account_id, l.points AS pts
  ),
  agg AS (
    SELECT account_id, SUM(pts)::integer AS pts
    FROM confirmed
    GROUP BY account_id
  ),
  upd AS (
    UPDATE public.loyalty_accounts a
    SET points = a.points + agg.pts,
        pending_points = GREATEST(0, a.pending_points - agg.pts),
        updated_at = now()
    FROM agg
    WHERE a.id = agg.account_id
    RETURNING agg.pts
  )
  SELECT COALESCE(SUM(pts), 0)::integer
  INTO v_total_confirmed
  FROM upd;

  RETURN COALESCE(v_total_confirmed, 0);
END;
$$;

REVOKE ALL ON FUNCTION public.confirm_order_points(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.confirm_order_points(uuid) TO service_role;

CREATE OR REPLACE FUNCTION public.cancel_order_points(_order_id uuid)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_order_number integer;
  v_total_cancelled integer := 0;
BEGIN
  SELECT o.order_number
  INTO v_order_number
  FROM public.orders o
  WHERE o.id = _order_id;

  IF NOT FOUND THEN
    RETURN 0;
  END IF;

  -- Lock involved loyalty_accounts rows first in deterministic order
  PERFORM 1
  FROM public.loyalty_accounts a
  WHERE a.id IN (
    SELECT DISTINCT lt.account_id
    FROM public.loyalty_transactions lt
    WHERE lt.order_id = _order_id
      AND lt.type = 'pending'
  )
  ORDER BY a.id
  FOR UPDATE;

  -- Atomically capture pre-zeroing points, mark cancelled, and decrement pending_points
  WITH locked_tx AS (
    SELECT lt.id, lt.account_id, lt.points
    FROM public.loyalty_transactions lt
    WHERE lt.order_id = _order_id
      AND lt.type = 'pending'
    ORDER BY lt.id
    FOR UPDATE
  ),
  cancelled AS (
    UPDATE public.loyalty_transactions t
    SET type = 'cancelled',
        points = 0,
        description = format('أُلغيت نقاط الطلب #%s', v_order_number)
    FROM locked_tx l
    WHERE t.id = l.id
    RETURNING l.account_id, l.points AS pts
  ),
  agg AS (
    SELECT account_id, SUM(pts)::integer AS pts
    FROM cancelled
    GROUP BY account_id
  ),
  upd AS (
    UPDATE public.loyalty_accounts a
    SET pending_points = GREATEST(0, a.pending_points - agg.pts),
        updated_at = now()
    FROM agg
    WHERE a.id = agg.account_id
    RETURNING agg.pts
  )
  SELECT COALESCE(SUM(pts), 0)::integer
  INTO v_total_cancelled
  FROM upd;

  RETURN COALESCE(v_total_cancelled, 0);
END;
$$;

REVOKE ALL ON FUNCTION public.cancel_order_points(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.cancel_order_points(uuid) TO service_role;

COMMIT;

-- ============================================================================
-- ROLLBACK SCRIPT (007)
-- ============================================================================
-- BEGIN;
-- DROP TRIGGER IF EXISTS trg_orders_stock_sync ON public.orders;
-- DROP FUNCTION IF EXISTS public.sync_order_stock_on_status_change();
-- DROP FUNCTION IF EXISTS public.confirm_order_points(uuid);
-- DROP FUNCTION IF EXISTS public.cancel_order_points(uuid);
-- COMMIT;
