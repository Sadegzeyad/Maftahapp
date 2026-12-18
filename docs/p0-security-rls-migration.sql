-- ==============================================================================
-- P0 Security & RLS Hardening Migration Script — Ehab Store
-- ==============================================================================
-- NOTE: Apply via Lovable Database editor or Supabase SQL Editor.
-- This file is kept under /docs/ (not supabase/migrations/) per project rules.
-- All statements are idempotent and safe to re-run.
-- ==============================================================================

BEGIN;

-- ------------------------------------------------------------------------------
-- 1. F-01 & F-02: Tighten site_settings RLS and migrate existing exposed rows
-- ------------------------------------------------------------------------------

-- Migrate legacy supplier costs map into `secrets` group under `admin_product_costs_secret`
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

-- Move legacy AI assistant row out of public-readable `store_features` group
UPDATE public.site_settings
SET "group" = 'internal', updated_at = now()
WHERE key = 'store_ai_assistant_settings'
  AND "group" = 'store_features';

-- Replace public SELECT policy to block `inventory` and `store_features` in addition to secrets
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

-- Restrict site_settings mutations strictly to admins (prevent editor/editor_add_only tampering)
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

-- ------------------------------------------------------------------------------
-- 2. F-03: Block self-privilege escalation on role_permissions and restrict DELETE
-- ------------------------------------------------------------------------------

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

-- Restrict DELETE on catalog & content tables to admins (removes editor_add_only delete capability)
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

-- Prevent editor_add_only from mutating/forging audit logs
DROP POLICY IF EXISTS "Staff update admin_audit_log" ON public.admin_audit_log;
DROP POLICY IF EXISTS "Staff insert admin_audit_log" ON public.admin_audit_log;
CREATE POLICY "Staff insert admin_audit_log" ON public.admin_audit_log FOR INSERT TO authenticated
  WITH CHECK ((SELECT public.is_admin((SELECT auth.uid()))));

-- ------------------------------------------------------------------------------
-- 3. F-05: Enable super_admin on store-media bucket & category commission trigger
-- ------------------------------------------------------------------------------

DROP POLICY IF EXISTS "Admins manage store-media" ON storage.objects;
DROP POLICY IF EXISTS "Admin upload store-media" ON storage.objects;
DROP POLICY IF EXISTS "Admin update store-media" ON storage.objects;
DROP POLICY IF EXISTS "Admin delete store-media" ON storage.objects;

CREATE POLICY "Admins manage store-media"
  ON storage.objects
  FOR ALL
  TO authenticated
  USING (bucket_id = 'store-media' AND (SELECT public.is_admin((SELECT auth.uid()))))
  WITH CHECK (bucket_id = 'store-media' AND (SELECT public.is_admin((SELECT auth.uid()))));

-- Fix category commission trigger to accept super_admin via is_admin()
-- and use the actual `commission_percent` column safely on both INSERT and UPDATE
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

COMMIT;
