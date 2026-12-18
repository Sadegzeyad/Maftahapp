-- ============================================================================
-- Migration: 002_batch_a_receipts_and_unique_numbers.sql
-- Version:   v1.2.0 (Batch A — Items [1] & [2])
-- Purpose:
--   [1] Block public (anon/non-admin) reads of `store-images/receipts/%`
--       immediately while preserving public catalog image reads.
--   [2] Add `legacy_order_number` / `legacy_invoice_number`, safely renumber
--       the 10 newer duplicate orders and 10 newer duplicate invoices using
--       their independent sequences, sync `order_number` in child tables
--       (`affiliate_earnings`, `coupon_redemptions`, `loyalty_transactions`),
--       and enforce UNIQUE constraints on `orders(order_number)` and
--       `invoices(invoice_number)`.
--
-- Governance:
--   - Kept under docs/database/updates/ (does NOT touch supabase/migrations/ or drizzle/).
--   - Idempotent & safe to re-run.
--   - Zero DROP/TRUNCATE/DELETE of business data.
--   - Execute Section A inside a transaction, then Section B (UNIQUE indexes).
-- ============================================================================

-- ============================================================================
-- SECTION A: Transactional Schema, RLS, and Deduplication (Run First)
-- ============================================================================
BEGIN;

-- ----------------------------------------------------------------------------
-- [1] Tighten public read policy on storage.objects so `store-images/receipts/%`
--     is no longer publicly readable by anon or non-admin users.
--     (PostgreSQL ORs PERMISSIVE policies, so we replace the existing policy
--     atomically inside the same transaction.)
-- ----------------------------------------------------------------------------
DROP POLICY IF EXISTS "Public read store images" ON storage.objects;

CREATE POLICY "Public read store images"
  ON storage.objects
  FOR SELECT
  TO anon, authenticated
  USING (
    bucket_id = ANY (ARRAY['store-images'::text, 'store-media'::text, 'product-images'::text])
    AND NOT (
      bucket_id = 'store-images'::text
      AND name LIKE 'receipts/%'
      AND NOT COALESCE((SELECT public.is_admin((SELECT auth.uid()))), false)
    )
  );

-- ----------------------------------------------------------------------------
-- [2a] Add legacy number columns (nullable) for backward-compatible lookup
-- ----------------------------------------------------------------------------
ALTER TABLE public.orders
  ADD COLUMN IF NOT EXISTS legacy_order_number integer;

ALTER TABLE public.invoices
  ADD COLUMN IF NOT EXISTS legacy_invoice_number integer;

-- ----------------------------------------------------------------------------
-- [2b] Deduplicate public.orders(order_number):
--      - Keep the oldest row in each duplicate group untouched.
--      - Assign nextval('public.orders_order_number_seq') to newer duplicates.
--      - Save original order_number into legacy_order_number.
--      - Sync order_number in affiliate_earnings (TEXT), coupon_redemptions
--        (INTEGER), and loyalty_transactions (INTEGER).
-- ----------------------------------------------------------------------------
DO $$
DECLARE
  v_max_order_no integer;
  v_rec record;
  v_new_order_no integer;
BEGIN
  SELECT GREATEST(COALESCE(MAX(order_number), 1000), 1068)
  INTO v_max_order_no
  FROM public.orders;

  PERFORM setval('public.orders_order_number_seq', v_max_order_no, true);

  FOR v_rec IN
    WITH ranked AS (
      SELECT
        id,
        order_number,
        ROW_NUMBER() OVER (PARTITION BY order_number ORDER BY created_at ASC, id ASC) AS rn
      FROM public.orders
    )
    SELECT id, order_number
    FROM ranked
    WHERE rn > 1
    ORDER BY order_number ASC, id ASC
  LOOP
    v_new_order_no := nextval('public.orders_order_number_seq');

    UPDATE public.orders
    SET
      legacy_order_number = COALESCE(legacy_order_number, order_number),
      order_number = v_new_order_no
    WHERE id = v_rec.id;

    -- Sync dependent tables referencing this order_id
    UPDATE public.affiliate_earnings
    SET order_number = v_new_order_no::text
    WHERE order_id = v_rec.id;

    UPDATE public.coupon_redemptions
    SET order_number = v_new_order_no
    WHERE order_id = v_rec.id;

    UPDATE public.loyalty_transactions
    SET order_number = v_new_order_no
    WHERE order_id = v_rec.id;
  END LOOP;

  SELECT GREATEST(COALESCE(MAX(order_number), 1000), 1001)
  INTO v_max_order_no
  FROM public.orders;

  PERFORM setval('public.orders_order_number_seq', v_max_order_no, true);
END $$;

-- ----------------------------------------------------------------------------
-- [2c] Deduplicate public.invoices(invoice_number) independently:
--      (Live DB confirmed duplicate invoice numbers are distinct from duplicate
--      order numbers and use their own sequence starting past 1084.)
-- ----------------------------------------------------------------------------
DO $$
DECLARE
  v_max_inv_no integer;
  v_rec record;
  v_new_inv_no integer;
BEGIN
  SELECT GREATEST(COALESCE(MAX(invoice_number), 1000), 1084)
  INTO v_max_inv_no
  FROM public.invoices;

  PERFORM setval('public.invoices_invoice_number_seq', v_max_inv_no, true);

  FOR v_rec IN
    WITH ranked AS (
      SELECT
        id,
        invoice_number,
        ROW_NUMBER() OVER (PARTITION BY invoice_number ORDER BY created_at ASC, id ASC) AS rn
      FROM public.invoices
    )
    SELECT id, invoice_number
    FROM ranked
    WHERE rn > 1
    ORDER BY invoice_number ASC, id ASC
  LOOP
    v_new_inv_no := nextval('public.invoices_invoice_number_seq');

    UPDATE public.invoices
    SET
      legacy_invoice_number = COALESCE(legacy_invoice_number, invoice_number),
      invoice_number = v_new_inv_no
    WHERE id = v_rec.id;
  END LOOP;

  SELECT GREATEST(COALESCE(MAX(invoice_number), 1000), 1001)
  INTO v_max_inv_no
  FROM public.invoices;

  PERFORM setval('public.invoices_invoice_number_seq', v_max_inv_no, true);
END $$;

COMMIT;

-- ============================================================================
-- SECTION B: Unique & Lookup Indexes (Run outside transaction for CONCURRENTLY
-- or directly in Supabase SQL Editor)
-- ============================================================================
CREATE UNIQUE INDEX IF NOT EXISTS orders_order_number_uidx
  ON public.orders (order_number);

CREATE INDEX IF NOT EXISTS orders_legacy_order_number_idx
  ON public.orders (legacy_order_number)
  WHERE legacy_order_number IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS invoices_invoice_number_uidx
  ON public.invoices (invoice_number);

CREATE INDEX IF NOT EXISTS invoices_legacy_invoice_number_idx
  ON public.invoices (legacy_invoice_number)
  WHERE legacy_invoice_number IS NOT NULL;

-- ============================================================================
-- VERIFICATION QUERY (Run after Section A & B)
-- ============================================================================
-- SELECT jsonb_build_object(
--   'dup_orders', (SELECT COUNT(*) FROM (SELECT order_number FROM public.orders GROUP BY order_number HAVING COUNT(*) > 1) t),
--   'dup_invoices', (SELECT COUNT(*) FROM (SELECT invoice_number FROM public.invoices GROUP BY invoice_number HAVING COUNT(*) > 1) t),
--   'renumbered_orders', (SELECT COUNT(*) FROM public.orders WHERE legacy_order_number IS NOT NULL),
--   'renumbered_invoices', (SELECT COUNT(*) FROM public.invoices WHERE legacy_invoice_number IS NOT NULL),
--   'storage_public_policy', (SELECT qual FROM pg_policies WHERE schemaname = 'storage' AND tablename = 'objects' AND policyname = 'Public read store images')
-- );

-- ============================================================================
-- ROLLBACK SCRIPT (Exact Safe Order — DROP UNIQUE INDEX BEFORE RESTORING!)
-- ============================================================================
-- DROP INDEX IF EXISTS public.orders_order_number_uidx;
-- DROP INDEX IF EXISTS public.orders_legacy_order_number_idx;
-- DROP INDEX IF EXISTS public.invoices_invoice_number_uidx;
-- DROP INDEX IF EXISTS public.invoices_legacy_invoice_number_idx;
--
-- BEGIN;
-- UPDATE public.affiliate_earnings ae
-- SET order_number = o.legacy_order_number::text
-- FROM public.orders o
-- WHERE ae.order_id = o.id AND o.legacy_order_number IS NOT NULL;
--
-- UPDATE public.coupon_redemptions cr
-- SET order_number = o.legacy_order_number
-- FROM public.orders o
-- WHERE cr.order_id = o.id AND o.legacy_order_number IS NOT NULL;
--
-- UPDATE public.loyalty_transactions lt
-- SET order_number = o.legacy_order_number
-- FROM public.orders o
-- WHERE lt.order_id = o.id AND o.legacy_order_number IS NOT NULL;
--
-- UPDATE public.orders
-- SET order_number = legacy_order_number, legacy_order_number = NULL
-- WHERE legacy_order_number IS NOT NULL;
--
-- UPDATE public.invoices
-- SET invoice_number = legacy_invoice_number, legacy_invoice_number = NULL
-- WHERE legacy_invoice_number IS NOT NULL;
--
-- DROP POLICY IF EXISTS "Public read store images" ON storage.objects;
-- CREATE POLICY "Public read store images"
--   ON storage.objects
--   FOR SELECT
--   TO anon, authenticated
--   USING (bucket_id = ANY (ARRAY['store-images'::text, 'store-media'::text, 'product-images'::text]));
-- COMMIT;
