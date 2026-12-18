-- ============================================================================
-- Migration: 006_phase2_b2_permissions_and_audit.sql
-- Version:   v1.6.0 (Phase 2 — Batch 2: M4, M5, M6)
-- Purpose:
--   [M4] Protect invoices from cascading order deletes:
--        Recreate `invoices_order_id_fkey` with `ON DELETE RESTRICT` (was CASCADE).
--   [M5] Close `editor_add_only` privilege gap completely:
--        - Introduce `public.can_insert(_uid uuid)` for INSERT-allowed roles
--          (`super_admin`, `admin`, `editor`, `editor_add_only`).
--        - Move authorized catalog, delivery, content & catalog-storage INSERT
--          policies to `can_insert()`.
--        - Restrict `role_permissions` (INSERT/UPDATE) to `super_admin` and
--          `admin_audit_log` (INSERT) to `is_admin`.
--        - Remove `'editor_add_only'` from `public.can_edit(_uid uuid)` so
--          `editor_add_only` loses all UPDATE and DELETE access database-wide.
--   [M6] Make `public.admin_audit_log` strictly append-only:
--        - Drop all UPDATE and DELETE policies on `public.admin_audit_log`.
--        - `REVOKE UPDATE, DELETE ON public.admin_audit_log FROM authenticated, anon`.
--
-- Governance:
--   - Exact prior definitions captured from live pre-check on 2026-12-11 and
--     preserved verbatim in the ROLLBACK section below.
--   - Kept under docs/database/updates/ (does NOT touch supabase/migrations/ or drizzle/).
--   - Atomic (`BEGIN; ... COMMIT;`), idempotent, and fully reversible.
-- ============================================================================

BEGIN;

-- ============================================================================
-- [M4] Change `public.invoices(order_id)` FK from ON DELETE CASCADE -> RESTRICT
-- ============================================================================
DO $$
DECLARE
  v_fk text;
BEGIN
  FOR v_fk IN
    SELECT con.conname
    FROM pg_constraint con
    JOIN pg_attribute att
      ON att.attrelid = con.conrelid AND att.attnum = ANY(con.conkey)
    WHERE con.conrelid = 'public.invoices'::regclass
      AND con.contype = 'f'
      AND att.attname = 'order_id'
  LOOP
    EXECUTE format('ALTER TABLE public.invoices DROP CONSTRAINT IF EXISTS %I', v_fk);
  END LOOP;
END $$;

ALTER TABLE public.invoices
  ADD CONSTRAINT invoices_order_id_fkey
  FOREIGN KEY (order_id)
  REFERENCES public.orders(id)
  ON DELETE RESTRICT;

-- ============================================================================
-- [M5] Role Hardening: `can_insert()` vs `can_edit()` (excluding editor_add_only)
-- ============================================================================
CREATE OR REPLACE FUNCTION public.can_insert(_uid uuid)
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
      AND role IN (
        'admin'::public.app_role,
        'super_admin'::public.app_role,
        'editor'::public.app_role,
        'editor_add_only'::public.app_role
      )
  );
$$;

REVOKE ALL ON FUNCTION public.can_insert(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.can_insert(uuid) TO authenticated, service_role;

-- Update ONLY the INSERT policies that `editor_add_only` is permitted to use
-- (Catalog, Delivery Zones, Banners, Testimonials, and Catalog Media uploads)
DROP POLICY IF EXISTS "Staff insert products" ON public.products;
CREATE POLICY "Staff insert products"
  ON public.products FOR INSERT TO authenticated
  WITH CHECK ((SELECT public.can_insert((SELECT auth.uid()))));

DROP POLICY IF EXISTS "Staff insert categories" ON public.categories;
CREATE POLICY "Staff insert categories"
  ON public.categories FOR INSERT TO authenticated
  WITH CHECK ((SELECT public.can_insert((SELECT auth.uid()))));

DROP POLICY IF EXISTS "Staff insert brands" ON public.brands;
CREATE POLICY "Staff insert brands"
  ON public.brands FOR INSERT TO authenticated
  WITH CHECK ((SELECT public.can_insert((SELECT auth.uid()))));

DROP POLICY IF EXISTS "Staff insert product_categories" ON public.product_categories;
CREATE POLICY "Staff insert product_categories"
  ON public.product_categories FOR INSERT TO authenticated
  WITH CHECK ((SELECT public.can_insert((SELECT auth.uid()))));

DROP POLICY IF EXISTS "Staff insert product_colors" ON public.product_colors;
CREATE POLICY "Staff insert product_colors"
  ON public.product_colors FOR INSERT TO authenticated
  WITH CHECK ((SELECT public.can_insert((SELECT auth.uid()))));

DROP POLICY IF EXISTS "Staff insert product_options" ON public.product_options;
CREATE POLICY "Staff insert product_options"
  ON public.product_options FOR INSERT TO authenticated
  WITH CHECK ((SELECT public.can_insert((SELECT auth.uid()))));

DROP POLICY IF EXISTS "Staff insert product_option_values" ON public.product_option_values;
CREATE POLICY "Staff insert product_option_values"
  ON public.product_option_values FOR INSERT TO authenticated
  WITH CHECK ((SELECT public.can_insert((SELECT auth.uid()))));

DROP POLICY IF EXISTS "Staff insert product_prices" ON public.product_prices;
CREATE POLICY "Staff insert product_prices"
  ON public.product_prices FOR INSERT TO authenticated
  WITH CHECK ((SELECT public.can_insert((SELECT auth.uid()))));

DROP POLICY IF EXISTS "Staff insert banners" ON public.banners;
CREATE POLICY "Staff insert banners"
  ON public.banners FOR INSERT TO authenticated
  WITH CHECK ((SELECT public.can_insert((SELECT auth.uid()))));

DROP POLICY IF EXISTS "Staff insert testimonials" ON public.testimonials;
CREATE POLICY "Staff insert testimonials"
  ON public.testimonials FOR INSERT TO authenticated
  WITH CHECK ((SELECT public.can_insert((SELECT auth.uid()))));

DROP POLICY IF EXISTS "Staff insert delivery_zones" ON public.delivery_zones;
CREATE POLICY "Staff insert delivery_zones"
  ON public.delivery_zones FOR INSERT TO authenticated
  WITH CHECK ((SELECT public.can_insert((SELECT auth.uid()))));

-- Storage INSERT policies for catalog media (explicitly block receipts folders)
DROP POLICY IF EXISTS "Editors write store images" ON storage.objects;
CREATE POLICY "Editors write store images"
  ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (
    bucket_id = ANY (ARRAY['store-images'::text, 'product-images'::text])
    AND coalesce((storage.foldername(name))[1], ''::text) <> ALL (ARRAY['receipts'::text, 'order-receipts'::text])
    AND (SELECT public.can_insert((SELECT auth.uid())))
  );

DROP POLICY IF EXISTS "store media editors insert" ON storage.objects;
CREATE POLICY "store media editors insert"
  ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (
    bucket_id = 'store-media'::text
    AND coalesce((storage.foldername(name))[1], ''::text) <> ALL (ARRAY['receipts'::text, 'order-receipts'::text])
    AND (SELECT public.can_insert((SELECT auth.uid())))
  );

-- Restrict role_permissions mutations strictly to super_admin (was can_edit)
DROP POLICY IF EXISTS "Staff insert role_permissions" ON public.role_permissions;
CREATE POLICY "Staff insert role_permissions"
  ON public.role_permissions FOR INSERT TO authenticated
  WITH CHECK ((SELECT public.has_role((SELECT auth.uid()), 'super_admin'::public.app_role)));

DROP POLICY IF EXISTS "Staff update role_permissions" ON public.role_permissions;
CREATE POLICY "Staff update role_permissions"
  ON public.role_permissions FOR UPDATE TO authenticated
  USING ((SELECT public.has_role((SELECT auth.uid()), 'super_admin'::public.app_role)))
  WITH CHECK ((SELECT public.has_role((SELECT auth.uid()), 'super_admin'::public.app_role)));

-- Remove `editor_add_only` from `public.can_edit(_uid)`:
-- Immediately prevents `editor_add_only` from executing UPDATE or DELETE on any table.
CREATE OR REPLACE FUNCTION public.can_edit(_uid uuid)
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
      AND role IN (
        'admin'::public.app_role,
        'super_admin'::public.app_role,
        'editor'::public.app_role
      )
  );
$$;

-- ============================================================================
-- [M6] Make `public.admin_audit_log` strictly append-only (no UPDATE / DELETE)
-- ============================================================================
DO $$
DECLARE
  v_pol text;
BEGIN
  FOR v_pol IN
    SELECT policyname
    FROM pg_policies
    WHERE schemaname = 'public'
      AND tablename = 'admin_audit_log'
      AND cmd IN ('UPDATE', 'DELETE')
  LOOP
    EXECUTE format('DROP POLICY IF EXISTS %I ON public.admin_audit_log', v_pol);
  END LOOP;
END $$;

DROP POLICY IF EXISTS "Staff insert admin_audit_log" ON public.admin_audit_log;
CREATE POLICY "Staff insert admin_audit_log"
  ON public.admin_audit_log FOR INSERT TO authenticated
  WITH CHECK ((SELECT public.is_admin((SELECT auth.uid()))));

REVOKE UPDATE, DELETE ON public.admin_audit_log FROM authenticated, anon;

COMMIT;

-- ============================================================================
-- ROLLBACK SCRIPT (006 — Exact Prior Definitions Captured on 2026-12-11)
-- ============================================================================
-- BEGIN;
-- -- Restore M4 (CASCADE)
-- ALTER TABLE public.invoices DROP CONSTRAINT IF EXISTS invoices_order_id_fkey;
-- ALTER TABLE public.invoices
--   ADD CONSTRAINT invoices_order_id_fkey
--   FOREIGN KEY (order_id) REFERENCES public.orders(id) ON DELETE CASCADE;
--
-- -- Restore M5 (old can_edit including editor_add_only & prior INSERT policies)
-- CREATE OR REPLACE FUNCTION public.can_edit(_uid uuid)
-- RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $fn$
--   SELECT EXISTS (
--     SELECT 1 FROM public.user_roles
--     WHERE user_id = _uid AND role IN ('admin','super_admin','editor','editor_add_only')
--   )
-- $fn$;
-- DROP POLICY IF EXISTS "Staff insert products" ON public.products;
-- CREATE POLICY "Staff insert products" ON public.products FOR INSERT TO authenticated WITH CHECK ((SELECT public.can_edit((SELECT auth.uid()))));
-- DROP POLICY IF EXISTS "Staff insert categories" ON public.categories;
-- CREATE POLICY "Staff insert categories" ON public.categories FOR INSERT TO authenticated WITH CHECK ((SELECT public.can_edit((SELECT auth.uid()))));
-- DROP POLICY IF EXISTS "Staff insert brands" ON public.brands;
-- CREATE POLICY "Staff insert brands" ON public.brands FOR INSERT TO authenticated WITH CHECK ((SELECT public.can_edit((SELECT auth.uid()))));
-- DROP POLICY IF EXISTS "Staff insert product_categories" ON public.product_categories;
-- CREATE POLICY "Staff insert product_categories" ON public.product_categories FOR INSERT TO authenticated WITH CHECK ((SELECT public.can_edit((SELECT auth.uid()))));
-- DROP POLICY IF EXISTS "Staff insert product_colors" ON public.product_colors;
-- CREATE POLICY "Staff insert product_colors" ON public.product_colors FOR INSERT TO authenticated WITH CHECK ((SELECT public.can_edit((SELECT auth.uid()))));
-- DROP POLICY IF EXISTS "Staff insert product_options" ON public.product_options;
-- CREATE POLICY "Staff insert product_options" ON public.product_options FOR INSERT TO authenticated WITH CHECK ((SELECT public.can_edit((SELECT auth.uid()))));
-- DROP POLICY IF EXISTS "Staff insert product_option_values" ON public.product_option_values;
-- CREATE POLICY "Staff insert product_option_values" ON public.product_option_values FOR INSERT TO authenticated WITH CHECK ((SELECT public.can_edit((SELECT auth.uid()))));
-- DROP POLICY IF EXISTS "Staff insert product_prices" ON public.product_prices;
-- CREATE POLICY "Staff insert product_prices" ON public.product_prices FOR INSERT TO authenticated WITH CHECK ((SELECT public.can_edit((SELECT auth.uid()))));
-- DROP POLICY IF EXISTS "Staff insert banners" ON public.banners;
-- CREATE POLICY "Staff insert banners" ON public.banners FOR INSERT TO authenticated WITH CHECK ((SELECT public.can_edit((SELECT auth.uid()))));
-- DROP POLICY IF EXISTS "Staff insert testimonials" ON public.testimonials;
-- CREATE POLICY "Staff insert testimonials" ON public.testimonials FOR INSERT TO authenticated WITH CHECK ((SELECT public.can_edit((SELECT auth.uid()))));
-- DROP POLICY IF EXISTS "Staff insert delivery_zones" ON public.delivery_zones;
-- CREATE POLICY "Staff insert delivery_zones" ON public.delivery_zones FOR INSERT TO authenticated WITH CHECK ((SELECT public.can_edit((SELECT auth.uid()))));
-- DROP POLICY IF EXISTS "Editors write store images" ON storage.objects;
-- CREATE POLICY "Editors write store images" ON storage.objects FOR INSERT TO authenticated
--   WITH CHECK ((bucket_id = ANY (ARRAY['store-images'::text, 'product-images'::text])) AND (SELECT public.can_edit((SELECT auth.uid()))));
-- DROP POLICY IF EXISTS "store media editors insert" ON storage.objects;
-- CREATE POLICY "store media editors insert" ON storage.objects FOR INSERT TO authenticated
--   WITH CHECK ((bucket_id = 'store-media'::text) AND (coalesce((storage.foldername(name))[1], ''::text) <> ALL (ARRAY['receipts'::text, 'order-receipts'::text])) AND (SELECT public.can_edit((SELECT auth.uid()))));
-- DROP POLICY IF EXISTS "Staff insert role_permissions" ON public.role_permissions;
-- CREATE POLICY "Staff insert role_permissions" ON public.role_permissions FOR INSERT TO authenticated WITH CHECK ((SELECT public.can_edit((SELECT auth.uid()))));
-- DROP POLICY IF EXISTS "Staff update role_permissions" ON public.role_permissions;
-- CREATE POLICY "Staff update role_permissions" ON public.role_permissions FOR UPDATE TO authenticated
--   USING ((SELECT public.can_edit((SELECT auth.uid())))) WITH CHECK ((SELECT public.can_edit((SELECT auth.uid()))));
-- DROP FUNCTION IF EXISTS public.can_insert(uuid);
--
-- -- Restore M6 (prior admin_audit_log policies)
-- GRANT UPDATE, DELETE ON public.admin_audit_log TO authenticated;
-- DROP POLICY IF EXISTS "Staff insert admin_audit_log" ON public.admin_audit_log;
-- CREATE POLICY "Staff insert admin_audit_log" ON public.admin_audit_log FOR INSERT TO authenticated
--   WITH CHECK ((SELECT public.can_edit((SELECT auth.uid()))));
-- CREATE POLICY "Staff update admin_audit_log" ON public.admin_audit_log FOR UPDATE TO authenticated
--   USING ((SELECT public.can_edit((SELECT auth.uid())))) WITH CHECK ((SELECT public.can_edit((SELECT auth.uid()))));
-- CREATE POLICY "Staff delete admin_audit_log" ON public.admin_audit_log FOR DELETE TO authenticated
--   USING ((SELECT public.is_admin((SELECT auth.uid()))));
-- COMMIT;
