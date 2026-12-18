-- ============================================================================
-- Migration: 009_phase2_auth_users_backup_rpcs.sql
-- Version:   v1.9.0 (Phase 2 — Auth Users Exact Backup Export & Import RPCs)
-- Purpose:
--   Provides service-role-only SECURITY DEFINER RPCs so `/admin/internal-settings`
--   can export and import the exact `auth.users` schema:
--     id, email, phone, encrypted_password, email_confirmed_at,
--     raw_user_meta_data, raw_app_meta_data, created_at
--
--   [1] public.export_auth_users_backup()
--       Returns every row in `auth.users` with those exact 8 columns.
--   [2] public.import_auth_users_backup(_users jsonb, _overwrite_existing boolean DEFAULT false)
--       Restores users into `auth.users` (preserving UUID `id` and bcrypt
--       `encrypted_password` hash), ensures email `auth.identities` &
--       `public.profiles` rows exist, handles duplicates/conflicts safely
--       per-row without aborting the batch, and automatically re-links any
--       `public.orders.legacy_user_id` matching the restored user IDs.
--
-- Governance:
--   - Kept under docs/database/updates/ (does NOT touch supabase/migrations/ or drizzle/).
--   - Restricted strictly to `service_role` (revoked from PUBLIC, anon, authenticated).
--   - Enforced at app layer for `super_admin` only.
--   - Atomic (`BEGIN; ... COMMIT;`), idempotent, and 100% reversible.
-- ============================================================================

BEGIN;

-- ============================================================================
-- 1) Export exact `auth.users` columns
-- ============================================================================
CREATE OR REPLACE FUNCTION public.export_auth_users_backup()
RETURNS TABLE (
  id uuid,
  email text,
  phone text,
  encrypted_password text,
  email_confirmed_at timestamptz,
  raw_user_meta_data jsonb,
  raw_app_meta_data jsonb,
  created_at timestamptz
)
LANGUAGE sql
SECURITY DEFINER
SET search_path = public, auth, pg_temp
AS $$
  SELECT
    u.id,
    u.email::text,
    u.phone::text,
    u.encrypted_password::text,
    u.email_confirmed_at,
    u.raw_user_meta_data,
    u.raw_app_meta_data,
    u.created_at
  FROM auth.users u
  ORDER BY u.created_at ASC NULLS LAST, u.id ASC;
$$;

REVOKE ALL ON FUNCTION public.export_auth_users_backup() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.export_auth_users_backup() TO service_role;

-- ============================================================================
-- 2) Import / restore `auth.users` backup rows safely
-- ============================================================================
CREATE OR REPLACE FUNCTION public.import_auth_users_backup(
  _users jsonb,
  _overwrite_existing boolean DEFAULT false
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth, pg_temp
AS $$
DECLARE
  v_item jsonb;
  v_id uuid;
  v_email text;
  v_phone text;
  v_encrypted_password text;
  v_email_confirmed_at timestamptz;
  v_raw_user_meta jsonb;
  v_raw_app_meta jsonb;
  v_created_at timestamptz;
  v_exists_by_id boolean;
  v_conflict_id uuid;
  v_has_legacy_user_col boolean;
  v_full_name text;
  v_meta_phone text;
  v_inserted integer := 0;
  v_updated integer := 0;
  v_skipped integer := 0;
  v_conflicts integer := 0;
  v_relinked_orders integer := 0;
  v_row_relinked integer := 0;
  v_errors jsonb := '[]'::jsonb;
  v_total integer := 0;
BEGIN
  IF _users IS NULL OR jsonb_typeof(_users) <> 'array' THEN
    RAISE EXCEPTION '_users must be a JSON array';
  END IF;

  SELECT EXISTS (
    SELECT 1
    FROM information_schema.columns
    WHERE table_schema = 'public'
      AND table_name = 'orders'
      AND column_name = 'legacy_user_id'
  ) INTO v_has_legacy_user_col;

  v_total := jsonb_array_length(_users);

  FOR v_item IN SELECT value FROM jsonb_array_elements(_users)
  LOOP
    BEGIN
      v_id := NULLIF(btrim(COALESCE(v_item->>'id', '')), '')::uuid;
      v_email := NULLIF(lower(btrim(COALESCE(v_item->>'email', ''))), '');
      v_phone := NULLIF(btrim(COALESCE(v_item->>'phone', '')), '');
      v_encrypted_password := NULLIF(COALESCE(v_item->>'encrypted_password', ''), '');
      v_email_confirmed_at := CASE
        WHEN NULLIF(btrim(COALESCE(v_item->>'email_confirmed_at', '')), '') IS NULL THEN NULL
        ELSE (v_item->>'email_confirmed_at')::timestamptz
      END;
      v_raw_user_meta := CASE
        WHEN v_item->'raw_user_meta_data' IS NULL
          OR jsonb_typeof(v_item->'raw_user_meta_data') = 'null' THEN '{}'::jsonb
        WHEN jsonb_typeof(v_item->'raw_user_meta_data') = 'object' THEN v_item->'raw_user_meta_data'
        WHEN jsonb_typeof(v_item->'raw_user_meta_data') = 'string'
          AND NULLIF(btrim(v_item->>'raw_user_meta_data'), '') IS NOT NULL
          THEN (v_item->>'raw_user_meta_data')::jsonb
        ELSE '{}'::jsonb
      END;
      v_raw_app_meta := CASE
        WHEN v_item->'raw_app_meta_data' IS NULL
          OR jsonb_typeof(v_item->'raw_app_meta_data') = 'null'
          THEN '{"provider":"email","providers":["email"]}'::jsonb
        WHEN jsonb_typeof(v_item->'raw_app_meta_data') = 'object' THEN v_item->'raw_app_meta_data'
        WHEN jsonb_typeof(v_item->'raw_app_meta_data') = 'string'
          AND NULLIF(btrim(v_item->>'raw_app_meta_data'), '') IS NOT NULL
          THEN (v_item->>'raw_app_meta_data')::jsonb
        ELSE '{"provider":"email","providers":["email"]}'::jsonb
      END;
      v_created_at := COALESCE(
        CASE
          WHEN NULLIF(btrim(COALESCE(v_item->>'created_at', '')), '') IS NULL THEN NULL
          ELSE (v_item->>'created_at')::timestamptz
        END,
        now()
      );

      IF v_id IS NULL THEN
        v_errors := v_errors || jsonb_build_array('صف بدون معرف UUID صالح تم تخطيه');
        v_skipped := v_skipped + 1;
        CONTINUE;
      END IF;

      IF v_email IS NULL AND v_phone IS NULL THEN
        v_errors := v_errors || jsonb_build_array(format('الحساب %s بلا بريد أو رقم هاتف', v_id));
        v_skipped := v_skipped + 1;
        CONTINUE;
      END IF;

      SELECT EXISTS (SELECT 1 FROM auth.users u WHERE u.id = v_id) INTO v_exists_by_id;

      IF v_exists_by_id THEN
        IF _overwrite_existing THEN
          -- Check if another UUID owns the target email/phone
          SELECT u.id INTO v_conflict_id
          FROM auth.users u
          WHERE u.id <> v_id
            AND (
              (v_email IS NOT NULL AND lower(u.email) = v_email)
              OR (v_phone IS NOT NULL AND u.phone = v_phone)
            )
          LIMIT 1;

          IF v_conflict_id IS NOT NULL THEN
            v_conflicts := v_conflicts + 1;
            v_errors := v_errors || jsonb_build_array(
              format('تعارض بريد/هاتف للحساب %s (%s) مع الحساب %s', v_id, COALESCE(v_email, v_phone), v_conflict_id)
            );
            CONTINUE;
          END IF;

          UPDATE auth.users
          SET email = COALESCE(v_email, email),
              phone = v_phone,
              encrypted_password = COALESCE(v_encrypted_password, encrypted_password),
              email_confirmed_at = COALESCE(v_email_confirmed_at, email_confirmed_at),
              raw_user_meta_data = COALESCE(v_raw_user_meta, raw_user_meta_data),
              raw_app_meta_data = COALESCE(v_raw_app_meta, raw_app_meta_data),
              updated_at = now()
          WHERE id = v_id;

          v_updated := v_updated + 1;
        ELSE
          v_skipped := v_skipped + 1;
        END IF;
      ELSE
        -- Prevent collision with another UUID having the same email or phone
        SELECT u.id INTO v_conflict_id
        FROM auth.users u
        WHERE (v_email IS NOT NULL AND lower(u.email) = v_email)
           OR (v_phone IS NOT NULL AND u.phone = v_phone)
        LIMIT 1;

        IF v_conflict_id IS NOT NULL THEN
          v_conflicts := v_conflicts + 1;
          v_errors := v_errors || jsonb_build_array(
            format('البريد أو الهاتف %s مسجّل مسبقاً بمعرف آخر (%s)', COALESCE(v_email, v_phone), v_conflict_id)
          );
          CONTINUE;
        END IF;

        INSERT INTO auth.users (
          instance_id,
          id,
          aud,
          role,
          email,
          phone,
          encrypted_password,
          email_confirmed_at,
          confirmation_token,
          recovery_token,
          email_change_token_new,
          email_change,
          raw_app_meta_data,
          raw_user_meta_data,
          created_at,
          updated_at
        )
        VALUES (
          '00000000-0000-0000-0000-000000000000'::uuid,
          v_id,
          'authenticated',
          'authenticated',
          v_email,
          v_phone,
          COALESCE(v_encrypted_password, ''),
          v_email_confirmed_at,
          '',
          '',
          '',
          '',
          v_raw_app_meta,
          v_raw_user_meta,
          v_created_at,
          now()
        );

        v_inserted := v_inserted + 1;
      END IF;

      -- Ensure email identity exists for Supabase Auth password login compatibility
      IF v_email IS NOT NULL AND NOT EXISTS (
        SELECT 1 FROM auth.identities i WHERE i.user_id = v_id AND i.provider = 'email'
      ) THEN
        INSERT INTO auth.identities (
          id,
          user_id,
          provider_id,
          identity_data,
          provider,
          last_sign_in_at,
          created_at,
          updated_at
        )
        VALUES (
          gen_random_uuid(),
          v_id,
          v_id::text,
          jsonb_build_object(
            'sub', v_id::text,
            'email', v_email,
            'email_verified', v_email_confirmed_at IS NOT NULL,
            'phone_verified', false
          ),
          'email',
          v_created_at,
          v_created_at,
          now()
        );
      END IF;

      -- Ensure `public.profiles` row exists even if `on_auth_user_created` wasn't applied yet
      v_full_name := NULLIF(btrim(COALESCE(
        v_raw_user_meta->>'full_name',
        v_raw_user_meta->>'name',
        ''
      )), '');
      v_meta_phone := COALESCE(
        v_phone,
        NULLIF(btrim(COALESCE(v_raw_user_meta->>'phone', '')), '')
      );

      INSERT INTO public.profiles (id, full_name, phone, created_at, updated_at)
      VALUES (v_id, v_full_name, v_meta_phone, v_created_at, now())
      ON CONFLICT (id) DO NOTHING;

      -- Re-link archived orphan orders when `orders.legacy_user_id` exists
      IF v_has_legacy_user_col THEN
        EXECUTE 'UPDATE public.orders SET user_id = legacy_user_id WHERE user_id IS NULL AND legacy_user_id = $1'
          USING v_id;
        GET DIAGNOSTICS v_row_relinked = ROW_COUNT;
        v_relinked_orders := v_relinked_orders + v_row_relinked;
      END IF;

    EXCEPTION
      WHEN unique_violation OR invalid_text_representation THEN
        v_conflicts := v_conflicts + 1;
        v_errors := v_errors || jsonb_build_array(
          format('فشل معالجة %s: %s', COALESCE(v_email, v_item->>'id', '?'), SQLERRM)
        );
    END;
  END LOOP;

  RETURN jsonb_build_object(
    'total', v_total,
    'inserted', v_inserted,
    'updated', v_updated,
    'skipped', v_skipped,
    'conflicts', v_conflicts,
    'relinked_orders', v_relinked_orders,
    'errors', v_errors
  );
END;
$$;

REVOKE ALL ON FUNCTION public.import_auth_users_backup(jsonb, boolean) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.import_auth_users_backup(jsonb, boolean) TO service_role;

COMMIT;

-- ============================================================================
-- VERIFICATION QUERY
-- ============================================================================
-- SELECT p.proname, p.prosecdef, n.nspname
-- FROM pg_proc p
-- JOIN pg_namespace n ON n.oid = p.pronamespace
-- WHERE n.nspname = 'public'
--   AND p.proname IN ('export_auth_users_backup', 'import_auth_users_backup')
-- ORDER BY p.proname;

-- ============================================================================
-- ROLLBACK SCRIPT (009)
-- ============================================================================
-- BEGIN;
-- DROP FUNCTION IF EXISTS public.import_auth_users_backup(jsonb, boolean);
-- DROP FUNCTION IF EXISTS public.export_auth_users_backup();
-- COMMIT;
