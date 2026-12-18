CREATE TYPE public.app_role AS ENUM ('admin','user','super_admin','editor','viewer','editor_add_only');
CREATE TYPE public.order_status AS ENUM ('new','reviewing','confirmed','processing','shipped','completed','cancelled','ready','delivered','returned','no_contact','on_hold');
CREATE SEQUENCE public.orders_order_number_seq START 1001;
CREATE SEQUENCE public.invoices_invoice_number_seq START 1001;
CREATE OR REPLACE FUNCTION public.set_updated_at() RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$ BEGIN NEW.updated_at = now(); RETURN NEW; END $$;
CREATE TABLE public.admin_audit_log (
  action text NOT NULL,
  actor_email text,
  actor_id uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  details jsonb NOT NULL DEFAULT '{}'::jsonb,
  id uuid PRIMARY KEY DEFAULT gen_random_uuid()
);
CREATE TABLE public.affiliate_earnings (
  commission_amount numeric NOT NULL,
  commission_percent numeric NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  currency text NOT NULL DEFAULT 'YER',
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  influencer_id uuid NOT NULL,
  order_id uuid,
  order_number text,
  order_total numeric NOT NULL DEFAULT 0,
  status text NOT NULL DEFAULT 'pending'
);
CREATE TABLE public.affiliate_withdrawals (
  admin_notes text,
  amount numeric NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  currency text NOT NULL DEFAULT 'YER',
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  influencer_id uuid NOT NULL,
  payout_details text,
  payout_method text NOT NULL DEFAULT 'bank',
  processed_at timestamptz,
  status text NOT NULL DEFAULT 'pending'
);
CREATE TABLE public.banners (
  badge text,
  category_id uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  cta_label text,
  cta_url text,
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  image text,
  is_active boolean NOT NULL DEFAULT true,
  placement text NOT NULL DEFAULT 'home',
  sort_order integer NOT NULL DEFAULT 0,
  subtitle text,
  title text NOT NULL DEFAULT '',
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE public.brands (
  created_at timestamptz NOT NULL DEFAULT now(),
  description text,
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  image text,
  is_active boolean NOT NULL DEFAULT true,
  name text NOT NULL,
  slug text NOT NULL,
  sort_order integer NOT NULL DEFAULT 0,
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE public.categories (
  color text,
  commission_percent numeric,
  cover_image text,
  created_at timestamptz NOT NULL DEFAULT now(),
  description text,
  icon text,
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  image text,
  is_active boolean NOT NULL DEFAULT true,
  kind text NOT NULL DEFAULT 'manual',
  name text NOT NULL,
  parent_id uuid,
  seo_description text,
  seo_keywords text,
  seo_title text,
  slug text NOT NULL,
  smart_rule jsonb,
  sort_order integer NOT NULL DEFAULT 0,
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE public.coupon_redemptions (
  code text NOT NULL,
  coupon_id uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  customer_name text,
  customer_phone text,
  discount_amount numeric NOT NULL DEFAULT 0,
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id uuid,
  order_number integer,
  order_total numeric NOT NULL DEFAULT 0
);
CREATE TABLE public.currencies (
  code text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  is_active boolean NOT NULL DEFAULT true,
  is_default boolean NOT NULL DEFAULT false,
  name text NOT NULL,
  rate numeric NOT NULL DEFAULT 1,
  sort_order integer NOT NULL DEFAULT 0,
  symbol text NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE public.delivery_zones (
  created_at timestamptz NOT NULL DEFAULT now(),
  fee numeric NOT NULL DEFAULT 0,
  governorate text NOT NULL,
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  is_active boolean NOT NULL DEFAULT true,
  sort_order integer NOT NULL DEFAULT 0,
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE public.developer_commissions (
  account_id uuid,
  commission_points integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  destination text,
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  note text,
  points_used integer NOT NULL DEFAULT 0
);
CREATE TABLE public.discount_coupons (
  code text NOT NULL,
  commission_percent numeric NOT NULL DEFAULT 10,
  created_at timestamptz NOT NULL DEFAULT now(),
  description text,
  discount_type text NOT NULL DEFAULT 'percent',
  discount_value numeric NOT NULL DEFAULT 0,
  expires_at timestamptz,
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  is_active boolean NOT NULL DEFAULT true,
  max_uses integer,
  min_order numeric NOT NULL DEFAULT 0,
  owner_name text,
  owner_phone text,
  starts_at timestamptz,
  updated_at timestamptz NOT NULL DEFAULT now(),
  used_count integer NOT NULL DEFAULT 0
);
CREATE TABLE public.influencers (
  balance numeric NOT NULL DEFAULT 0,
  code text NOT NULL,
  commission_percent numeric NOT NULL DEFAULT 10,
  created_at timestamptz NOT NULL DEFAULT now(),
  email text,
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  notes text,
  phone text,
  status text NOT NULL DEFAULT 'active',
  total_earned numeric NOT NULL DEFAULT 0,
  updated_at timestamptz NOT NULL DEFAULT now(),
  user_id uuid
);
CREATE TABLE public.invoices (
  created_at timestamptz NOT NULL DEFAULT now(),
  currency_label text NOT NULL DEFAULT 'ر.ي',
  customer_name text NOT NULL DEFAULT '',
  delivery_fee numeric NOT NULL DEFAULT 0,
  discount numeric NOT NULL DEFAULT 0,
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  invoice_number integer NOT NULL DEFAULT nextval('public.invoices_invoice_number_seq'),
  issued_at timestamptz NOT NULL DEFAULT now(),
  order_id uuid NOT NULL,
  payment_method text,
  payment_status text NOT NULL DEFAULT 'unpaid',
  phone text NOT NULL DEFAULT '',
  points_awarded integer NOT NULL DEFAULT 0,
  subtotal numeric NOT NULL DEFAULT 0,
  total numeric NOT NULL DEFAULT 0,
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE public.loyalty_accounts (
  created_at timestamptz NOT NULL DEFAULT now(),
  customer_name text,
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  pending_points integer NOT NULL DEFAULT 0,
  phone text NOT NULL,
  points integer NOT NULL DEFAULT 0,
  total_spent numeric NOT NULL DEFAULT 0,
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE public.loyalty_checkins (
  account_id uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  day date NOT NULL,
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  points integer NOT NULL DEFAULT 0,
  streak integer NOT NULL DEFAULT 0
);
CREATE TABLE public.loyalty_coupons (
  account_id uuid NOT NULL,
  code text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  discount_type text NOT NULL DEFAULT 'percent',
  discount_value numeric NOT NULL DEFAULT 0,
  expires_at timestamptz,
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  points_spent integer NOT NULL DEFAULT 0,
  reward_id uuid,
  status text NOT NULL DEFAULT 'available',
  updated_at timestamptz NOT NULL DEFAULT now(),
  used_order_id uuid
);
CREATE TABLE public.loyalty_rewards (
  created_at timestamptz NOT NULL DEFAULT now(),
  description text,
  discount_type text NOT NULL DEFAULT 'percent',
  discount_value numeric NOT NULL DEFAULT 0,
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  is_active boolean NOT NULL DEFAULT true,
  name text NOT NULL,
  points_required integer NOT NULL DEFAULT 0,
  sort_order integer NOT NULL DEFAULT 0,
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE public.loyalty_settings (
  allow_partial_redeem boolean NOT NULL DEFAULT true,
  amount_per_point numeric NOT NULL DEFAULT 1000,
  base_currency text NOT NULL DEFAULT 'YER',
  coupon_expiry_days integer NOT NULL DEFAULT 30,
  created_at timestamptz NOT NULL DEFAULT now(),
  daily_after_max text NOT NULL DEFAULT 'reset',
  daily_enabled boolean NOT NULL DEFAULT false,
  daily_grace_days integer NOT NULL DEFAULT 1,
  daily_max_points integer NOT NULL DEFAULT 7,
  daily_start_points integer NOT NULL DEFAULT 1,
  dev_commission_account text,
  dev_commission_enabled boolean NOT NULL DEFAULT false,
  dev_commission_percent numeric NOT NULL DEFAULT 0,
  expiry_basis text NOT NULL DEFAULT 'earned',
  expiry_months integer NOT NULL DEFAULT 12,
  expiry_notify boolean NOT NULL DEFAULT true,
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  is_active boolean NOT NULL DEFAULT true,
  max_points integer NOT NULL DEFAULT 0,
  min_redeem_points integer NOT NULL DEFAULT 100,
  point_value numeric NOT NULL DEFAULT 1,
  referral_commission_percent numeric NOT NULL DEFAULT 5,
  referral_enabled boolean NOT NULL DEFAULT false,
  referral_invitee_points integer NOT NULL DEFAULT 0,
  referral_referrer_points integer NOT NULL DEFAULT 0,
  refund_policy text NOT NULL DEFAULT 'reverse',
  unlock_min_order numeric NOT NULL DEFAULT 0,
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE public.loyalty_transactions (
  account_id uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  description text,
  expires_at timestamptz,
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id uuid,
  order_number integer,
  points integer NOT NULL DEFAULT 0,
  type text NOT NULL DEFAULT 'earn'
);
CREATE TABLE public.order_items (
  color_name text,
  created_at timestamptz NOT NULL DEFAULT now(),
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  image text,
  option_value_id uuid,
  order_id uuid NOT NULL,
  price numeric NOT NULL DEFAULT 0,
  product_id uuid,
  product_name text NOT NULL,
  quantity integer NOT NULL DEFAULT 1,
  size_name text,
  sku text
);
CREATE TABLE public.orders (
  address text NOT NULL,
  advertising_consent boolean NOT NULL DEFAULT false,
  advertising_consent_at timestamptz,
  advertising_consent_text text,
  city text NOT NULL,
  client_token text,
  created_at timestamptz NOT NULL DEFAULT now(),
  currency text NOT NULL DEFAULT 'YER',
  currency_label text NOT NULL DEFAULT 'ر.ي',
  currency_rate numeric NOT NULL DEFAULT 1,
  customer_name text NOT NULL,
  delivery_fee numeric NOT NULL DEFAULT 0,
  discount numeric NOT NULL DEFAULT 0,
  district text,
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  last_contact_at timestamptz,
  latitude numeric,
  longitude numeric,
  meta_capi_sent_at timestamptz,
  notes text,
  order_number integer NOT NULL DEFAULT nextval('public.orders_order_number_seq'),
  payment_method text,
  payment_status text NOT NULL DEFAULT 'unpaid',
  phone text NOT NULL,
  public_token text DEFAULT replace(gen_random_uuid()::text,'-',''),
  receipt_url text,
  status public.order_status NOT NULL DEFAULT 'new',
  subtotal numeric NOT NULL DEFAULT 0,
  total numeric NOT NULL DEFAULT 0,
  updated_at timestamptz NOT NULL DEFAULT now(),
  user_id uuid
);
CREATE TABLE public.page_views (
  country text,
  created_at timestamptz NOT NULL DEFAULT now(),
  device text,
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  path text NOT NULL,
  referrer text,
  session_id text
);
CREATE TABLE public.payment_methods (
  account_details text,
  created_at timestamptz NOT NULL DEFAULT now(),
  icon text,
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  instructions text,
  is_active boolean NOT NULL DEFAULT true,
  name text NOT NULL,
  sort_order integer NOT NULL DEFAULT 0,
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE public.permissions (
  created_at timestamptz NOT NULL DEFAULT now(),
  description text,
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  label text NOT NULL,
  name text NOT NULL
);
CREATE TABLE public.product_categories (
  category_id uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  product_id uuid NOT NULL
);
CREATE TABLE public.product_colors (
  created_at timestamptz NOT NULL DEFAULT now(),
  display_name text NOT NULL,
  family text NOT NULL DEFAULT 'other',
  hex_code text NOT NULL DEFAULT '#000000',
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  sort_order integer NOT NULL DEFAULT 0,
  swatch_image_url text,
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE public.product_option_values (
  code text,
  color_id uuid,
  compare_at_price numeric,
  created_at timestamptz NOT NULL DEFAULT now(),
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  images text[] NOT NULL DEFAULT '{}',
  is_available boolean NOT NULL DEFAULT true,
  name text NOT NULL,
  option_id uuid NOT NULL,
  price numeric,
  product_id uuid NOT NULL,
  sku text,
  sort_order integer NOT NULL DEFAULT 0,
  stock integer NOT NULL DEFAULT 0,
  swatch text,
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE public.product_options (
  created_at timestamptz NOT NULL DEFAULT now(),
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  kind text NOT NULL,
  name text NOT NULL DEFAULT '',
  product_id uuid NOT NULL,
  sort_order integer NOT NULL DEFAULT 0,
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE public.product_prices (
  created_at timestamptz NOT NULL DEFAULT now(),
  currency_code text NOT NULL,
  discount_price numeric,
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  price numeric,
  product_id uuid NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE public.product_reviews (
  comment text,
  created_at timestamptz NOT NULL DEFAULT now(),
  customer_name text NOT NULL DEFAULT '',
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  is_approved boolean NOT NULL DEFAULT false,
  product_id uuid NOT NULL,
  rating integer NOT NULL DEFAULT 5,
  updated_at timestamptz NOT NULL DEFAULT now(),
  user_id uuid
);
CREATE TABLE public.products (
  brand_id uuid,
  category_id uuid,
  cost_price numeric,
  created_at timestamptz NOT NULL DEFAULT now(),
  description text,
  discount_price numeric,
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  images text[] NOT NULL DEFAULT '{}',
  ingredients text,
  is_bestseller boolean NOT NULL DEFAULT false,
  is_featured boolean NOT NULL DEFAULT false,
  name text NOT NULL,
  price numeric NOT NULL DEFAULT 0,
  sku text,
  slug text NOT NULL,
  status boolean NOT NULL DEFAULT true,
  stock integer NOT NULL DEFAULT 0,
  updated_at timestamptz NOT NULL DEFAULT now(),
  usage_instructions text
);
CREATE TABLE public.profiles (
  address text,
  addresses jsonb NOT NULL DEFAULT '[]'::jsonb,
  avatar_url text,
  created_at timestamptz NOT NULL DEFAULT now(),
  district text,
  force_password_change boolean NOT NULL DEFAULT false,
  full_name text,
  governorate text,
  id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  latitude numeric,
  longitude numeric,
  phone text,
  referral_code text,
  referred_by text,
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE public.role_permissions (
  created_at timestamptz NOT NULL DEFAULT now(),
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  permission_name text NOT NULL,
  role public.app_role NOT NULL
);
CREATE TABLE public.site_settings (
  created_at timestamptz NOT NULL DEFAULT now(),
  description text,
  "group" text NOT NULL DEFAULT 'general',
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  key text NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now(),
  value text
);
CREATE TABLE public.store_settings (
  about text,
  about_content text,
  address text,
  android_badge_image text,
  app_download_url text,
  banner_lighting integer NOT NULL DEFAULT 75,
  brand_text_color text NOT NULL DEFAULT '#000000',
  card_style text NOT NULL DEFAULT 'default',
  color_families text[] NOT NULL DEFAULT '{}',
  contact_content text,
  copyright_name text,
  copyright_url text,
  currency text NOT NULL DEFAULT 'YER',
  currency_label text NOT NULL DEFAULT 'ر.ي',
  delivery_default_fee numeric NOT NULL DEFAULT 2000,
  delivery_enabled boolean NOT NULL DEFAULT true,
  description text,
  email text,
  fab_mode text NOT NULL DEFAULT 'combined',
  facebook text,
  footer_text text,
  free_delivery_until timestamptz,
  free_shipping_threshold numeric NOT NULL DEFAULT 0,
  grid_columns integer NOT NULL DEFAULT 2,
  header_layout text NOT NULL DEFAULT 'right',
  hero_image text,
  hero_subtitle text,
  hero_title text,
  hide_lovable_badge boolean NOT NULL DEFAULT false,
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  instagram text,
  instagram_shop_url text,
  ios_app_url text,
  ios_badge_image text,
  logo text,
  meta_shop_url text,
  og_image text,
  phone text,
  require_email_confirm boolean NOT NULL DEFAULT false,
  seo_description text,
  seo_keywords text,
  seo_title text,
  snapchat text,
  store_image text,
  store_name text NOT NULL DEFAULT 'إيهاب ستور',
  swatch_enabled boolean NOT NULL DEFAULT true,
  swatch_shape text NOT NULL DEFAULT 'circle',
  swatch_size text NOT NULL DEFAULT 'md',
  tiktok text,
  twitter text,
  updated_at timestamptz NOT NULL DEFAULT now(),
  wa_include_location boolean NOT NULL DEFAULT true,
  watermark jsonb NOT NULL DEFAULT '{}'::jsonb,
  whatsapp_number text NOT NULL DEFAULT '',
  working_hours text,
  youtube text
);
CREATE TABLE public.testimonials (
  content text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  customer_name text NOT NULL,
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  is_visible boolean NOT NULL DEFAULT true,
  rating integer NOT NULL DEFAULT 5
);
CREATE TABLE public.themes (
  accent_color text NOT NULL DEFAULT '#000000',
  background_color text NOT NULL DEFAULT '#ffffff',
  card_color text NOT NULL DEFAULT '#ffffff',
  created_at timestamptz NOT NULL DEFAULT now(),
  foreground_color text NOT NULL DEFAULT '#000000',
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  is_default boolean NOT NULL DEFAULT false,
  name text NOT NULL,
  nav_items jsonb NOT NULL DEFAULT '[]'::jsonb,
  nav_position text NOT NULL DEFAULT 'bottom',
  nav_style text NOT NULL DEFAULT 'default',
  primary_color text NOT NULL DEFAULT '#000000',
  radius text NOT NULL DEFAULT '0.75rem',
  show_labels boolean NOT NULL DEFAULT true,
  sort_order integer NOT NULL DEFAULT 0,
  thumbnail text,
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE public.user_roles (
  created_at timestamptz NOT NULL DEFAULT now(),
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  role public.app_role NOT NULL,
  user_id uuid NOT NULL
);
CREATE TABLE public.whatsapp_messages (
  body text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id uuid,
  phone text NOT NULL,
  template text
);
ALTER TABLE public.currencies ADD UNIQUE (code);
ALTER TABLE public.permissions ADD UNIQUE (name);
ALTER TABLE public.brands ADD UNIQUE (slug);
ALTER TABLE public.categories ADD UNIQUE (slug);
ALTER TABLE public.products ADD UNIQUE (slug);
ALTER TABLE public.discount_coupons ADD UNIQUE (code);
ALTER TABLE public.influencers ADD UNIQUE (code);
ALTER TABLE public.loyalty_accounts ADD UNIQUE (phone);
ALTER TABLE public.loyalty_coupons ADD UNIQUE (code);
ALTER TABLE public.site_settings ADD UNIQUE (key);
ALTER TABLE public.user_roles ADD UNIQUE (user_id, role);
ALTER TABLE public.product_prices ADD UNIQUE (product_id, currency_code);
ALTER TABLE public.product_categories ADD UNIQUE (product_id, category_id);
ALTER TABLE public.product_reviews ADD UNIQUE (product_id, user_id);
ALTER TABLE public.loyalty_checkins ADD UNIQUE (account_id, day);
ALTER TABLE public.orders ADD UNIQUE (client_token);
ALTER TABLE public.orders ADD UNIQUE (public_token);
ALTER TABLE public.profiles ADD UNIQUE (referral_code);
ALTER TABLE public.user_roles ADD FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;
ALTER SEQUENCE public.orders_order_number_seq OWNED BY public.orders.order_number;
ALTER SEQUENCE public.invoices_invoice_number_seq OWNED BY public.invoices.invoice_number;
CREATE INDEX ON public.orders (created_at DESC);
CREATE INDEX ON public.orders (phone);
CREATE INDEX ON public.orders (user_id);
CREATE INDEX ON public.page_views (created_at DESC);
CREATE INDEX ON public.user_roles (user_id);
CREATE INDEX ON public.influencers (user_id);
ALTER TABLE public.affiliate_earnings ADD FOREIGN KEY (influencer_id) REFERENCES public.influencers(id) ON DELETE CASCADE;
ALTER TABLE public.affiliate_earnings ADD FOREIGN KEY (order_id) REFERENCES public.orders(id) ON DELETE SET NULL;
ALTER TABLE public.affiliate_withdrawals ADD FOREIGN KEY (influencer_id) REFERENCES public.influencers(id) ON DELETE CASCADE;
ALTER TABLE public.banners ADD FOREIGN KEY (category_id) REFERENCES public.categories(id) ON DELETE SET NULL;
ALTER TABLE public.categories ADD FOREIGN KEY (parent_id) REFERENCES public.categories(id) ON DELETE SET NULL;
ALTER TABLE public.coupon_redemptions ADD FOREIGN KEY (coupon_id) REFERENCES public.discount_coupons(id) ON DELETE CASCADE;
ALTER TABLE public.coupon_redemptions ADD FOREIGN KEY (order_id) REFERENCES public.orders(id) ON DELETE SET NULL;
ALTER TABLE public.developer_commissions ADD FOREIGN KEY (account_id) REFERENCES public.loyalty_accounts(id) ON DELETE CASCADE;
ALTER TABLE public.invoices ADD FOREIGN KEY (order_id) REFERENCES public.orders(id) ON DELETE CASCADE;
ALTER TABLE public.loyalty_checkins ADD FOREIGN KEY (account_id) REFERENCES public.loyalty_accounts(id) ON DELETE CASCADE;
ALTER TABLE public.loyalty_coupons ADD FOREIGN KEY (account_id) REFERENCES public.loyalty_accounts(id) ON DELETE CASCADE;
ALTER TABLE public.loyalty_coupons ADD FOREIGN KEY (reward_id) REFERENCES public.loyalty_rewards(id) ON DELETE SET NULL;
ALTER TABLE public.loyalty_coupons ADD FOREIGN KEY (used_order_id) REFERENCES public.orders(id) ON DELETE SET NULL;
ALTER TABLE public.loyalty_transactions ADD FOREIGN KEY (account_id) REFERENCES public.loyalty_accounts(id) ON DELETE CASCADE;
ALTER TABLE public.loyalty_transactions ADD FOREIGN KEY (order_id) REFERENCES public.orders(id) ON DELETE SET NULL;
ALTER TABLE public.order_items ADD FOREIGN KEY (order_id) REFERENCES public.orders(id) ON DELETE CASCADE;
ALTER TABLE public.order_items ADD FOREIGN KEY (product_id) REFERENCES public.products(id) ON DELETE CASCADE;
ALTER TABLE public.product_categories ADD FOREIGN KEY (category_id) REFERENCES public.categories(id) ON DELETE SET NULL;
ALTER TABLE public.product_categories ADD FOREIGN KEY (product_id) REFERENCES public.products(id) ON DELETE CASCADE;
ALTER TABLE public.product_option_values ADD FOREIGN KEY (color_id) REFERENCES public.product_colors(id) ON DELETE SET NULL;
ALTER TABLE public.product_option_values ADD FOREIGN KEY (option_id) REFERENCES public.product_options(id) ON DELETE CASCADE;
ALTER TABLE public.product_option_values ADD FOREIGN KEY (product_id) REFERENCES public.products(id) ON DELETE CASCADE;
ALTER TABLE public.product_options ADD FOREIGN KEY (product_id) REFERENCES public.products(id) ON DELETE CASCADE;
ALTER TABLE public.product_prices ADD FOREIGN KEY (currency_code) REFERENCES public.currencies(code) ON DELETE CASCADE;
ALTER TABLE public.product_prices ADD FOREIGN KEY (product_id) REFERENCES public.products(id) ON DELETE CASCADE;
ALTER TABLE public.product_reviews ADD FOREIGN KEY (product_id) REFERENCES public.products(id) ON DELETE CASCADE;
ALTER TABLE public.products ADD FOREIGN KEY (brand_id) REFERENCES public.brands(id) ON DELETE SET NULL;
ALTER TABLE public.products ADD FOREIGN KEY (category_id) REFERENCES public.categories(id) ON DELETE SET NULL;
ALTER TABLE public.role_permissions ADD FOREIGN KEY (permission_name) REFERENCES public.permissions(name) ON DELETE CASCADE;
ALTER TABLE public.whatsapp_messages ADD FOREIGN KEY (order_id) REFERENCES public.orders(id) ON DELETE SET NULL;
CREATE INDEX ON public.affiliate_earnings (influencer_id);
CREATE INDEX ON public.affiliate_earnings (order_id);
CREATE INDEX ON public.affiliate_withdrawals (influencer_id);
CREATE INDEX ON public.banners (category_id);
CREATE INDEX ON public.categories (parent_id);
CREATE INDEX ON public.coupon_redemptions (coupon_id);
CREATE INDEX ON public.coupon_redemptions (order_id);
CREATE INDEX ON public.developer_commissions (account_id);
CREATE INDEX ON public.invoices (order_id);
CREATE INDEX ON public.loyalty_checkins (account_id);
CREATE INDEX ON public.loyalty_coupons (account_id);
CREATE INDEX ON public.loyalty_coupons (reward_id);
CREATE INDEX ON public.loyalty_coupons (used_order_id);
CREATE INDEX ON public.loyalty_transactions (account_id);
CREATE INDEX ON public.loyalty_transactions (order_id);
CREATE INDEX ON public.order_items (order_id);
CREATE INDEX ON public.order_items (product_id);
CREATE INDEX ON public.product_categories (category_id);
CREATE INDEX ON public.product_categories (product_id);
CREATE INDEX ON public.product_option_values (color_id);
CREATE INDEX ON public.product_option_values (option_id);
CREATE INDEX ON public.product_option_values (product_id);
CREATE INDEX ON public.product_options (product_id);
CREATE INDEX ON public.product_prices (currency_code);
CREATE INDEX ON public.product_prices (product_id);
CREATE INDEX ON public.product_reviews (product_id);
CREATE INDEX ON public.products (brand_id);
CREATE INDEX ON public.products (category_id);
CREATE INDEX ON public.role_permissions (permission_name);
CREATE INDEX ON public.whatsapp_messages (order_id);
CREATE OR REPLACE FUNCTION public.has_role(_user_id uuid, _role public.app_role) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (SELECT 1 FROM public.user_roles WHERE user_id=_user_id AND role=_role) $$;
CREATE OR REPLACE FUNCTION public.has_any_role(_uid uuid, _roles public.app_role[]) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  SELECT CASE
    WHEN auth.uid() IS NULL AND coalesce(auth.role(),'') <> 'service_role' THEN false
    WHEN _uid IS DISTINCT FROM auth.uid() AND coalesce(auth.role(),'') <> 'service_role'
      AND NOT EXISTS (SELECT 1 FROM public.user_roles WHERE user_id = auth.uid() AND role IN ('admin','super_admin')) THEN false
    ELSE EXISTS (SELECT 1 FROM public.user_roles WHERE user_id=_uid AND role = ANY(_roles)) END $$;
CREATE OR REPLACE FUNCTION public.is_staff(_uid uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (SELECT 1 FROM public.user_roles WHERE user_id=_uid AND role IN ('admin','super_admin','editor','viewer','editor_add_only')) $$;
CREATE OR REPLACE FUNCTION public.is_admin(_uid uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (SELECT 1 FROM public.user_roles WHERE user_id=_uid AND role IN ('admin','super_admin')) $$;
CREATE OR REPLACE FUNCTION public.can_edit(_uid uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (SELECT 1 FROM public.user_roles WHERE user_id=_uid AND role IN ('admin','super_admin','editor','editor_add_only')) $$;
CREATE OR REPLACE FUNCTION public.has_permission(_user_id uuid, _permission text) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT public.is_admin(_user_id) OR EXISTS (SELECT 1 FROM public.user_roles ur JOIN public.role_permissions rp ON rp.role=ur.role WHERE ur.user_id=_user_id AND rp.permission_name=_permission) $$;
CREATE OR REPLACE FUNCTION public.my_permissions() RETURNS text[] LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT coalesce(array_agg(DISTINCT rp.permission_name), '{}') FROM public.user_roles ur JOIN public.role_permissions rp ON rp.role=ur.role WHERE ur.user_id=auth.uid() $$;
CREATE OR REPLACE FUNCTION public.admin_exists() RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (SELECT 1 FROM public.user_roles WHERE role IN ('admin','super_admin')) $$;
CREATE OR REPLACE FUNCTION public.claim_first_admin() RETURNS boolean LANGUAGE sql SECURITY INVOKER SET search_path = public AS $$ SELECT false; $$;
REVOKE EXECUTE ON FUNCTION public.claim_first_admin() FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.has_role(uuid, public.app_role), public.has_any_role(uuid, public.app_role[]), public.is_staff(uuid), public.is_admin(uuid), public.can_edit(uuid), public.has_permission(uuid,text), public.my_permissions() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.has_role(uuid, public.app_role), public.has_any_role(uuid, public.app_role[]), public.is_staff(uuid), public.is_admin(uuid), public.can_edit(uuid), public.has_permission(uuid,text), public.my_permissions(), public.admin_exists() TO authenticated, service_role;
CREATE OR REPLACE FUNCTION public.product_rating_stats() RETURNS TABLE(product_id uuid, avg_rating numeric, review_count integer) LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT r.product_id, round(avg(r.rating)::numeric,2), count(*)::int FROM public.product_reviews r WHERE r.is_approved GROUP BY r.product_id $$;
GRANT EXECUTE ON FUNCTION public.product_rating_stats() TO anon, authenticated, service_role;
CREATE OR REPLACE FUNCTION public.handle_new_user() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  INSERT INTO public.profiles (id, full_name, phone) VALUES (NEW.id, NEW.raw_user_meta_data->>'full_name', NEW.raw_user_meta_data->>'phone') ON CONFLICT (id) DO NOTHING;
  RETURN NEW;
END $$;
REVOKE EXECUTE ON FUNCTION public.handle_new_user() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER on_auth_user_created AFTER INSERT ON auth.users FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();
CREATE OR REPLACE FUNCTION public.settle_influencer_order(_order uuid) RETURNS numeric LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE r record; total numeric := 0;
BEGIN
  FOR r IN SELECT * FROM public.affiliate_earnings WHERE order_id=_order AND status='pending' FOR UPDATE LOOP
    UPDATE public.affiliate_earnings SET status='settled' WHERE id=r.id;
    UPDATE public.influencers SET balance=balance+r.commission_amount, total_earned=total_earned+r.commission_amount, updated_at=now() WHERE id=r.influencer_id;
    total := total + r.commission_amount;
  END LOOP;
  RETURN total;
END $$;
CREATE OR REPLACE FUNCTION public.reverse_influencer_order(_order uuid, _fraction numeric DEFAULT 1) RETURNS numeric LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE r record; amt numeric; total numeric := 0; f numeric := least(greatest(coalesce(_fraction,1),0),1);
BEGIN
  FOR r IN SELECT * FROM public.affiliate_earnings WHERE order_id=_order AND status IN ('pending','settled') FOR UPDATE LOOP
    amt := round(r.commission_amount * f, 2);
    IF r.status='settled' THEN
      UPDATE public.influencers SET balance=balance-amt, total_earned=greatest(total_earned-amt,0), updated_at=now() WHERE id=r.influencer_id;
    END IF;
    IF f >= 1 THEN UPDATE public.affiliate_earnings SET status='reversed' WHERE id=r.id;
    ELSE UPDATE public.affiliate_earnings SET commission_amount=commission_amount-amt WHERE id=r.id; END IF;
    total := total + amt;
  END LOOP;
  RETURN total;
END $$;
CREATE OR REPLACE FUNCTION public.request_influencer_withdrawal(_inf uuid, _amount numeric, _method text, _details text) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE bal numeric; nid uuid;
BEGIN
  SELECT balance INTO bal FROM public.influencers WHERE id=_inf FOR UPDATE;
  IF bal IS NULL OR _amount <= 0 OR bal < _amount THEN RAISE EXCEPTION 'insufficient_balance'; END IF;
  UPDATE public.influencers SET balance=balance-_amount, updated_at=now() WHERE id=_inf;
  INSERT INTO public.affiliate_withdrawals (influencer_id, amount, payout_method, payout_details) VALUES (_inf, _amount, coalesce(_method,'bank'), _details) RETURNING id INTO nid;
  RETURN nid;
END $$;
CREATE OR REPLACE FUNCTION public.process_influencer_withdrawal(_id uuid, _status text, _notes text) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE w record;
BEGIN
  SELECT * INTO w FROM public.affiliate_withdrawals WHERE id=_id FOR UPDATE;
  IF NOT FOUND OR w.status <> 'pending' THEN RAISE EXCEPTION 'already_processed'; END IF;
  IF _status='rejected' THEN UPDATE public.influencers SET balance=balance+w.amount, updated_at=now() WHERE id=w.influencer_id; END IF;
  UPDATE public.affiliate_withdrawals SET status=_status, admin_notes=_notes, processed_at=now() WHERE id=_id;
END $$;
REVOKE EXECUTE ON FUNCTION public.reverse_influencer_order(uuid, numeric), public.settle_influencer_order(uuid), public.process_influencer_withdrawal(uuid,text,text), public.request_influencer_withdrawal(uuid,numeric,text,text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.reverse_influencer_order(uuid, numeric), public.settle_influencer_order(uuid), public.process_influencer_withdrawal(uuid,text,text), public.request_influencer_withdrawal(uuid,numeric,text,text) TO service_role;
CREATE OR REPLACE FUNCTION public.place_order_tx(p jsonb) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE o record; l jsonb; acct uuid; bal integer := 0; n integer;
BEGIN
  IF p->>'client_token' IS NOT NULL THEN
    SELECT id, order_number INTO o FROM public.orders WHERE client_token = p->>'client_token';
    IF FOUND THEN RETURN jsonb_build_object('id',o.id,'order_number',o.order_number,'duplicate',true,'points_balance',0); END IF;
  END IF;
  FOR l IN SELECT * FROM jsonb_array_elements(p->'lines') LOOP
    IF nullif(l->>'size_value_id','') IS NOT NULL THEN
      UPDATE public.product_option_values SET stock = stock - (l->>'quantity')::int WHERE id=(l->>'size_value_id')::uuid AND stock >= (l->>'quantity')::int;
      GET DIAGNOSTICS n = ROW_COUNT; IF n = 0 THEN RAISE EXCEPTION 'OUT_OF_STOCK:%', l->>'product_name'; END IF;
    END IF;
    UPDATE public.products SET stock = stock - (l->>'quantity')::int WHERE id=(l->>'product_id')::uuid AND stock >= (l->>'quantity')::int;
    GET DIAGNOSTICS n = ROW_COUNT; IF n = 0 THEN RAISE EXCEPTION 'OUT_OF_STOCK:%', l->>'product_name'; END IF;
  END LOOP;
  IF nullif(p->>'discount_coupon_id','') IS NOT NULL THEN
    UPDATE public.discount_coupons SET used_count=used_count+1 WHERE id=(p->>'discount_coupon_id')::uuid AND (max_uses IS NULL OR used_count < max_uses);
    GET DIAGNOSTICS n = ROW_COUNT; IF n = 0 THEN RAISE EXCEPTION 'COUPON_EXHAUSTED'; END IF;
  END IF;
  INSERT INTO public.orders (client_token, customer_name, phone, city, district, address, notes, total, delivery_fee, subtotal, discount, payment_status, currency, currency_label, currency_rate, payment_method, receipt_url)
  VALUES (p->>'client_token', p->>'customer_name', p->>'phone', p->>'city', p->>'district', p->>'address', p->>'notes', (p->>'total')::numeric, (p->>'delivery_fee')::numeric, (p->>'subtotal')::numeric, (p->>'discount')::numeric, coalesce(p->>'payment_status','unpaid'), coalesce(p->>'currency','YER'), coalesce(p->>'currency_label',''), coalesce((p->>'currency_rate')::numeric,1), p->>'payment_method', p->>'receipt_url')
  RETURNING id, order_number INTO o;
  INSERT INTO public.order_items (order_id, product_id, product_name, price, quantity, color_name, size_name, option_value_id, sku, image)
  SELECT o.id, (x->>'product_id')::uuid, x->>'product_name', (x->>'price')::numeric, (x->>'quantity')::int, x->>'color_name', x->>'size_name', nullif(x->>'size_value_id','')::uuid, x->>'sku', x->>'image' FROM jsonb_array_elements(p->'lines') x;
  IF nullif(p->>'loyalty_coupon_id','') IS NOT NULL THEN
    UPDATE public.loyalty_coupons SET status='used', used_order_id=o.id, updated_at=now() WHERE id=(p->>'loyalty_coupon_id')::uuid AND status='available';
    GET DIAGNOSTICS n = ROW_COUNT; IF n = 0 THEN RAISE EXCEPTION 'COUPON_USED'; END IF;
  END IF;
  IF nullif(p->>'discount_coupon_id','') IS NOT NULL THEN
    INSERT INTO public.coupon_redemptions (coupon_id, code, order_id, order_number, order_total, discount_amount, customer_name, customer_phone)
    VALUES ((p->>'discount_coupon_id')::uuid, p->>'coupon_code', o.id, o.order_number, (p->>'total')::numeric, (p->>'discount')::numeric, p->>'customer_name', p->>'phone');
  END IF;
  IF coalesce((p->>'loyalty_active')::boolean,false) AND coalesce((p->>'loyalty_points')::int,0) > 0 AND p->>'loyalty_phone' IS NOT NULL THEN
    INSERT INTO public.loyalty_accounts (phone, customer_name) VALUES (p->>'loyalty_phone', p->>'customer_name') ON CONFLICT (phone) DO UPDATE SET updated_at=now() RETURNING id INTO acct;
    UPDATE public.loyalty_accounts SET pending_points=pending_points+(p->>'loyalty_points')::int WHERE id=acct RETURNING points INTO bal;
    INSERT INTO public.loyalty_transactions (account_id, order_id, order_number, points, type, description) VALUES (acct, o.id, o.order_number, (p->>'loyalty_points')::int, 'pending', 'نقاط طلب');
  END IF;
  RETURN jsonb_build_object('id',o.id,'order_number',o.order_number,'duplicate',false,'points_balance',coalesce(bal,0));
END $$;
REVOKE ALL ON FUNCTION public.place_order_tx(jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.place_order_tx(jsonb) TO service_role;
CREATE OR REPLACE FUNCTION public.orders_commission_sync() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NEW.status IS DISTINCT FROM OLD.status THEN
    IF NEW.status IN ('cancelled','returned') THEN PERFORM public.reverse_influencer_order(NEW.id, 1);
    ELSIF NEW.status IN ('delivered','completed') THEN PERFORM public.settle_influencer_order(NEW.id); END IF;
  END IF;
  RETURN NEW;
END $$;
REVOKE EXECUTE ON FUNCTION public.orders_commission_sync() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER trg_orders_commission_sync AFTER UPDATE OF status ON public.orders FOR EACH ROW EXECUTE FUNCTION public.orders_commission_sync();
CREATE OR REPLACE FUNCTION public.guard_category_commission() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
BEGIN
  IF NEW.commission_percent IS DISTINCT FROM (CASE WHEN TG_OP='UPDATE' THEN OLD.commission_percent ELSE NULL END)
     AND coalesce(auth.role(),'') <> 'service_role' AND NOT public.is_admin(auth.uid()) THEN
    RAISE EXCEPTION 'Only administrators can change commission rates';
  END IF;
  RETURN NEW;
END $$;
REVOKE EXECUTE ON FUNCTION public.guard_category_commission() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER trg_guard_category_commission BEFORE INSERT OR UPDATE ON public.categories FOR EACH ROW EXECUTE FUNCTION public.guard_category_commission();
GRANT SELECT, INSERT, UPDATE, DELETE ON public.admin_audit_log TO authenticated; GRANT ALL ON public.admin_audit_log TO service_role; ALTER TABLE public.admin_audit_log ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Staff read admin_audit_log" ON public.admin_audit_log FOR SELECT TO authenticated USING ((select public.is_staff((select auth.uid()))));
CREATE POLICY "Staff insert admin_audit_log" ON public.admin_audit_log FOR INSERT TO authenticated WITH CHECK ((select public.can_edit((select auth.uid()))));
CREATE POLICY "Staff update admin_audit_log" ON public.admin_audit_log FOR UPDATE TO authenticated USING ((select public.can_edit((select auth.uid())))) WITH CHECK ((select public.can_edit((select auth.uid()))));
CREATE POLICY "Staff delete admin_audit_log" ON public.admin_audit_log FOR DELETE TO authenticated USING ((select public.is_admin((select auth.uid()))));
GRANT SELECT, INSERT, UPDATE, DELETE ON public.affiliate_earnings TO authenticated; GRANT ALL ON public.affiliate_earnings TO service_role; ALTER TABLE public.affiliate_earnings ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Own or staff read affiliate_earnings" ON public.affiliate_earnings FOR SELECT TO authenticated USING ((select public.is_staff((select auth.uid()))) OR influencer_id IN (select id from public.influencers where user_id = (select auth.uid())));
CREATE POLICY "Admins update affiliate_earnings" ON public.affiliate_earnings FOR UPDATE TO authenticated USING ((select public.is_admin((select auth.uid())))) WITH CHECK ((select public.is_admin((select auth.uid()))));
GRANT SELECT, INSERT, UPDATE, DELETE ON public.affiliate_withdrawals TO authenticated; GRANT ALL ON public.affiliate_withdrawals TO service_role; ALTER TABLE public.affiliate_withdrawals ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Own or staff read affiliate_withdrawals" ON public.affiliate_withdrawals FOR SELECT TO authenticated USING ((select public.is_staff((select auth.uid()))) OR influencer_id IN (select id from public.influencers where user_id = (select auth.uid())));
CREATE POLICY "Admins update affiliate_withdrawals" ON public.affiliate_withdrawals FOR UPDATE TO authenticated USING ((select public.is_admin((select auth.uid())))) WITH CHECK ((select public.is_admin((select auth.uid()))));
CREATE TRIGGER banners_updated_at BEFORE UPDATE ON public.banners FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
GRANT SELECT, INSERT, UPDATE, DELETE ON public.banners TO authenticated; GRANT ALL ON public.banners TO service_role; ALTER TABLE public.banners ENABLE ROW LEVEL SECURITY;
GRANT SELECT ON public.banners TO anon;
CREATE POLICY "Anyone reads banners" ON public.banners FOR SELECT TO anon, authenticated USING (true);
CREATE POLICY "Staff insert banners" ON public.banners FOR INSERT TO authenticated WITH CHECK ((select public.can_edit((select auth.uid()))));
CREATE POLICY "Staff update banners" ON public.banners FOR UPDATE TO authenticated USING ((select public.can_edit((select auth.uid())))) WITH CHECK ((select public.can_edit((select auth.uid()))));
CREATE POLICY "Staff delete banners" ON public.banners FOR DELETE TO authenticated USING ((select public.can_edit((select auth.uid()))));
CREATE TRIGGER brands_updated_at BEFORE UPDATE ON public.brands FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
GRANT SELECT, INSERT, UPDATE, DELETE ON public.brands TO authenticated; GRANT ALL ON public.brands TO service_role; ALTER TABLE public.brands ENABLE ROW LEVEL SECURITY;
GRANT SELECT ON public.brands TO anon;
CREATE POLICY "Anyone reads brands" ON public.brands FOR SELECT TO anon, authenticated USING (true);
CREATE POLICY "Staff insert brands" ON public.brands FOR INSERT TO authenticated WITH CHECK ((select public.can_edit((select auth.uid()))));
CREATE POLICY "Staff update brands" ON public.brands FOR UPDATE TO authenticated USING ((select public.can_edit((select auth.uid())))) WITH CHECK ((select public.can_edit((select auth.uid()))));
CREATE POLICY "Staff delete brands" ON public.brands FOR DELETE TO authenticated USING ((select public.can_edit((select auth.uid()))));
CREATE TRIGGER categories_updated_at BEFORE UPDATE ON public.categories FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
GRANT SELECT, INSERT, UPDATE, DELETE ON public.categories TO authenticated; GRANT ALL ON public.categories TO service_role; ALTER TABLE public.categories ENABLE ROW LEVEL SECURITY;
GRANT SELECT ON public.categories TO anon;
CREATE POLICY "Anyone reads categories" ON public.categories FOR SELECT TO anon, authenticated USING (true);
CREATE POLICY "Staff insert categories" ON public.categories FOR INSERT TO authenticated WITH CHECK ((select public.can_edit((select auth.uid()))));
CREATE POLICY "Staff update categories" ON public.categories FOR UPDATE TO authenticated USING ((select public.can_edit((select auth.uid())))) WITH CHECK ((select public.can_edit((select auth.uid()))));
CREATE POLICY "Staff delete categories" ON public.categories FOR DELETE TO authenticated USING ((select public.can_edit((select auth.uid()))));
GRANT SELECT, INSERT, UPDATE, DELETE ON public.coupon_redemptions TO authenticated; GRANT ALL ON public.coupon_redemptions TO service_role; ALTER TABLE public.coupon_redemptions ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Staff read coupon_redemptions" ON public.coupon_redemptions FOR SELECT TO authenticated USING ((select public.is_staff((select auth.uid()))));
CREATE POLICY "Staff insert coupon_redemptions" ON public.coupon_redemptions FOR INSERT TO authenticated WITH CHECK ((select public.can_edit((select auth.uid()))));
CREATE POLICY "Staff update coupon_redemptions" ON public.coupon_redemptions FOR UPDATE TO authenticated USING ((select public.can_edit((select auth.uid())))) WITH CHECK ((select public.can_edit((select auth.uid()))));
CREATE POLICY "Staff delete coupon_redemptions" ON public.coupon_redemptions FOR DELETE TO authenticated USING ((select public.is_admin((select auth.uid()))));
CREATE TRIGGER currencies_updated_at BEFORE UPDATE ON public.currencies FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
GRANT SELECT, INSERT, UPDATE, DELETE ON public.currencies TO authenticated; GRANT ALL ON public.currencies TO service_role; ALTER TABLE public.currencies ENABLE ROW LEVEL SECURITY;
GRANT SELECT ON public.currencies TO anon;
CREATE POLICY "Anyone reads currencies" ON public.currencies FOR SELECT TO anon, authenticated USING (true);
CREATE POLICY "Staff insert currencies" ON public.currencies FOR INSERT TO authenticated WITH CHECK ((select public.is_admin((select auth.uid()))));
CREATE POLICY "Staff update currencies" ON public.currencies FOR UPDATE TO authenticated USING ((select public.is_admin((select auth.uid())))) WITH CHECK ((select public.is_admin((select auth.uid()))));
CREATE POLICY "Staff delete currencies" ON public.currencies FOR DELETE TO authenticated USING ((select public.is_admin((select auth.uid()))));
CREATE TRIGGER delivery_zones_updated_at BEFORE UPDATE ON public.delivery_zones FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
GRANT SELECT, INSERT, UPDATE, DELETE ON public.delivery_zones TO authenticated; GRANT ALL ON public.delivery_zones TO service_role; ALTER TABLE public.delivery_zones ENABLE ROW LEVEL SECURITY;
GRANT SELECT ON public.delivery_zones TO anon;
CREATE POLICY "Anyone reads delivery_zones" ON public.delivery_zones FOR SELECT TO anon, authenticated USING (true);
CREATE POLICY "Staff insert delivery_zones" ON public.delivery_zones FOR INSERT TO authenticated WITH CHECK ((select public.can_edit((select auth.uid()))));
CREATE POLICY "Staff update delivery_zones" ON public.delivery_zones FOR UPDATE TO authenticated USING ((select public.can_edit((select auth.uid())))) WITH CHECK ((select public.can_edit((select auth.uid()))));
CREATE POLICY "Staff delete delivery_zones" ON public.delivery_zones FOR DELETE TO authenticated USING ((select public.can_edit((select auth.uid()))));
GRANT SELECT, INSERT, UPDATE, DELETE ON public.developer_commissions TO authenticated; GRANT ALL ON public.developer_commissions TO service_role; ALTER TABLE public.developer_commissions ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Staff read developer_commissions" ON public.developer_commissions FOR SELECT TO authenticated USING ((select public.is_staff((select auth.uid()))));
CREATE POLICY "Staff insert developer_commissions" ON public.developer_commissions FOR INSERT TO authenticated WITH CHECK ((select public.can_edit((select auth.uid()))));
CREATE POLICY "Staff update developer_commissions" ON public.developer_commissions FOR UPDATE TO authenticated USING ((select public.can_edit((select auth.uid())))) WITH CHECK ((select public.can_edit((select auth.uid()))));
CREATE POLICY "Staff delete developer_commissions" ON public.developer_commissions FOR DELETE TO authenticated USING ((select public.is_admin((select auth.uid()))));
CREATE TRIGGER discount_coupons_updated_at BEFORE UPDATE ON public.discount_coupons FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
GRANT SELECT, INSERT, UPDATE, DELETE ON public.discount_coupons TO authenticated; GRANT ALL ON public.discount_coupons TO service_role; ALTER TABLE public.discount_coupons ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Staff read discount_coupons" ON public.discount_coupons FOR SELECT TO authenticated USING ((select public.is_staff((select auth.uid()))));
CREATE POLICY "Staff insert discount_coupons" ON public.discount_coupons FOR INSERT TO authenticated WITH CHECK ((select public.can_edit((select auth.uid()))));
CREATE POLICY "Staff update discount_coupons" ON public.discount_coupons FOR UPDATE TO authenticated USING ((select public.can_edit((select auth.uid())))) WITH CHECK ((select public.can_edit((select auth.uid()))));
CREATE POLICY "Staff delete discount_coupons" ON public.discount_coupons FOR DELETE TO authenticated USING ((select public.is_admin((select auth.uid()))));
CREATE TRIGGER influencers_updated_at BEFORE UPDATE ON public.influencers FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
GRANT SELECT, INSERT, UPDATE, DELETE ON public.influencers TO authenticated; GRANT ALL ON public.influencers TO service_role; ALTER TABLE public.influencers ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Own or staff read influencer" ON public.influencers FOR SELECT TO authenticated USING (user_id = (select auth.uid()) OR (select public.is_staff((select auth.uid()))));
CREATE POLICY "Staff insert influencers" ON public.influencers FOR INSERT TO authenticated WITH CHECK ((select public.is_admin((select auth.uid()))));
CREATE POLICY "Staff update influencers" ON public.influencers FOR UPDATE TO authenticated USING ((select public.is_admin((select auth.uid())))) WITH CHECK ((select public.is_admin((select auth.uid()))));
CREATE POLICY "Staff delete influencers" ON public.influencers FOR DELETE TO authenticated USING ((select public.is_admin((select auth.uid()))));
CREATE TRIGGER invoices_updated_at BEFORE UPDATE ON public.invoices FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
GRANT SELECT, INSERT, UPDATE, DELETE ON public.invoices TO authenticated; GRANT ALL ON public.invoices TO service_role; ALTER TABLE public.invoices ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Staff read invoices" ON public.invoices FOR SELECT TO authenticated USING ((select public.is_staff((select auth.uid()))));
CREATE POLICY "Staff insert invoices" ON public.invoices FOR INSERT TO authenticated WITH CHECK ((select public.can_edit((select auth.uid()))));
CREATE POLICY "Staff update invoices" ON public.invoices FOR UPDATE TO authenticated USING ((select public.can_edit((select auth.uid())))) WITH CHECK ((select public.can_edit((select auth.uid()))));
CREATE POLICY "Staff delete invoices" ON public.invoices FOR DELETE TO authenticated USING ((select public.is_admin((select auth.uid()))));
CREATE TRIGGER loyalty_accounts_updated_at BEFORE UPDATE ON public.loyalty_accounts FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
GRANT SELECT, INSERT, UPDATE, DELETE ON public.loyalty_accounts TO authenticated; GRANT ALL ON public.loyalty_accounts TO service_role; ALTER TABLE public.loyalty_accounts ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Staff read loyalty_accounts" ON public.loyalty_accounts FOR SELECT TO authenticated USING ((select public.is_staff((select auth.uid()))));
CREATE POLICY "Staff insert loyalty_accounts" ON public.loyalty_accounts FOR INSERT TO authenticated WITH CHECK ((select public.can_edit((select auth.uid()))));
CREATE POLICY "Staff update loyalty_accounts" ON public.loyalty_accounts FOR UPDATE TO authenticated USING ((select public.can_edit((select auth.uid())))) WITH CHECK ((select public.can_edit((select auth.uid()))));
CREATE POLICY "Staff delete loyalty_accounts" ON public.loyalty_accounts FOR DELETE TO authenticated USING ((select public.is_admin((select auth.uid()))));
GRANT SELECT, INSERT, UPDATE, DELETE ON public.loyalty_checkins TO authenticated; GRANT ALL ON public.loyalty_checkins TO service_role; ALTER TABLE public.loyalty_checkins ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Staff read loyalty_checkins" ON public.loyalty_checkins FOR SELECT TO authenticated USING ((select public.is_staff((select auth.uid()))));
CREATE POLICY "Staff insert loyalty_checkins" ON public.loyalty_checkins FOR INSERT TO authenticated WITH CHECK ((select public.can_edit((select auth.uid()))));
CREATE POLICY "Staff update loyalty_checkins" ON public.loyalty_checkins FOR UPDATE TO authenticated USING ((select public.can_edit((select auth.uid())))) WITH CHECK ((select public.can_edit((select auth.uid()))));
CREATE POLICY "Staff delete loyalty_checkins" ON public.loyalty_checkins FOR DELETE TO authenticated USING ((select public.is_admin((select auth.uid()))));
CREATE TRIGGER loyalty_coupons_updated_at BEFORE UPDATE ON public.loyalty_coupons FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
GRANT SELECT, INSERT, UPDATE, DELETE ON public.loyalty_coupons TO authenticated; GRANT ALL ON public.loyalty_coupons TO service_role; ALTER TABLE public.loyalty_coupons ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Staff read loyalty_coupons" ON public.loyalty_coupons FOR SELECT TO authenticated USING ((select public.is_staff((select auth.uid()))));
CREATE POLICY "Staff insert loyalty_coupons" ON public.loyalty_coupons FOR INSERT TO authenticated WITH CHECK ((select public.can_edit((select auth.uid()))));
CREATE POLICY "Staff update loyalty_coupons" ON public.loyalty_coupons FOR UPDATE TO authenticated USING ((select public.can_edit((select auth.uid())))) WITH CHECK ((select public.can_edit((select auth.uid()))));
CREATE POLICY "Staff delete loyalty_coupons" ON public.loyalty_coupons FOR DELETE TO authenticated USING ((select public.is_admin((select auth.uid()))));
CREATE TRIGGER loyalty_rewards_updated_at BEFORE UPDATE ON public.loyalty_rewards FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
GRANT SELECT, INSERT, UPDATE, DELETE ON public.loyalty_rewards TO authenticated; GRANT ALL ON public.loyalty_rewards TO service_role; ALTER TABLE public.loyalty_rewards ENABLE ROW LEVEL SECURITY;
GRANT SELECT ON public.loyalty_rewards TO anon;
CREATE POLICY "Anyone reads loyalty_rewards" ON public.loyalty_rewards FOR SELECT TO anon, authenticated USING (true);
CREATE POLICY "Staff insert loyalty_rewards" ON public.loyalty_rewards FOR INSERT TO authenticated WITH CHECK ((select public.can_edit((select auth.uid()))));
CREATE POLICY "Staff update loyalty_rewards" ON public.loyalty_rewards FOR UPDATE TO authenticated USING ((select public.can_edit((select auth.uid())))) WITH CHECK ((select public.can_edit((select auth.uid()))));
CREATE POLICY "Staff delete loyalty_rewards" ON public.loyalty_rewards FOR DELETE TO authenticated USING ((select public.can_edit((select auth.uid()))));
CREATE TRIGGER loyalty_settings_updated_at BEFORE UPDATE ON public.loyalty_settings FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
GRANT SELECT, INSERT, UPDATE, DELETE ON public.loyalty_settings TO authenticated; GRANT ALL ON public.loyalty_settings TO service_role; ALTER TABLE public.loyalty_settings ENABLE ROW LEVEL SECURITY;
GRANT SELECT ON public.loyalty_settings TO anon;
CREATE POLICY "Anyone reads loyalty_settings" ON public.loyalty_settings FOR SELECT TO anon, authenticated USING (true);
CREATE POLICY "Staff insert loyalty_settings" ON public.loyalty_settings FOR INSERT TO authenticated WITH CHECK ((select public.is_admin((select auth.uid()))));
CREATE POLICY "Staff update loyalty_settings" ON public.loyalty_settings FOR UPDATE TO authenticated USING ((select public.is_admin((select auth.uid())))) WITH CHECK ((select public.is_admin((select auth.uid()))));
CREATE POLICY "Staff delete loyalty_settings" ON public.loyalty_settings FOR DELETE TO authenticated USING ((select public.is_admin((select auth.uid()))));
GRANT SELECT, INSERT, UPDATE, DELETE ON public.loyalty_transactions TO authenticated; GRANT ALL ON public.loyalty_transactions TO service_role; ALTER TABLE public.loyalty_transactions ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Staff read loyalty_transactions" ON public.loyalty_transactions FOR SELECT TO authenticated USING ((select public.is_staff((select auth.uid()))));
CREATE POLICY "Staff insert loyalty_transactions" ON public.loyalty_transactions FOR INSERT TO authenticated WITH CHECK ((select public.can_edit((select auth.uid()))));
CREATE POLICY "Staff update loyalty_transactions" ON public.loyalty_transactions FOR UPDATE TO authenticated USING ((select public.can_edit((select auth.uid())))) WITH CHECK ((select public.can_edit((select auth.uid()))));
CREATE POLICY "Staff delete loyalty_transactions" ON public.loyalty_transactions FOR DELETE TO authenticated USING ((select public.is_admin((select auth.uid()))));
GRANT SELECT, INSERT, UPDATE, DELETE ON public.order_items TO authenticated; GRANT ALL ON public.order_items TO service_role; ALTER TABLE public.order_items ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Own or staff read items" ON public.order_items FOR SELECT TO authenticated USING ((select public.is_staff((select auth.uid()))) OR order_id IN (select id from public.orders where user_id = (select auth.uid())));
CREATE POLICY "Staff update items" ON public.order_items FOR UPDATE TO authenticated USING ((select public.can_edit((select auth.uid())))) WITH CHECK ((select public.can_edit((select auth.uid()))));
CREATE POLICY "Admins delete items" ON public.order_items FOR DELETE TO authenticated USING ((select public.is_admin((select auth.uid()))));
CREATE TRIGGER orders_updated_at BEFORE UPDATE ON public.orders FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
GRANT SELECT, INSERT, UPDATE, DELETE ON public.orders TO authenticated; GRANT ALL ON public.orders TO service_role; ALTER TABLE public.orders ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Own or staff read orders" ON public.orders FOR SELECT TO authenticated USING (user_id = (select auth.uid()) OR (select public.is_staff((select auth.uid()))));
CREATE POLICY "Staff update orders" ON public.orders FOR UPDATE TO authenticated USING ((select public.can_edit((select auth.uid())))) WITH CHECK ((select public.can_edit((select auth.uid()))));
CREATE POLICY "Admins delete orders" ON public.orders FOR DELETE TO authenticated USING ((select public.is_admin((select auth.uid()))));
GRANT SELECT, INSERT, UPDATE, DELETE ON public.page_views TO authenticated; GRANT ALL ON public.page_views TO service_role; ALTER TABLE public.page_views ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Staff read page_views" ON public.page_views FOR SELECT TO authenticated USING ((select public.is_staff((select auth.uid()))));
CREATE POLICY "Staff insert page_views" ON public.page_views FOR INSERT TO authenticated WITH CHECK ((select public.can_edit((select auth.uid()))));
CREATE POLICY "Staff update page_views" ON public.page_views FOR UPDATE TO authenticated USING ((select public.can_edit((select auth.uid())))) WITH CHECK ((select public.can_edit((select auth.uid()))));
CREATE POLICY "Staff delete page_views" ON public.page_views FOR DELETE TO authenticated USING ((select public.is_admin((select auth.uid()))));
CREATE TRIGGER payment_methods_updated_at BEFORE UPDATE ON public.payment_methods FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
GRANT SELECT, INSERT, UPDATE, DELETE ON public.payment_methods TO authenticated; GRANT ALL ON public.payment_methods TO service_role; ALTER TABLE public.payment_methods ENABLE ROW LEVEL SECURITY;
GRANT SELECT ON public.payment_methods TO anon;
CREATE POLICY "Anyone reads payment_methods" ON public.payment_methods FOR SELECT TO anon, authenticated USING (true);
CREATE POLICY "Staff insert payment_methods" ON public.payment_methods FOR INSERT TO authenticated WITH CHECK ((select public.is_admin((select auth.uid()))));
CREATE POLICY "Staff update payment_methods" ON public.payment_methods FOR UPDATE TO authenticated USING ((select public.is_admin((select auth.uid())))) WITH CHECK ((select public.is_admin((select auth.uid()))));
CREATE POLICY "Staff delete payment_methods" ON public.payment_methods FOR DELETE TO authenticated USING ((select public.is_admin((select auth.uid()))));
GRANT SELECT, INSERT, UPDATE, DELETE ON public.permissions TO authenticated; GRANT ALL ON public.permissions TO service_role; ALTER TABLE public.permissions ENABLE ROW LEVEL SECURITY;
GRANT SELECT ON public.permissions TO anon;
CREATE POLICY "Anyone reads permissions" ON public.permissions FOR SELECT TO anon, authenticated USING (true);
CREATE POLICY "Staff insert permissions" ON public.permissions FOR INSERT TO authenticated WITH CHECK ((select public.is_admin((select auth.uid()))));
CREATE POLICY "Staff update permissions" ON public.permissions FOR UPDATE TO authenticated USING ((select public.is_admin((select auth.uid())))) WITH CHECK ((select public.is_admin((select auth.uid()))));
CREATE POLICY "Staff delete permissions" ON public.permissions FOR DELETE TO authenticated USING ((select public.is_admin((select auth.uid()))));
GRANT SELECT, INSERT, UPDATE, DELETE ON public.product_categories TO authenticated; GRANT ALL ON public.product_categories TO service_role; ALTER TABLE public.product_categories ENABLE ROW LEVEL SECURITY;
GRANT SELECT ON public.product_categories TO anon;
CREATE POLICY "Anyone reads product_categories" ON public.product_categories FOR SELECT TO anon, authenticated USING (true);
CREATE POLICY "Staff insert product_categories" ON public.product_categories FOR INSERT TO authenticated WITH CHECK ((select public.can_edit((select auth.uid()))));
CREATE POLICY "Staff update product_categories" ON public.product_categories FOR UPDATE TO authenticated USING ((select public.can_edit((select auth.uid())))) WITH CHECK ((select public.can_edit((select auth.uid()))));
CREATE POLICY "Staff delete product_categories" ON public.product_categories FOR DELETE TO authenticated USING ((select public.can_edit((select auth.uid()))));
CREATE TRIGGER product_colors_updated_at BEFORE UPDATE ON public.product_colors FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
GRANT SELECT, INSERT, UPDATE, DELETE ON public.product_colors TO authenticated; GRANT ALL ON public.product_colors TO service_role; ALTER TABLE public.product_colors ENABLE ROW LEVEL SECURITY;
GRANT SELECT ON public.product_colors TO anon;
CREATE POLICY "Anyone reads product_colors" ON public.product_colors FOR SELECT TO anon, authenticated USING (true);
CREATE POLICY "Staff insert product_colors" ON public.product_colors FOR INSERT TO authenticated WITH CHECK ((select public.can_edit((select auth.uid()))));
CREATE POLICY "Staff update product_colors" ON public.product_colors FOR UPDATE TO authenticated USING ((select public.can_edit((select auth.uid())))) WITH CHECK ((select public.can_edit((select auth.uid()))));
CREATE POLICY "Staff delete product_colors" ON public.product_colors FOR DELETE TO authenticated USING ((select public.can_edit((select auth.uid()))));
CREATE TRIGGER product_option_values_updated_at BEFORE UPDATE ON public.product_option_values FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
GRANT SELECT, INSERT, UPDATE, DELETE ON public.product_option_values TO authenticated; GRANT ALL ON public.product_option_values TO service_role; ALTER TABLE public.product_option_values ENABLE ROW LEVEL SECURITY;
GRANT SELECT ON public.product_option_values TO anon;
CREATE POLICY "Anyone reads product_option_values" ON public.product_option_values FOR SELECT TO anon, authenticated USING (true);
CREATE POLICY "Staff insert product_option_values" ON public.product_option_values FOR INSERT TO authenticated WITH CHECK ((select public.can_edit((select auth.uid()))));
CREATE POLICY "Staff update product_option_values" ON public.product_option_values FOR UPDATE TO authenticated USING ((select public.can_edit((select auth.uid())))) WITH CHECK ((select public.can_edit((select auth.uid()))));
CREATE POLICY "Staff delete product_option_values" ON public.product_option_values FOR DELETE TO authenticated USING ((select public.can_edit((select auth.uid()))));
CREATE TRIGGER product_options_updated_at BEFORE UPDATE ON public.product_options FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
GRANT SELECT, INSERT, UPDATE, DELETE ON public.product_options TO authenticated; GRANT ALL ON public.product_options TO service_role; ALTER TABLE public.product_options ENABLE ROW LEVEL SECURITY;
GRANT SELECT ON public.product_options TO anon;
CREATE POLICY "Anyone reads product_options" ON public.product_options FOR SELECT TO anon, authenticated USING (true);
CREATE POLICY "Staff insert product_options" ON public.product_options FOR INSERT TO authenticated WITH CHECK ((select public.can_edit((select auth.uid()))));
CREATE POLICY "Staff update product_options" ON public.product_options FOR UPDATE TO authenticated USING ((select public.can_edit((select auth.uid())))) WITH CHECK ((select public.can_edit((select auth.uid()))));
CREATE POLICY "Staff delete product_options" ON public.product_options FOR DELETE TO authenticated USING ((select public.can_edit((select auth.uid()))));
CREATE TRIGGER product_prices_updated_at BEFORE UPDATE ON public.product_prices FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
GRANT SELECT, INSERT, UPDATE, DELETE ON public.product_prices TO authenticated; GRANT ALL ON public.product_prices TO service_role; ALTER TABLE public.product_prices ENABLE ROW LEVEL SECURITY;
GRANT SELECT ON public.product_prices TO anon;
CREATE POLICY "Anyone reads product_prices" ON public.product_prices FOR SELECT TO anon, authenticated USING (true);
CREATE POLICY "Staff insert product_prices" ON public.product_prices FOR INSERT TO authenticated WITH CHECK ((select public.can_edit((select auth.uid()))));
CREATE POLICY "Staff update product_prices" ON public.product_prices FOR UPDATE TO authenticated USING ((select public.can_edit((select auth.uid())))) WITH CHECK ((select public.can_edit((select auth.uid()))));
CREATE POLICY "Staff delete product_prices" ON public.product_prices FOR DELETE TO authenticated USING ((select public.can_edit((select auth.uid()))));
CREATE TRIGGER product_reviews_updated_at BEFORE UPDATE ON public.product_reviews FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
GRANT SELECT, INSERT, UPDATE, DELETE ON public.product_reviews TO authenticated; GRANT ALL ON public.product_reviews TO service_role; ALTER TABLE public.product_reviews ENABLE ROW LEVEL SECURITY;
GRANT SELECT ON public.product_reviews TO anon;
CREATE POLICY "Anyone reads approved reviews" ON public.product_reviews FOR SELECT TO anon USING (is_approved);
CREATE POLICY "Read approved or own reviews" ON public.product_reviews FOR SELECT TO authenticated USING (is_approved OR user_id = (select auth.uid()) OR (select public.is_staff((select auth.uid()))));
CREATE POLICY "Signed in write review" ON public.product_reviews FOR INSERT TO authenticated WITH CHECK (user_id = (select auth.uid()) AND is_approved = false);
CREATE POLICY "Own or staff update review" ON public.product_reviews FOR UPDATE TO authenticated USING (user_id = (select auth.uid()) OR (select public.can_edit((select auth.uid())))) WITH CHECK ((select public.can_edit((select auth.uid()))) OR (user_id = (select auth.uid()) AND is_approved = false));
CREATE POLICY "Own or staff delete review" ON public.product_reviews FOR DELETE TO authenticated USING (user_id = (select auth.uid()) OR (select public.can_edit((select auth.uid()))));
CREATE TRIGGER products_updated_at BEFORE UPDATE ON public.products FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
GRANT SELECT, INSERT, UPDATE, DELETE ON public.products TO authenticated; GRANT ALL ON public.products TO service_role; ALTER TABLE public.products ENABLE ROW LEVEL SECURITY;
GRANT SELECT (id,brand_id,category_id,created_at,description,discount_price,images,ingredients,is_bestseller,is_featured,name,price,sku,slug,status,stock,updated_at,usage_instructions) ON public.products TO anon;
CREATE POLICY "Anyone reads products" ON public.products FOR SELECT TO anon, authenticated USING (true);
CREATE POLICY "Staff insert products" ON public.products FOR INSERT TO authenticated WITH CHECK ((select public.can_edit((select auth.uid()))));
CREATE POLICY "Staff update products" ON public.products FOR UPDATE TO authenticated USING ((select public.can_edit((select auth.uid())))) WITH CHECK ((select public.can_edit((select auth.uid()))));
CREATE POLICY "Staff delete products" ON public.products FOR DELETE TO authenticated USING ((select public.can_edit((select auth.uid()))));
CREATE TRIGGER profiles_updated_at BEFORE UPDATE ON public.profiles FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
GRANT SELECT, INSERT, UPDATE, DELETE ON public.profiles TO authenticated; GRANT ALL ON public.profiles TO service_role; ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Own or staff read profile" ON public.profiles FOR SELECT TO authenticated USING (id = (select auth.uid()) OR (select public.is_staff((select auth.uid()))));
CREATE POLICY "Own profile insert" ON public.profiles FOR INSERT TO authenticated WITH CHECK (id = (select auth.uid()));
CREATE POLICY "Own profile update" ON public.profiles FOR UPDATE TO authenticated USING (id = (select auth.uid()) OR (select public.is_admin((select auth.uid())))) WITH CHECK (id = (select auth.uid()) OR (select public.is_admin((select auth.uid()))));
GRANT SELECT, INSERT, UPDATE, DELETE ON public.role_permissions TO authenticated; GRANT ALL ON public.role_permissions TO service_role; ALTER TABLE public.role_permissions ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Staff read role_permissions" ON public.role_permissions FOR SELECT TO authenticated USING ((select public.is_staff((select auth.uid()))));
CREATE POLICY "Staff insert role_permissions" ON public.role_permissions FOR INSERT TO authenticated WITH CHECK ((select public.can_edit((select auth.uid()))));
CREATE POLICY "Staff update role_permissions" ON public.role_permissions FOR UPDATE TO authenticated USING ((select public.can_edit((select auth.uid())))) WITH CHECK ((select public.can_edit((select auth.uid()))));
CREATE POLICY "Staff delete role_permissions" ON public.role_permissions FOR DELETE TO authenticated USING ((select public.is_admin((select auth.uid()))));
CREATE TRIGGER site_settings_updated_at BEFORE UPDATE ON public.site_settings FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
GRANT SELECT, INSERT, UPDATE, DELETE ON public.site_settings TO authenticated; GRANT ALL ON public.site_settings TO service_role; ALTER TABLE public.site_settings ENABLE ROW LEVEL SECURITY;
GRANT SELECT ON public.site_settings TO anon;
CREATE POLICY "Anyone reads public settings" ON public.site_settings FOR SELECT TO anon USING ("group" NOT IN ('meta','backup','internal','notifications','secrets') AND key NOT ILIKE '%token%' AND key NOT ILIKE '%secret%');
CREATE POLICY "Read public settings or staff" ON public.site_settings FOR SELECT TO authenticated USING (("group" NOT IN ('meta','backup','internal','notifications','secrets') AND key NOT ILIKE '%token%' AND key NOT ILIKE '%secret%') OR (select public.is_staff((select auth.uid()))));
CREATE POLICY "Staff insert site_settings" ON public.site_settings FOR INSERT TO authenticated WITH CHECK ((select public.can_edit((select auth.uid()))));
CREATE POLICY "Staff update site_settings" ON public.site_settings FOR UPDATE TO authenticated USING ((select public.can_edit((select auth.uid())))) WITH CHECK ((select public.can_edit((select auth.uid()))));
CREATE POLICY "Staff delete site_settings" ON public.site_settings FOR DELETE TO authenticated USING ((select public.is_admin((select auth.uid()))));
CREATE TRIGGER store_settings_updated_at BEFORE UPDATE ON public.store_settings FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
GRANT SELECT, INSERT, UPDATE, DELETE ON public.store_settings TO authenticated; GRANT ALL ON public.store_settings TO service_role; ALTER TABLE public.store_settings ENABLE ROW LEVEL SECURITY;
GRANT SELECT ON public.store_settings TO anon;
CREATE POLICY "Anyone reads store_settings" ON public.store_settings FOR SELECT TO anon, authenticated USING (true);
CREATE POLICY "Staff insert store_settings" ON public.store_settings FOR INSERT TO authenticated WITH CHECK ((select public.is_admin((select auth.uid()))));
CREATE POLICY "Staff update store_settings" ON public.store_settings FOR UPDATE TO authenticated USING ((select public.is_admin((select auth.uid())))) WITH CHECK ((select public.is_admin((select auth.uid()))));
CREATE POLICY "Staff delete store_settings" ON public.store_settings FOR DELETE TO authenticated USING ((select public.is_admin((select auth.uid()))));
GRANT SELECT, INSERT, UPDATE, DELETE ON public.testimonials TO authenticated; GRANT ALL ON public.testimonials TO service_role; ALTER TABLE public.testimonials ENABLE ROW LEVEL SECURITY;
GRANT SELECT ON public.testimonials TO anon;
CREATE POLICY "Anyone reads testimonials" ON public.testimonials FOR SELECT TO anon, authenticated USING (true);
CREATE POLICY "Staff insert testimonials" ON public.testimonials FOR INSERT TO authenticated WITH CHECK ((select public.can_edit((select auth.uid()))));
CREATE POLICY "Staff update testimonials" ON public.testimonials FOR UPDATE TO authenticated USING ((select public.can_edit((select auth.uid())))) WITH CHECK ((select public.can_edit((select auth.uid()))));
CREATE POLICY "Staff delete testimonials" ON public.testimonials FOR DELETE TO authenticated USING ((select public.can_edit((select auth.uid()))));
CREATE TRIGGER themes_updated_at BEFORE UPDATE ON public.themes FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
GRANT SELECT, INSERT, UPDATE, DELETE ON public.themes TO authenticated; GRANT ALL ON public.themes TO service_role; ALTER TABLE public.themes ENABLE ROW LEVEL SECURITY;
GRANT SELECT ON public.themes TO anon;
CREATE POLICY "Anyone reads themes" ON public.themes FOR SELECT TO anon, authenticated USING (true);
CREATE POLICY "Staff insert themes" ON public.themes FOR INSERT TO authenticated WITH CHECK ((select public.can_edit((select auth.uid()))));
CREATE POLICY "Staff update themes" ON public.themes FOR UPDATE TO authenticated USING ((select public.can_edit((select auth.uid())))) WITH CHECK ((select public.can_edit((select auth.uid()))));
CREATE POLICY "Staff delete themes" ON public.themes FOR DELETE TO authenticated USING ((select public.can_edit((select auth.uid()))));
GRANT SELECT, INSERT, UPDATE, DELETE ON public.user_roles TO authenticated; GRANT ALL ON public.user_roles TO service_role; ALTER TABLE public.user_roles ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Own or admin read roles" ON public.user_roles FOR SELECT TO authenticated USING (user_id = (select auth.uid()) OR (select public.is_admin((select auth.uid()))));
CREATE POLICY "Super admins add roles" ON public.user_roles FOR INSERT TO authenticated WITH CHECK ((select public.has_role((select auth.uid()),'super_admin')));
CREATE POLICY "Super admins remove roles" ON public.user_roles FOR DELETE TO authenticated USING ((select public.has_role((select auth.uid()),'super_admin')));
GRANT SELECT, INSERT, UPDATE, DELETE ON public.whatsapp_messages TO authenticated; GRANT ALL ON public.whatsapp_messages TO service_role; ALTER TABLE public.whatsapp_messages ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Staff read whatsapp_messages" ON public.whatsapp_messages FOR SELECT TO authenticated USING ((select public.is_staff((select auth.uid()))));
CREATE POLICY "Staff insert whatsapp_messages" ON public.whatsapp_messages FOR INSERT TO authenticated WITH CHECK ((select public.can_edit((select auth.uid()))));
CREATE POLICY "Staff update whatsapp_messages" ON public.whatsapp_messages FOR UPDATE TO authenticated USING ((select public.can_edit((select auth.uid())))) WITH CHECK ((select public.can_edit((select auth.uid()))));
CREATE POLICY "Staff delete whatsapp_messages" ON public.whatsapp_messages FOR DELETE TO authenticated USING ((select public.is_admin((select auth.uid()))));
CREATE TABLE public.whatsapp_outbound_attempts (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), phone text NOT NULL, body text NOT NULL, provider text NOT NULL DEFAULT 'connector', provider_message_id text UNIQUE, state text NOT NULL DEFAULT 'pending', error jsonb, created_at timestamptz NOT NULL DEFAULT now());
GRANT SELECT ON public.whatsapp_outbound_attempts TO authenticated;
GRANT ALL ON public.whatsapp_outbound_attempts TO service_role;
ALTER TABLE public.whatsapp_outbound_attempts ENABLE ROW LEVEL SECURITY;
CREATE POLICY whatsapp_outbound_staff_read ON public.whatsapp_outbound_attempts FOR SELECT TO authenticated USING (public.is_staff(auth.uid()));
CREATE TABLE public.whatsapp_webhook_events (delivery_id text PRIMARY KEY, event text NOT NULL, payload jsonb NOT NULL, received_at timestamptz NOT NULL DEFAULT now(), processed_at timestamptz, processing_error text, retry_at timestamptz NOT NULL DEFAULT now());
GRANT SELECT ON public.whatsapp_webhook_events TO authenticated;
GRANT ALL ON public.whatsapp_webhook_events TO service_role;
ALTER TABLE public.whatsapp_webhook_events ENABLE ROW LEVEL SECURITY;
CREATE POLICY whatsapp_events_staff_read ON public.whatsapp_webhook_events FOR SELECT TO authenticated USING (public.is_staff(auth.uid()));
CREATE INDEX whatsapp_events_pending ON public.whatsapp_webhook_events (retry_at) WHERE processed_at IS NULL;
CREATE TABLE public.whatsapp_message_statuses (delivery_id text NOT NULL REFERENCES public.whatsapp_webhook_events(delivery_id), message_id text NOT NULL, status text NOT NULL, provider_timestamp timestamptz, errors jsonb, PRIMARY KEY (delivery_id, message_id, status));
GRANT SELECT ON public.whatsapp_message_statuses TO authenticated;
GRANT ALL ON public.whatsapp_message_statuses TO service_role;
ALTER TABLE public.whatsapp_message_statuses ENABLE ROW LEVEL SECURITY;
CREATE POLICY whatsapp_status_staff_read ON public.whatsapp_message_statuses FOR SELECT TO authenticated USING (public.is_staff(auth.uid()));
CREATE INDEX whatsapp_status_message_id ON public.whatsapp_message_statuses(message_id);
CREATE OR REPLACE FUNCTION public.whatsapp_reconcile_message(_message_id text) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE latest_status text;
BEGIN
 SELECT status INTO latest_status FROM public.whatsapp_message_statuses WHERE message_id=_message_id ORDER BY COALESCE(provider_timestamp,'epoch'::timestamptz) DESC, CASE status WHEN 'read' THEN 4 WHEN 'delivered' THEN 3 WHEN 'failed' THEN 2 WHEN 'sent' THEN 1 ELSE 0 END DESC LIMIT 1;
 UPDATE public.whatsapp_outbound_attempts a SET state=CASE WHEN a.state='read' THEN 'read' WHEN a.state='delivered' AND latest_status IN ('sent','accepted') THEN a.state ELSE COALESCE(latest_status,a.state) END WHERE a.provider_message_id=_message_id;
END $$;
REVOKE ALL ON FUNCTION public.whatsapp_reconcile_message(text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.whatsapp_reconcile_message(text) TO service_role;
CREATE FUNCTION public.whatsapp_process_event(_delivery_id text) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE r public.whatsapp_webhook_events%ROWTYPE; v jsonb; s jsonb; msg_id text; stamp timestamptz;
BEGIN
 SELECT * INTO r FROM public.whatsapp_webhook_events WHERE delivery_id=_delivery_id FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Missing delivery'; END IF;
 IF r.processed_at IS NOT NULL THEN RETURN true; END IF;
 v:=r.payload->'entry'->0->'changes'->0->'value';
 FOR s IN SELECT value FROM jsonb_array_elements(COALESCE(v->'statuses','[]'::jsonb)) LOOP
  msg_id:=s->>'id';
  IF msg_id IS NULL OR s->>'status' IS NULL THEN RAISE EXCEPTION 'Missing status identity'; END IF;
  stamp:=CASE WHEN s->>'timestamp' ~ '^\d+$' THEN to_timestamp((s->>'timestamp')::double precision) ELSE NULL END;
  INSERT INTO public.whatsapp_message_statuses(delivery_id,message_id,status,provider_timestamp,errors) VALUES (_delivery_id,msg_id,s->>'status',stamp,s->'errors') ON CONFLICT(delivery_id,message_id,status) DO UPDATE SET provider_timestamp=COALESCE(whatsapp_message_statuses.provider_timestamp,excluded.provider_timestamp),errors=COALESCE(excluded.errors,whatsapp_message_statuses.errors);
  PERFORM public.whatsapp_reconcile_message(msg_id);
 END LOOP;
 UPDATE public.whatsapp_webhook_events SET processed_at=now(),processing_error=NULL WHERE delivery_id=_delivery_id;
 RETURN true;
EXCEPTION WHEN OTHERS THEN
 UPDATE public.whatsapp_webhook_events SET processing_error=SQLERRM,retry_at=now()+interval '5 minutes' WHERE delivery_id=_delivery_id;
 RETURN false;
END $$;
REVOKE ALL ON FUNCTION public.whatsapp_process_event(text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.whatsapp_process_event(text) TO service_role;
CREATE OR REPLACE FUNCTION public.whatsapp_reconcile_message(_message_id text) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE latest_status text;
BEGIN
 SELECT status INTO latest_status FROM public.whatsapp_message_statuses WHERE message_id=_message_id ORDER BY CASE status WHEN 'read' THEN 5 WHEN 'delivered' THEN 4 WHEN 'failed' THEN 3 WHEN 'sent' THEN 2 ELSE 1 END DESC, COALESCE(provider_timestamp,'epoch'::timestamptz) DESC LIMIT 1;
 UPDATE public.whatsapp_outbound_attempts a SET state=CASE WHEN a.state='read' THEN 'read' WHEN a.state='delivered' AND latest_status IN ('sent','accepted','failed') THEN a.state WHEN a.state='failed' AND latest_status IN ('sent','accepted') THEN a.state ELSE COALESCE(latest_status,a.state) END WHERE a.provider_message_id=_message_id;
END $$;
REVOKE ALL ON FUNCTION public.whatsapp_reconcile_message(text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.whatsapp_reconcile_message(text) TO service_role;
CREATE TABLE public.suppliers (
  id text PRIMARY KEY DEFAULT gen_random_uuid()::text,
  name text NOT NULL,
  company_name text,
  phone text NOT NULL DEFAULT '',
  alt_phone text,
  email text,
  city text,
  address text,
  notes text,
  balance numeric NOT NULL DEFAULT 0,
  payment_terms text,
  supplied_categories text[] NOT NULL DEFAULT '{}',
  status text NOT NULL DEFAULT 'active',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.suppliers TO authenticated;
GRANT ALL ON public.suppliers TO service_role;
ALTER TABLE public.suppliers ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Admins manage suppliers" ON public.suppliers FOR ALL TO authenticated
  USING (public.has_any_role(auth.uid(), ARRAY['admin','super_admin']::public.app_role[]))
  WITH CHECK (public.has_any_role(auth.uid(), ARRAY['admin','super_admin']::public.app_role[]));
CREATE TRIGGER suppliers_updated_at BEFORE UPDATE ON public.suppliers FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TABLE public.abandoned_carts (
  id text PRIMARY KEY DEFAULT gen_random_uuid()::text,
  session_id text,
  user_id uuid,
  customer_name text NOT NULL DEFAULT '',
  phone text NOT NULL DEFAULT '',
  city text,
  items jsonb NOT NULL DEFAULT '[]'::jsonb,
  total numeric NOT NULL DEFAULT 0,
  status text NOT NULL DEFAULT 'pending',
  notes text,
  contacted_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  last_updated timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.abandoned_carts TO authenticated;
GRANT ALL ON public.abandoned_carts TO service_role;
ALTER TABLE public.abandoned_carts ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Staff manage abandoned carts" ON public.abandoned_carts FOR ALL TO authenticated
  USING (public.has_any_role(auth.uid(), ARRAY['admin','super_admin']::public.app_role[]))
  WITH CHECK (public.has_any_role(auth.uid(), ARRAY['admin','super_admin']::public.app_role[]));
CREATE INDEX abandoned_carts_status_idx ON public.abandoned_carts (status, last_updated DESC);

CREATE TABLE public.ad_drafts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  product_id uuid,
  daily_budget integer NOT NULL DEFAULT 5,
  headline text NOT NULL DEFAULT '',
  message text NOT NULL DEFAULT '',
  image_url text,
  link_url text,
  country text NOT NULL DEFAULT 'YE',
  cities text[] NOT NULL DEFAULT ARRAY['صنعاء','عدن','تعز','المكلا','إب'],
  status text NOT NULL DEFAULT 'draft',
  meta_campaign_id text,
  meta_ad_id text,
  created_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.ad_drafts TO authenticated;
GRANT ALL ON public.ad_drafts TO service_role;
ALTER TABLE public.ad_drafts ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Admins manage ad drafts" ON public.ad_drafts FOR ALL TO authenticated
USING (public.has_any_role(auth.uid(), ARRAY['admin','super_admin']::app_role[]))
WITH CHECK (public.has_any_role(auth.uid(), ARRAY['admin','super_admin']::app_role[]));
CREATE TRIGGER ad_drafts_updated_at BEFORE UPDATE ON public.ad_drafts FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
CREATE TABLE public.app_settings (
  key text PRIMARY KEY CHECK (key = 'lovable_connector_enabled'),
  value boolean NOT NULL DEFAULT false,
  connector_id text,
  connected_at timestamptz,
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE ON public.app_settings TO authenticated;
GRANT SELECT ON public.app_settings TO anon;
GRANT ALL ON public.app_settings TO service_role;
ALTER TABLE public.app_settings ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Public connector enable preference" ON public.app_settings FOR SELECT TO anon, authenticated USING (key = 'lovable_connector_enabled');
CREATE POLICY "Administrators insert connector preference" ON public.app_settings FOR INSERT TO authenticated WITH CHECK (public.has_any_role(auth.uid(), ARRAY['admin','super_admin']::public.app_role[]));
CREATE POLICY "Administrators update connector preference" ON public.app_settings FOR UPDATE TO authenticated USING (public.has_any_role(auth.uid(), ARRAY['admin','super_admin']::public.app_role[])) WITH CHECK (public.has_any_role(auth.uid(), ARRAY['admin','super_admin']::public.app_role[]));
REVOKE SELECT ON public.app_settings FROM anon, authenticated;
GRANT SELECT (key, value) ON public.app_settings TO anon, authenticated;
GRANT SELECT ON public.app_settings TO authenticated;
COMMENT ON TABLE public.app_settings IS 'Local app connector enable preference only. Not proof of provider authorization; never store secrets here.';
CREATE OR REPLACE FUNCTION public.import_rows_tx(_table text, _rows jsonb, _on_conflict text)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $$
DECLARE
  v_cols text;
  v_conf text;
  v_upd text;
  v_n integer;
BEGIN
  IF _table IN ('user_roles','admin_audit_log','permissions','role_permissions','profiles') THEN
    RAISE EXCEPTION 'TABLE_BLOCKED:%', _table;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema='public' AND table_name=_table) THEN
    RAISE EXCEPTION 'TABLE_UNKNOWN:%', _table;
  END IF;
  IF jsonb_typeof(_rows) <> 'array' OR jsonb_array_length(_rows) = 0 THEN RETURN 0; END IF;
  -- أي مفتاح غير موجود كعمود يرفض الدفعة كاملة
  IF EXISTS (
    SELECT 1 FROM jsonb_array_elements(_rows) r, jsonb_object_keys(r) k
    WHERE NOT EXISTS (SELECT 1 FROM information_schema.columns c
      WHERE c.table_schema='public' AND c.table_name=_table AND c.column_name=k)
  ) THEN RAISE EXCEPTION 'UNKNOWN_COLUMN'; END IF;

  SELECT string_agg(DISTINCT quote_ident(k), ',') INTO v_cols
    FROM jsonb_array_elements(_rows) r, jsonb_object_keys(r) k;
  SELECT string_agg(quote_ident(trim(x)), ',') INTO v_conf FROM unnest(string_to_array(_on_conflict, ',')) x;
  SELECT string_agg(format('%1$s = EXCLUDED.%1$s', c), ',') INTO v_upd
    FROM unnest(string_to_array(v_cols, ',')) c
    WHERE c NOT IN (SELECT quote_ident(trim(x)) FROM unnest(string_to_array(_on_conflict, ',')) x);

  EXECUTE format(
    'INSERT INTO public.%I (%s) SELECT %s FROM jsonb_populate_recordset(NULL::public.%I, $1) ON CONFLICT (%s) %s',
    _table, v_cols, v_cols, _table, v_conf,
    CASE WHEN v_upd IS NULL THEN 'DO NOTHING' ELSE 'DO UPDATE SET ' || v_upd END
  ) USING _rows;
  GET DIAGNOSTICS v_n = ROW_COUNT;
  RETURN v_n;
END;
$$;
REVOKE ALL ON FUNCTION public.import_rows_tx(text, jsonb, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.import_rows_tx(text, jsonb, text) TO service_role;
CREATE TABLE public.drive_media_operations (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), owner_id uuid NOT NULL, kind text NOT NULL, status text NOT NULL DEFAULT 'running', state jsonb NOT NULL DEFAULT '{}'::jsonb, expires_at timestamptz NOT NULL DEFAULT now() + interval '5 minutes', created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now());
GRANT ALL ON public.drive_media_operations TO service_role;
ALTER TABLE public.drive_media_operations ENABLE ROW LEVEL SECURITY;
CREATE UNIQUE INDEX drive_media_one_running ON public.drive_media_operations ((status)) WHERE status = 'running';
REVOKE ALL ON FUNCTION public.place_order_tx(jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.place_order_tx(jsonb) TO service_role;

CREATE OR REPLACE FUNCTION public.import_table_columns(_table text)
RETURNS TABLE(column_name text)
LANGUAGE sql STABLE SECURITY INVOKER SET search_path = ''
AS $$
  SELECT c.column_name::text FROM information_schema.columns c
  WHERE c.table_schema = 'public' AND c.table_name = _table
$$;
REVOKE ALL ON FUNCTION public.import_table_columns(text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.import_table_columns(text) TO service_role;
CREATE POLICY "Administrators read private order receipts" ON storage.objects FOR SELECT TO authenticated USING (bucket_id = 'order-receipts' AND (public.has_role(auth.uid(), 'admin'::public.app_role) OR public.has_role(auth.uid(), 'super_admin'::public.app_role)));
CREATE POLICY "store media admin insert" ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (bucket_id = 'store-media' AND (storage.foldername(name))[1] <> 'receipts' AND public.has_role(auth.uid(), 'admin'::public.app_role));
CREATE POLICY "store media admin update" ON storage.objects FOR UPDATE TO authenticated
  USING (bucket_id = 'store-media' AND public.has_role(auth.uid(), 'admin'::public.app_role))
  WITH CHECK (bucket_id = 'store-media' AND (storage.foldername(name))[1] <> 'receipts' AND public.has_role(auth.uid(), 'admin'::public.app_role));
CREATE POLICY "Public read store images" ON storage.objects FOR SELECT TO anon, authenticated USING (bucket_id IN ('store-images','store-media','product-images'));
CREATE POLICY "Editors write store images" ON storage.objects FOR INSERT TO authenticated WITH CHECK (bucket_id IN ('store-images','product-images') AND (select public.can_edit((select auth.uid()))));
CREATE POLICY "Editors update store images" ON storage.objects FOR UPDATE TO authenticated USING (bucket_id IN ('store-images','product-images') AND (select public.can_edit((select auth.uid()))));
CREATE POLICY "Admins delete store files" ON storage.objects FOR DELETE TO authenticated USING (bucket_id IN ('store-images','product-images','store-media','order-receipts') AND (select public.is_admin((select auth.uid()))));
INSERT INTO public.store_settings DEFAULT VALUES;
INSERT INTO public.loyalty_settings DEFAULT VALUES;
INSERT INTO public.currencies (code,name,symbol,rate,is_default,sort_order) VALUES ('YER','ريال يمني','ر.ي',1,true,1);
