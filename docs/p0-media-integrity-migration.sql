-- ==============================================================================
-- P0 Media Integrity & Order Preservation Migration Script — Ehab Store
-- ==============================================================================
-- NOTE: Apply via Lovable Database editor or Supabase SQL Editor.
-- Kept under /docs/ (not supabase/migrations/) per project rules in AGENTS.md.
-- All statements are idempotent and safe to re-run.
-- ==============================================================================

BEGIN;

-- ------------------------------------------------------------------------------
-- 1. Preserve historical order_items when a product is deleted
--    Replaces `ON DELETE CASCADE` on public.order_items(product_id) with
--    `ON DELETE SET NULL` so past customer orders & receipts are never wiped.
-- ------------------------------------------------------------------------------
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

-- ------------------------------------------------------------------------------
-- 2. Align `store-media` storage RLS policies with `can_edit` (defense-in-depth)
--    Allows editors & admins to INSERT/UPDATE public catalog media in `store-media`
--    while strictly blocking any write into `receipts/` or `order-receipts/`.
-- ------------------------------------------------------------------------------
DROP POLICY IF EXISTS "store media admin insert" ON storage.objects;
DROP POLICY IF EXISTS "store media editors insert" ON storage.objects;
CREATE POLICY "store media editors insert"
  ON storage.objects
  FOR INSERT
  TO authenticated
  WITH CHECK (
    bucket_id = 'store-media'
    AND coalesce((storage.foldername(name))[1], '') NOT IN ('receipts', 'order-receipts')
    AND (SELECT public.can_edit((SELECT auth.uid())))
  );

DROP POLICY IF EXISTS "store media admin update" ON storage.objects;
DROP POLICY IF EXISTS "store media editors update" ON storage.objects;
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

COMMIT;
