-- ============================================================================
-- CANONICAL REFERENCE DATABASE SCHEMA — EHAB STORE (PostgreSQL / Supabase)
-- ============================================================================
-- Schema Version : v1.1.0 (Includes P0 + P1 integrity, security & RPC updates)
-- Last Updated   : 2026-12-10
-- Source of Truth: Living documentation reference under /docs/database/
-- Note           : Do NOT run this entire file blindly on a live database with
--                  existing tables. Apply incremental scripts from ./updates/
--                  in Supabase SQL Editor and reflect changes here.
--
-- Table Status Legend:
--   [ACTIVE]            Used directly by application code (src/)
--   [SQL-INTERNAL]      Used internally by PostgreSQL RPCs / RLS / Webhooks
--   [INACTIVE-OPTIONAL] Retained without dropping; currently unused in runtime
-- ============================================================================

-- 1. ENUMS & SEQUENCES
-- ----------------------------------------------------------------------------
CREATE TYPE public.app_role AS ENUM (
  'admin', 'user', 'super_admin', 'editor', 'viewer', 'editor_add_only'
);

CREATE TYPE public.order_status AS ENUM (
  'new', 'reviewing', 'confirmed', 'processing', 'shipped', 'completed',
  'cancelled', 'ready', 'delivered', 'returned', 'no_contact', 'on_hold'
);

CREATE SEQUENCE public.orders_order_number_seq START 1001;
CREATE SEQUENCE public.invoices_invoice_number_seq START 1001;

-- ============================================================================
-- 2. IDENTITY, RBAC & AUDIT (5 Tables)
-- ============================================================================

-- [ACTIVE]
CREATE TABLE public.profiles (
  id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  full_name text,
  phone text,
  avatar_url text,
  governorate text,
  district text,
  address text,
  addresses jsonb NOT NULL DEFAULT '[]'::jsonb,
  latitude numeric,
  longitude numeric,
  referral_code text UNIQUE,
  referred_by text,
  force_password_change boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- [ACTIVE]
CREATE TABLE public.user_roles (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  role public.app_role NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, role)
);

-- [SQL-INTERNAL] Consumed via has_permission() & my_permissions()
CREATE TABLE public.permissions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL UNIQUE,
  label text NOT NULL,
  description text,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- [SQL-INTERNAL] Consumed via has_permission() & my_permissions(); mutations restricted to super_admin
CREATE TABLE public.role_permissions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  role public.app_role NOT NULL,
  permission_name text NOT NULL REFERENCES public.permissions(name) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- [ACTIVE]
CREATE TABLE public.admin_audit_log (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  action text NOT NULL,
  actor_id uuid,
  actor_email text,
  details jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- ============================================================================
-- 3. CATALOG: CURRENCIES, BRANDS, CATEGORIES, PRODUCTS & REVIEWS (10 Tables)
-- ============================================================================

-- [ACTIVE]
CREATE TABLE public.currencies (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  code text NOT NULL UNIQUE,
  name text NOT NULL,
  symbol text NOT NULL,
  rate numeric NOT NULL DEFAULT 1 CHECK (rate > 0),
  is_default boolean NOT NULL DEFAULT false,
  is_active boolean NOT NULL DEFAULT true,
  sort_order integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- [ACTIVE]
CREATE TABLE public.brands (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  slug text NOT NULL UNIQUE,
  description text,
  image text,
  is_active boolean NOT NULL DEFAULT true,
  sort_order integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- [ACTIVE] Trigger trg_guard_category_commission protects commission_percent (admin / super_admin only)
CREATE TABLE public.categories (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  parent_id uuid REFERENCES public.categories(id) ON DELETE SET NULL,
  name text NOT NULL,
  slug text NOT NULL UNIQUE,
  kind text NOT NULL DEFAULT 'manual',
  description text,
  icon text,
  color text,
  image text,
  cover_image text,
  commission_percent numeric,
  smart_rule jsonb,
  seo_title text,
  seo_description text,
  seo_keywords text,
  is_active boolean NOT NULL DEFAULT true,
  sort_order integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- [ACTIVE]
CREATE TABLE public.products (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  category_id uuid REFERENCES public.categories(id) ON DELETE SET NULL,
  brand_id uuid REFERENCES public.brands(id) ON DELETE SET NULL,
  name text NOT NULL,
  slug text NOT NULL UNIQUE,
  sku text,
  description text,
  ingredients text,
  usage_instructions text,
  price numeric NOT NULL DEFAULT 0 CHECK (price >= 0),
  discount_price numeric CHECK (discount_price IS NULL OR (discount_price > 0 AND discount_price < price)),
  cost_price numeric CHECK (cost_price IS NULL OR cost_price >= 0),
  stock integer NOT NULL DEFAULT 0 CHECK (stock >= 0),
  images text[] NOT NULL DEFAULT '{}',
  status boolean NOT NULL DEFAULT true,
  is_featured boolean NOT NULL DEFAULT false,
  is_bestseller boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- [ACTIVE] P0 Fix: category_id FK uses ON DELETE CASCADE (was invalid ON DELETE SET NULL on NOT NULL column)
CREATE TABLE public.product_categories (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  product_id uuid NOT NULL REFERENCES public.products(id) ON DELETE CASCADE,
  category_id uuid NOT NULL REFERENCES public.categories(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (product_id, category_id)
);

-- [ACTIVE]
CREATE TABLE public.product_colors (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  display_name text NOT NULL,
  family text NOT NULL DEFAULT 'other',
  hex_code text NOT NULL DEFAULT '#000000',
  swatch_image_url text,
  sort_order integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- [ACTIVE]
CREATE TABLE public.product_options (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  product_id uuid NOT NULL REFERENCES public.products(id) ON DELETE CASCADE,
  kind text NOT NULL,
  name text NOT NULL DEFAULT '',
  sort_order integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- [ACTIVE]
CREATE TABLE public.product_option_values (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  product_id uuid NOT NULL REFERENCES public.products(id) ON DELETE CASCADE,
  option_id uuid NOT NULL REFERENCES public.product_options(id) ON DELETE CASCADE,
  color_id uuid REFERENCES public.product_colors(id) ON DELETE SET NULL,
  name text NOT NULL,
  code text,
  sku text,
  swatch text,
  images text[] NOT NULL DEFAULT '{}',
  price numeric CHECK (price IS NULL OR price >= 0),
  compare_at_price numeric CHECK (compare_at_price IS NULL OR compare_at_price >= 0),
  stock integer NOT NULL DEFAULT 0 CHECK (stock >= 0),
  is_available boolean NOT NULL DEFAULT true,
  sort_order integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- [ACTIVE]
CREATE TABLE public.product_prices (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  product_id uuid NOT NULL REFERENCES public.products(id) ON DELETE CASCADE,
  currency_code text NOT NULL REFERENCES public.currencies(code) ON DELETE CASCADE,
  price numeric CHECK (price IS NULL OR price >= 0),
  discount_price numeric CHECK (discount_price IS NULL OR discount_price >= 0),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (product_id, currency_code)
);

-- [ACTIVE]
CREATE TABLE public.product_reviews (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  product_id uuid NOT NULL REFERENCES public.products(id) ON DELETE CASCADE,
  user_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  customer_name text NOT NULL DEFAULT '',
  rating integer NOT NULL DEFAULT 5 CHECK (rating BETWEEN 1 AND 5),
  comment text,
  is_approved boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (product_id, user_id)
);

-- ============================================================================
-- 4. ORDERS, INVOICES, DELIVERY, PAYMENTS & ABANDONED CARTS (6 Tables)
-- ============================================================================

-- [ACTIVE] P1 Fix: user_id FK references auth.users(id) ON DELETE SET NULL
CREATE TABLE public.orders (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_number integer NOT NULL DEFAULT nextval('public.orders_order_number_seq'),
  legacy_order_number integer,
  user_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  legacy_user_id uuid,
  customer_name text NOT NULL,
  phone text NOT NULL,
  city text NOT NULL,
  district text,
  address text NOT NULL,
  latitude numeric,
  longitude numeric,
  notes text,
  status public.order_status NOT NULL DEFAULT 'new',
  payment_method text,
  payment_status text NOT NULL DEFAULT 'unpaid',
  receipt_url text,
  currency text NOT NULL DEFAULT 'YER',
  currency_label text NOT NULL DEFAULT 'ر.ي',
  currency_rate numeric NOT NULL DEFAULT 1,
  subtotal numeric NOT NULL DEFAULT 0 CHECK (subtotal >= 0),
  delivery_fee numeric NOT NULL DEFAULT 0 CHECK (delivery_fee >= 0),
  discount numeric NOT NULL DEFAULT 0 CHECK (discount >= 0),
  total numeric NOT NULL DEFAULT 0 CHECK (total >= 0),
  client_token text UNIQUE,
  public_token text UNIQUE DEFAULT replace(gen_random_uuid()::text, '-', ''),
  advertising_consent boolean NOT NULL DEFAULT false,
  advertising_consent_at timestamptz,
  advertising_consent_text text,
  meta_capi_sent_at timestamptz,
  last_contact_at timestamptz,
  archived_at timestamptz,
  archived_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- [ACTIVE] P0/P1 Fix: product_id & option_value_id use ON DELETE SET NULL to preserve historical orders
CREATE TABLE public.order_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id uuid NOT NULL REFERENCES public.orders(id) ON DELETE CASCADE,
  product_id uuid REFERENCES public.products(id) ON DELETE SET NULL,
  option_value_id uuid REFERENCES public.product_option_values(id) ON DELETE SET NULL,
  product_name text NOT NULL,
  sku text,
  image text,
  color_name text,
  size_name text,
  price numeric NOT NULL DEFAULT 0 CHECK (price >= 0),
  quantity integer NOT NULL DEFAULT 1 CHECK (quantity > 0),
  created_at timestamptz NOT NULL DEFAULT now()
);

-- [ACTIVE] Canonical UNIQUE constraint invoices_order_id_key + ON DELETE RESTRICT (update 006)
CREATE TABLE public.invoices (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  invoice_number integer NOT NULL DEFAULT nextval('public.invoices_invoice_number_seq'),
  legacy_invoice_number integer,
  order_id uuid NOT NULL UNIQUE REFERENCES public.orders(id) ON DELETE RESTRICT,
  customer_name text NOT NULL DEFAULT '',
  phone text NOT NULL DEFAULT '',
  currency_label text NOT NULL DEFAULT 'ر.ي',
  subtotal numeric NOT NULL DEFAULT 0,
  delivery_fee numeric NOT NULL DEFAULT 0,
  discount numeric NOT NULL DEFAULT 0,
  total numeric NOT NULL DEFAULT 0,
  payment_method text,
  payment_status text NOT NULL DEFAULT 'unpaid',
  points_awarded integer NOT NULL DEFAULT 0,
  issued_at timestamptz NOT NULL DEFAULT now(),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- [ACTIVE]
CREATE TABLE public.delivery_zones (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  governorate text NOT NULL,
  fee numeric NOT NULL DEFAULT 0 CHECK (fee >= 0),
  is_active boolean NOT NULL DEFAULT true,
  sort_order integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- [ACTIVE]
CREATE TABLE public.payment_methods (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  icon text,
  account_details text,
  instructions text,
  is_active boolean NOT NULL DEFAULT true,
  sort_order integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- [ACTIVE] Note: id is text (legacy migration 0007); retained as text to avoid breaking live IDs
CREATE TABLE public.abandoned_carts (
  id text PRIMARY KEY DEFAULT gen_random_uuid()::text,
  session_id text,
  user_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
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

-- ============================================================================
-- 5. COUPONS, AFFILIATES / INFLUENCERS & LOYALTY PROGRAM (12 Tables)
-- ============================================================================

-- [ACTIVE]
CREATE TABLE public.discount_coupons (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  code text NOT NULL UNIQUE,
  description text,
  discount_type text NOT NULL DEFAULT 'percent',
  discount_value numeric NOT NULL DEFAULT 0 CHECK (discount_value >= 0),
  min_order numeric NOT NULL DEFAULT 0 CHECK (min_order >= 0),
  max_uses integer,
  used_count integer NOT NULL DEFAULT 0 CHECK (used_count >= 0),
  commission_percent numeric NOT NULL DEFAULT 10,
  owner_name text,
  owner_phone text,
  starts_at timestamptz,
  expires_at timestamptz,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- [ACTIVE] P0 Fix: coupon_id uses ON DELETE RESTRICT to protect financial redemption ledger
CREATE TABLE public.coupon_redemptions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  coupon_id uuid NOT NULL REFERENCES public.discount_coupons(id) ON DELETE RESTRICT,
  order_id uuid REFERENCES public.orders(id) ON DELETE SET NULL,
  code text NOT NULL,
  order_number integer,
  customer_name text,
  customer_phone text,
  order_total numeric NOT NULL DEFAULT 0,
  discount_amount numeric NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- [ACTIVE]
CREATE TABLE public.influencers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  name text NOT NULL,
  code text NOT NULL UNIQUE,
  email text,
  phone text,
  commission_percent numeric NOT NULL DEFAULT 10,
  balance numeric NOT NULL DEFAULT 0,
  total_earned numeric NOT NULL DEFAULT 0,
  status text NOT NULL DEFAULT 'active',
  notes text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- [ACTIVE] P0 Fix: influencer_id uses ON DELETE RESTRICT to protect commission ledger
-- Note: order_number is text (unlike integer on orders); retained for backward compatibility
CREATE TABLE public.affiliate_earnings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  influencer_id uuid NOT NULL REFERENCES public.influencers(id) ON DELETE RESTRICT,
  order_id uuid REFERENCES public.orders(id) ON DELETE SET NULL,
  order_number text,
  order_total numeric NOT NULL DEFAULT 0,
  commission_percent numeric NOT NULL,
  commission_amount numeric NOT NULL,
  currency text NOT NULL DEFAULT 'YER',
  status text NOT NULL DEFAULT 'pending',
  created_at timestamptz NOT NULL DEFAULT now()
);

-- [ACTIVE]
CREATE TABLE public.affiliate_withdrawals (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  influencer_id uuid NOT NULL REFERENCES public.influencers(id) ON DELETE CASCADE,
  amount numeric NOT NULL CHECK (amount > 0),
  currency text NOT NULL DEFAULT 'YER',
  payout_method text NOT NULL DEFAULT 'bank',
  payout_details text,
  status text NOT NULL DEFAULT 'pending',
  admin_notes text,
  processed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- [ACTIVE]
CREATE TABLE public.loyalty_accounts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  phone text NOT NULL UNIQUE,
  customer_name text,
  points integer NOT NULL DEFAULT 0,
  pending_points integer NOT NULL DEFAULT 0,
  total_spent numeric NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- [ACTIVE]
CREATE TABLE public.loyalty_rewards (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  description text,
  points_required integer NOT NULL DEFAULT 0 CHECK (points_required >= 0),
  discount_type text NOT NULL DEFAULT 'percent',
  discount_value numeric NOT NULL DEFAULT 0 CHECK (discount_value >= 0),
  is_active boolean NOT NULL DEFAULT true,
  sort_order integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- [ACTIVE]
CREATE TABLE public.loyalty_coupons (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id uuid NOT NULL REFERENCES public.loyalty_accounts(id) ON DELETE CASCADE,
  reward_id uuid REFERENCES public.loyalty_rewards(id) ON DELETE SET NULL,
  used_order_id uuid REFERENCES public.orders(id) ON DELETE SET NULL,
  code text NOT NULL UNIQUE,
  discount_type text NOT NULL DEFAULT 'percent',
  discount_value numeric NOT NULL DEFAULT 0,
  points_spent integer NOT NULL DEFAULT 0,
  status text NOT NULL DEFAULT 'available',
  expires_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- [ACTIVE]
CREATE TABLE public.loyalty_transactions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id uuid NOT NULL REFERENCES public.loyalty_accounts(id) ON DELETE CASCADE,
  order_id uuid REFERENCES public.orders(id) ON DELETE SET NULL,
  order_number integer,
  type text NOT NULL DEFAULT 'earn',
  points integer NOT NULL DEFAULT 0,
  description text,
  expires_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- [INACTIVE-OPTIONAL] Daily loyalty check-in feature not wired in UI/API yet; kept for future activation
CREATE TABLE public.loyalty_checkins (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id uuid NOT NULL REFERENCES public.loyalty_accounts(id) ON DELETE CASCADE,
  day date NOT NULL,
  points integer NOT NULL DEFAULT 0,
  streak integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (account_id, day)
);

-- [ACTIVE] Singleton configuration row
CREATE TABLE public.loyalty_settings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  is_active boolean NOT NULL DEFAULT true,
  base_currency text NOT NULL DEFAULT 'YER',
  amount_per_point numeric NOT NULL DEFAULT 1000,
  point_value numeric NOT NULL DEFAULT 1,
  min_redeem_points integer NOT NULL DEFAULT 100,
  max_points integer NOT NULL DEFAULT 0,
  allow_partial_redeem boolean NOT NULL DEFAULT true,
  unlock_min_order numeric NOT NULL DEFAULT 0,
  coupon_expiry_days integer NOT NULL DEFAULT 30,
  expiry_basis text NOT NULL DEFAULT 'earned',
  expiry_months integer NOT NULL DEFAULT 12,
  expiry_notify boolean NOT NULL DEFAULT true,
  refund_policy text NOT NULL DEFAULT 'reverse',
  daily_enabled boolean NOT NULL DEFAULT false,
  daily_start_points integer NOT NULL DEFAULT 1,
  daily_max_points integer NOT NULL DEFAULT 7,
  daily_grace_days integer NOT NULL DEFAULT 1,
  daily_after_max text NOT NULL DEFAULT 'reset',
  referral_enabled boolean NOT NULL DEFAULT false,
  referral_referrer_points integer NOT NULL DEFAULT 0,
  referral_invitee_points integer NOT NULL DEFAULT 0,
  referral_commission_percent numeric NOT NULL DEFAULT 5,
  dev_commission_enabled boolean NOT NULL DEFAULT false,
  dev_commission_percent numeric NOT NULL DEFAULT 0,
  dev_commission_account text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- [INACTIVE-OPTIONAL] Developer commission feature not wired in runtime; kept for archive compatibility
CREATE TABLE public.developer_commissions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id uuid REFERENCES public.loyalty_accounts(id) ON DELETE CASCADE,
  points_used integer NOT NULL DEFAULT 0,
  commission_points integer NOT NULL DEFAULT 0,
  destination text,
  note text,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- ============================================================================
-- 6. STOREFRONT CMS, SETTINGS, THEMES, MARKETING & SUPPLIERS (10 Tables)
-- ============================================================================

-- [ACTIVE] Singleton configuration row
CREATE TABLE public.store_settings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  store_name text NOT NULL DEFAULT 'إيهاب ستور',
  description text,
  about text,
  about_content text,
  contact_content text,
  logo text,
  store_image text,
  og_image text,
  hero_image text,
  hero_title text,
  hero_subtitle text,
  banner_lighting integer NOT NULL DEFAULT 75,
  brand_text_color text NOT NULL DEFAULT '#000000',
  header_layout text NOT NULL DEFAULT 'right',
  card_style text NOT NULL DEFAULT 'default',
  grid_columns integer NOT NULL DEFAULT 2,
  fab_mode text NOT NULL DEFAULT 'combined',
  swatch_enabled boolean NOT NULL DEFAULT true,
  swatch_shape text NOT NULL DEFAULT 'circle',
  swatch_size text NOT NULL DEFAULT 'md',
  color_families text[] NOT NULL DEFAULT '{}',
  watermark jsonb NOT NULL DEFAULT '{}'::jsonb,
  currency text NOT NULL DEFAULT 'YER',
  currency_label text NOT NULL DEFAULT 'ر.ي',
  delivery_enabled boolean NOT NULL DEFAULT true,
  delivery_default_fee numeric NOT NULL DEFAULT 2000,
  free_shipping_threshold numeric NOT NULL DEFAULT 0,
  free_delivery_until timestamptz,
  phone text,
  whatsapp_number text NOT NULL DEFAULT '',
  wa_include_location boolean NOT NULL DEFAULT true,
  email text,
  address text,
  working_hours text,
  facebook text,
  instagram text,
  tiktok text,
  twitter text,
  snapchat text,
  youtube text,
  instagram_shop_url text,
  meta_shop_url text,
  app_download_url text,
  ios_app_url text,
  android_badge_image text,
  ios_badge_image text,
  seo_title text,
  seo_description text,
  seo_keywords text,
  footer_text text,
  copyright_name text,
  copyright_url text,
  require_email_confirm boolean NOT NULL DEFAULT false,
  hide_lovable_badge boolean NOT NULL DEFAULT false,
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- [ACTIVE] P0 Hardened RLS: blocks secrets/inventory/store_features/meta/backup/internal/notifications from anon
CREATE TABLE public.site_settings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  key text NOT NULL UNIQUE,
  value text,
  "group" text NOT NULL DEFAULT 'general',
  description text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- [INACTIVE-OPTIONAL] Lovable connector preference toggle only (single-row CHECK constraint)
CREATE TABLE public.app_settings (
  key text PRIMARY KEY CHECK (key = 'lovable_connector_enabled'),
  value boolean NOT NULL DEFAULT false,
  connector_id text,
  connected_at timestamptz,
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- [ACTIVE]
CREATE TABLE public.themes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  thumbnail text,
  primary_color text NOT NULL DEFAULT '#000000',
  accent_color text NOT NULL DEFAULT '#000000',
  background_color text NOT NULL DEFAULT '#ffffff',
  foreground_color text NOT NULL DEFAULT '#000000',
  card_color text NOT NULL DEFAULT '#ffffff',
  radius text NOT NULL DEFAULT '0.75rem',
  nav_position text NOT NULL DEFAULT 'bottom',
  nav_style text NOT NULL DEFAULT 'default',
  nav_items jsonb NOT NULL DEFAULT '[]'::jsonb,
  show_labels boolean NOT NULL DEFAULT true,
  is_default boolean NOT NULL DEFAULT false,
  sort_order integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- [ACTIVE]
CREATE TABLE public.banners (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  category_id uuid REFERENCES public.categories(id) ON DELETE SET NULL,
  placement text NOT NULL DEFAULT 'home',
  title text NOT NULL DEFAULT '',
  subtitle text,
  badge text,
  image text,
  cta_label text,
  cta_url text,
  is_active boolean NOT NULL DEFAULT true,
  sort_order integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- [ACTIVE]
CREATE TABLE public.testimonials (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  customer_name text NOT NULL,
  content text NOT NULL,
  rating integer NOT NULL DEFAULT 5 CHECK (rating BETWEEN 1 AND 5),
  is_visible boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- [ACTIVE] P1 Fix: product_id FK references products(id) ON DELETE SET NULL
CREATE TABLE public.ad_drafts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  product_id uuid REFERENCES public.products(id) ON DELETE SET NULL,
  daily_budget integer NOT NULL DEFAULT 5 CHECK (daily_budget > 0),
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

-- [ACTIVE] Note: id is text (legacy migration 0006); retained as text to avoid breaking live IDs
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

-- [ACTIVE]
CREATE TABLE public.page_views (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  path text NOT NULL,
  referrer text,
  session_id text,
  device text,
  country text,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- [INACTIVE-OPTIONAL] Active only when Google Drive media sync jobs are used
CREATE TABLE public.drive_media_operations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id uuid NOT NULL,
  kind text NOT NULL,
  status text NOT NULL DEFAULT 'running',
  state jsonb NOT NULL DEFAULT '{}'::jsonb,
  expires_at timestamptz NOT NULL DEFAULT now() + interval '5 minutes',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- ============================================================================
-- 7. WHATSAPP MESSAGING & WEBHOOK DELIVERY (4 Tables)
-- ============================================================================

-- [ACTIVE] Legacy/template outbound message log
CREATE TABLE public.whatsapp_messages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id uuid REFERENCES public.orders(id) ON DELETE SET NULL,
  phone text NOT NULL,
  template text,
  body text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- [ACTIVE] Durable connector outbound attempt tracker
CREATE TABLE public.whatsapp_outbound_attempts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  phone text NOT NULL,
  body text NOT NULL,
  provider text NOT NULL DEFAULT 'connector',
  provider_message_id text UNIQUE,
  state text NOT NULL DEFAULT 'pending',
  error jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- [ACTIVE] Inbound WhatsApp webhook event inbox
CREATE TABLE public.whatsapp_webhook_events (
  delivery_id text PRIMARY KEY,
  event text NOT NULL,
  payload jsonb NOT NULL,
  received_at timestamptz NOT NULL DEFAULT now(),
  processed_at timestamptz,
  processing_error text,
  retry_at timestamptz NOT NULL DEFAULT now()
);

-- [SQL-INTERNAL] Populated & reconciled exclusively by whatsapp_process_event() / whatsapp_reconcile_message()
CREATE TABLE public.whatsapp_message_statuses (
  delivery_id text NOT NULL REFERENCES public.whatsapp_webhook_events(delivery_id),
  message_id text NOT NULL,
  status text NOT NULL,
  provider_timestamp timestamptz,
  errors jsonb,
  PRIMARY KEY (delivery_id, message_id, status)
);

-- ============================================================================
-- 8. KEY INDEXES
-- ============================================================================

CREATE INDEX orders_created_at_idx ON public.orders (created_at DESC);
CREATE INDEX orders_active_created_at_idx ON public.orders (created_at DESC) WHERE archived_at IS NULL;
CREATE INDEX orders_status_idx ON public.orders (status);
CREATE UNIQUE INDEX orders_order_number_uidx ON public.orders (order_number);
CREATE INDEX orders_phone_idx ON public.orders (phone);
CREATE INDEX orders_user_id_idx ON public.orders (user_id);
CREATE INDEX products_created_at_idx ON public.products (created_at DESC);
CREATE INDEX products_status_idx ON public.products (status);
CREATE INDEX product_reviews_user_id_idx ON public.product_reviews (user_id);
CREATE INDEX abandoned_carts_user_id_idx ON public.abandoned_carts (user_id);
CREATE INDEX loyalty_transactions_account_created_at_idx ON public.loyalty_transactions (account_id, created_at DESC);
CREATE INDEX admin_audit_log_created_at_idx ON public.admin_audit_log (created_at DESC);
CREATE INDEX whatsapp_messages_created_at_idx ON public.whatsapp_messages (created_at DESC);
CREATE INDEX coupon_redemptions_created_at_idx ON public.coupon_redemptions (created_at DESC);
CREATE INDEX affiliate_earnings_created_at_idx ON public.affiliate_earnings (created_at DESC);
CREATE INDEX order_items_option_value_id_idx ON public.order_items (option_value_id);
CREATE INDEX ad_drafts_product_id_idx ON public.ad_drafts (product_id);
CREATE UNIQUE INDEX invoices_invoice_number_uidx ON public.invoices (invoice_number);
CREATE UNIQUE INDEX store_settings_singleton_uidx ON public.store_settings ((true));
CREATE UNIQUE INDEX loyalty_settings_singleton_uidx ON public.loyalty_settings ((true));
CREATE INDEX page_views_created_at_idx ON public.page_views (created_at DESC);
CREATE INDEX user_roles_user_id_idx ON public.user_roles (user_id);
CREATE INDEX influencers_user_id_idx ON public.influencers (user_id);
CREATE INDEX orders_legacy_user_id_idx ON public.orders (legacy_user_id) WHERE legacy_user_id IS NOT NULL;
CREATE INDEX abandoned_carts_status_idx ON public.abandoned_carts (status, last_updated DESC);
CREATE INDEX whatsapp_events_pending ON public.whatsapp_webhook_events (retry_at) WHERE processed_at IS NULL;
CREATE INDEX whatsapp_status_message_id ON public.whatsapp_message_statuses (message_id);
CREATE UNIQUE INDEX drive_media_one_running ON public.drive_media_operations ((status)) WHERE status = 'running';

-- ============================================================================
-- 9. DATABASE FUNCTIONS (26 RPCs + Triggers)
-- ============================================================================
-- Auth & RBAC:
--   admin_exists() -> boolean
--   claim_first_admin() -> boolean
--   is_admin(_uid uuid) -> boolean
--   is_staff(_uid uuid) -> boolean
--   can_insert(_uid uuid) -> boolean                       [Added in update 006]
--   can_edit(_uid uuid) -> boolean                         [Excludes editor_add_only in update 006]
--   can_modify(_uid uuid) -> boolean                       [Added in update 003]
--   has_role(_role app_role, _user_id uuid) -> boolean
--   has_any_role(_roles app_role[], _uid uuid) -> boolean
--   has_permission(_permission text, _user_id uuid) -> boolean
--   my_permissions() -> text[]
--   export_auth_users_backup() -> TABLE(...)               [Added in update 009; service_role]
--   import_auth_users_backup(_users jsonb, _overwrite_existing boolean) -> jsonb [Added in update 009; service_role]
--
-- Commerce, Stock, Loyalty, Analytics, Ratings & Data Import:
--   place_order_tx(p jsonb) -> jsonb
--   sync_order_stock_on_status_change() -> trigger         [Added in update 007]
--   confirm_order_points(_order_id uuid) -> integer        [Added in update 007]
--   cancel_order_points(_order_id uuid) -> integer         [Added in update 007]
--   dashboard_stats(p_days integer DEFAULT 30) -> jsonb    [Added in 001; excludes archived_at in 003]
--   product_rating_stats() -> TABLE(product_id uuid, avg_rating numeric, review_count bigint)
--   import_rows_tx(_table text, _rows jsonb, _on_conflict text) -> integer
--   import_table_columns(_table text) -> TABLE(column_name text)
--
-- Affiliate / Influencer Settlements:
--   settle_influencer_order(_order uuid) -> numeric
--   reverse_influencer_order(_order uuid, _fraction numeric DEFAULT 1) -> numeric
--   request_influencer_withdrawal(_inf uuid, _amount numeric, _method text, _details text) -> uuid
--   process_influencer_withdrawal(_id uuid, _status text, _notes text) -> void
--
-- WhatsApp Webhook Reconciliation:
--   whatsapp_process_event(_delivery_id text) -> boolean
--   whatsapp_reconcile_message(_message_id text) -> void
