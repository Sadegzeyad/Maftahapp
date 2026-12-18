-- M1 / M2 / M3: additive-only database repair.
-- No rows, tables, columns, images, or files are changed or removed.
--
-- Manual rollback (these statements are comments and are NOT executed):
-- DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
-- DROP TRIGGER IF EXISTS set_updated_at ON public.app_settings;
-- DROP TRIGGER IF EXISTS set_updated_at ON public.drive_media_operations;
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
-- DROP INDEX IF EXISTS public.products_created_at_desc_idx;
-- DROP INDEX IF EXISTS public.orders_status_idx;

-- M1: missing indexes.
CREATE INDEX IF NOT EXISTS orders_status_idx
  ON public.orders (status);
CREATE INDEX IF NOT EXISTS products_created_at_desc_idx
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

-- M2: user foreign keys. All three columns were verified nullable.
-- product_reviews and abandoned_carts had zero orphan rows, so validate fully.
ALTER TABLE public.product_reviews
  ADD CONSTRAINT product_reviews_user_id_fkey
  FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE SET NULL;
ALTER TABLE public.abandoned_carts
  ADD CONSTRAINT abandoned_carts_user_id_fkey
  FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE SET NULL;
-- influencers has one existing orphan; preserve it and validate only future writes.
ALTER TABLE public.influencers
  ADD CONSTRAINT influencers_user_id_fkey
  FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE SET NULL NOT VALID;

-- M3: handle_new_user() was verified to use ON CONFLICT (id) DO NOTHING.
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();
CREATE TRIGGER set_updated_at
  BEFORE UPDATE ON public.app_settings
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
CREATE TRIGGER set_updated_at
  BEFORE UPDATE ON public.drive_media_operations
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();