-- ============================================================================
-- UPDATE XXX: <Short English/Arabic Title>
-- ============================================================================
-- Target      : Supabase SQL Editor (PostgreSQL)
-- Version     : v1.X.0
-- Date        : YYYY-MM-DD
-- Idempotent  : YES
-- Checklist   :
--   [ ] Uses IF NOT EXISTS / CREATE OR REPLACE / DO $$ guards
--   [ ] Enables RLS & defines explicit policies for any new table
--   [ ] Reflected in /docs/database/schema.sql
--   [ ] Logged in /docs/database/README.md (CHANGELOG)
--   [ ] Added to BACKUP_TABLES & IMPORT_TIER_LEVELS if business data
-- ============================================================================

BEGIN;

-- 1. Tables / Columns
-- CREATE TABLE IF NOT EXISTS public.example_table (
--   id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
--   created_at timestamptz NOT NULL DEFAULT now(),
--   updated_at timestamptz NOT NULL DEFAULT now()
-- );

-- 2. Indexes & Constraints
-- CREATE INDEX IF NOT EXISTS example_table_created_at_idx
--   ON public.example_table (created_at DESC);

-- 3. Row-Level Security (RLS)
-- ALTER TABLE public.example_table ENABLE ROW LEVEL SECURITY;
-- DROP POLICY IF EXISTS "Admins manage example_table" ON public.example_table;
-- CREATE POLICY "Admins manage example_table"
--   ON public.example_table
--   FOR ALL
--   TO authenticated
--   USING ((SELECT public.is_admin((SELECT auth.uid()))))
--   WITH CHECK ((SELECT public.is_admin((SELECT auth.uid()))));

-- 4. Updated-at Trigger (if applicable)
-- DROP TRIGGER IF EXISTS example_table_updated_at ON public.example_table;
-- CREATE TRIGGER example_table_updated_at
--   BEFORE UPDATE ON public.example_table
--   FOR EACH ROW
--   EXECUTE FUNCTION public.set_updated_at();

COMMIT;
