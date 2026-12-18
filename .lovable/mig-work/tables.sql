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
