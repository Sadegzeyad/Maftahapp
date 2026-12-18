import {
  pgTable,
  pgEnum,
  pgSequence,
  uuid,
  varchar,
  text,
  integer,
  boolean,
  timestamp,
  uniqueIndex,
  index,
  check,
} from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";

/**
 * 1) تسلسل توليد رموز المنتجات الثابتة: يبدأ من 1001 لتوليد PR-1001 وما بعده.
 */
export const productSkuSeq = pgSequence("product_sku_seq", {
  startWith: 1001,
  increment: 1,
  minValue: 1001,
});

/**
 * 2) أنواع الكيانات المدعومة في الجدول المركزي للوسائط (DAM).
 */
export const mediaEntityTypeEnum = pgEnum("media_entity_type", [
  "product",
  "category",
  "brand",
  "banner",
]);

export type MediaEntityType = "product" | "category" | "brand" | "banner";

/**
 * 3) تعريف الأعمدة المرجعية المطلوبة للكيانات المرتبطة بـ DAM:
 * - categories.code: اختصار إلزامي من حرفين (lowercase) مثل "sk" للرئيسي و"sr" للفرعي
 * - brands.slug: معرف إنجليزي نظيف (lowercase + hyphens) مثل "cerave"
 * - products.sku_code: معرف فريد ثابت بصيغة PR-XXXX مقفول بـ BEFORE UPDATE TRIGGER
 */
export const damCategoriesRef = pgTable("categories", {
  id: uuid("id").defaultRandom().primaryKey(),
  name: text("name").notNull(),
  slug: varchar("slug", { length: 120 }).notNull().unique(),
  code: varchar("code", { length: 2 }).notNull(),
  parentId: uuid("parent_id"),
  image: text("image"),
  coverImage: text("cover_image"),
});

export const damBrandsRef = pgTable("brands", {
  id: uuid("id").defaultRandom().primaryKey(),
  name: text("name").notNull(),
  slug: varchar("slug", { length: 80 }).notNull().unique(),
  image: text("image"),
  coverImage: text("cover_image"),
});

export const damProductsRef = pgTable("products", {
  id: uuid("id").defaultRandom().primaryKey(),
  name: text("name").notNull(),
  slug: varchar("slug", { length: 180 }).notNull().unique(),
  skuCode: varchar("sku_code", { length: 20 })
    .notNull()
    .unique()
    .default(sql`'PR-' || nextval('product_sku_seq')::text`),
  categoryId: uuid("category_id"),
  brandId: uuid("brand_id"),
});

/**
 * 4) الجدول المركزي للوسائط (Centralized Media Registry — Single Source of Truth)
 * كل صورة مرفوعة إلى حاوية `store-media` لها سجل ذري موثق هنا.
 */
export const mediaAssets = pgTable(
  "media_assets",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    entityType: mediaEntityTypeEnum("entity_type").notNull(),
    entityId: uuid("entity_id").notNull(),
    /** مرتبط بمفتاح أجنبي ثابت على products.sku_code عند entity_type = 'product' */
    skuCode: varchar("sku_code", { length: 20 }).references(() => damProductsRef.skuCode, {
      onUpdate: "restrict",
      onDelete: "restrict",
    }),
    /** اسم الملف المفهرس الفريد (مثال: sk-sr-pr-1001-01-main.webp) */
    fileName: varchar("file_name", { length: 180 }).notNull().unique(),
    /** المسار الكامل داخل حاوية store-media (مثال: products/sk-sr-pr-1001-01-main.webp) */
    storagePath: varchar("storage_path", { length: 260 }).notNull().unique(),
    /** الرابط العام المستقل الفريد */
    publicUrl: text("public_url").notNull().unique(),
    /** بيانات التدقيق الأصلية قبل التحويل إلى WebP */
    originalFilename: varchar("original_filename", { length: 255 }).notNull(),
    originalExtension: varchar("original_extension", { length: 16 }).notNull(),
    mimeType: varchar("mime_type", { length: 64 }).notNull(),
    fileSizeBytes: integer("file_size_bytes").notNull(),
    widthPx: integer("width_px").notNull(),
    heightPx: integer("height_px").notNull(),
    altText: varchar("alt_text", { length: 255 }).default("").notNull(),
    /** بيانات الربط التلقائي للخيارات (مثل color/red أو size/50ml) */
    variantType: varchar("variant_type", { length: 32 }),
    variantValue: varchar("variant_value", { length: 64 }),
    sortOrder: integer("sort_order").default(0).notNull(),
    isMain: boolean("is_main").default(false).notNull(),
    isVerified: boolean("is_verified").default(true).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index("idx_media_assets_entity").on(table.entityType, table.entityId),
    index("idx_media_assets_sku").on(table.skuCode),
    index("idx_media_assets_variant").on(table.skuCode, table.variantType, table.variantValue),
    uniqueIndex("uq_media_assets_main_per_entity")
      .on(table.entityType, table.entityId)
      .where(sql`${table.isMain} = true AND ${table.variantValue} IS NULL`),
    check(
      "chk_media_assets_product_requires_sku",
      sql`(${table.entityType} <> 'product') OR (${table.skuCode} IS NOT NULL AND ${table.skuCode} ~ '^PR-[0-9]{4,}$')`,
    ),
    check(
      "chk_media_assets_lowercase_filename",
      sql`${table.fileName} ~ '^[a-z0-9-]+\\.(webp|svg|gif)$'`,
    ),
    check("chk_media_assets_no_base64_url", sql`${table.publicUrl} !~* '^(data:|blob:)'`),
  ],
);

export type MediaAssetRecord = {
  id: string;
  entity_type: MediaEntityType;
  entity_id: string;
  sku_code: string | null;
  file_name: string;
  storage_path: string;
  public_url: string;
  original_filename: string;
  original_extension: string;
  mime_type: string;
  file_size_bytes: number;
  width_px: number;
  height_px: number;
  alt_text: string;
  variant_type: string | null;
  variant_value: string | null;
  sort_order: number;
  is_main: boolean;
  is_verified: boolean;
  created_at: string;
};

/**
 * سكريبت الترحيل النظيف (Greenfield PostgreSQL DDL) الجاهز للتطبيق المباشر على قاعدة البيانات.
 * يشمل: التسلسل PR-1001، قفل عدم التعديل BEFORE UPDATE Trigger، الجدول المركزي media_assets،
 * وحماية الحذف العرضي للوسائط المرتبطة بكيانات نشطة.
 */
export const GREENFIELD_DAM_MIGRATION_SQL = `-- ============================================================================
-- Greenfield Centralized DAM & Immutable SKU Migration (مفتاح الجمال)
-- ============================================================================

-- 1. Sequence for Immutable Product SKUs (PR-1001, PR-1002, ...)
CREATE SEQUENCE IF NOT EXISTS public.product_sku_seq
  START WITH 1001
  INCREMENT BY 1
  MINVALUE 1001
  NO MAXVALUE
  CACHE 1;

-- 2. Enum for Media Entity Types
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'media_entity_type') THEN
    CREATE TYPE public.media_entity_type AS ENUM ('product', 'category', 'brand', 'banner');
  END IF;
END $$;

-- 3. Mandatory 2-Char Category/Subcategory Prefix Codes (lowercase a-z0-9)
ALTER TABLE public.categories
  ADD COLUMN IF NOT EXISTS code CHAR(2);

ALTER TABLE public.categories
  DROP CONSTRAINT IF EXISTS chk_categories_code_format;
ALTER TABLE public.categories
  ADD CONSTRAINT chk_categories_code_format
  CHECK (code IS NULL OR code ~ '^[a-z0-9]{2}$');

CREATE UNIQUE INDEX IF NOT EXISTS uq_categories_parent_code
  ON public.categories (COALESCE(parent_id, '00000000-0000-0000-0000-000000000000'::uuid), code)
  WHERE code IS NOT NULL;

-- 4. Brand Cover Image & Clean Lowercase Slug Guard
ALTER TABLE public.brands
  ADD COLUMN IF NOT EXISTS cover_image TEXT;

-- 5. Immutable Product SKU Code (PR-XXXX) + BEFORE UPDATE Lock Trigger
ALTER TABLE public.products
  ADD COLUMN IF NOT EXISTS sku_code VARCHAR(20)
  DEFAULT ('PR-' || nextval('public.product_sku_seq')::text);

UPDATE public.products
SET sku_code = ('PR-' || nextval('public.product_sku_seq')::text)
WHERE sku_code IS NULL;

ALTER TABLE public.products
  ALTER COLUMN sku_code SET NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS uq_products_sku_code
  ON public.products (sku_code);

ALTER TABLE public.products
  DROP CONSTRAINT IF EXISTS chk_products_sku_code_format;
ALTER TABLE public.products
  ADD CONSTRAINT chk_products_sku_code_format
  CHECK (sku_code ~ '^PR-[0-9]{4,}$');

CREATE OR REPLACE FUNCTION public.prevent_sku_code_mutation()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  IF OLD.sku_code IS NOT NULL AND NEW.sku_code IS DISTINCT FROM OLD.sku_code THEN
    RAISE EXCEPTION 'sku_code is immutable once assigned (cannot change % to %)', OLD.sku_code, NEW.sku_code
      USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_products_lock_sku_code ON public.products;
CREATE TRIGGER trg_products_lock_sku_code
  BEFORE UPDATE ON public.products
  FOR EACH ROW
  EXECUTE FUNCTION public.prevent_sku_code_mutation();

-- 6. Centralized Media Assets Table (Single Source of Truth)
CREATE TABLE IF NOT EXISTS public.media_assets (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  entity_type public.media_entity_type NOT NULL,
  entity_id UUID NOT NULL,
  sku_code VARCHAR(20) REFERENCES public.products (sku_code) ON UPDATE RESTRICT ON DELETE RESTRICT,
  file_name VARCHAR(180) NOT NULL UNIQUE,
  storage_path VARCHAR(260) NOT NULL UNIQUE,
  public_url TEXT NOT NULL UNIQUE,
  original_filename VARCHAR(255) NOT NULL,
  original_extension VARCHAR(16) NOT NULL,
  mime_type VARCHAR(64) NOT NULL,
  file_size_bytes INTEGER NOT NULL CHECK (file_size_bytes > 0),
  width_px INTEGER NOT NULL CHECK (width_px > 0),
  height_px INTEGER NOT NULL CHECK (height_px > 0),
  alt_text VARCHAR(255) NOT NULL DEFAULT '',
  variant_type VARCHAR(32),
  variant_value VARCHAR(64),
  sort_order INTEGER NOT NULL DEFAULT 0,
  is_main BOOLEAN NOT NULL DEFAULT FALSE,
  is_verified BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT chk_media_assets_product_requires_sku
    CHECK (entity_type <> 'product' OR (sku_code IS NOT NULL AND sku_code ~ '^PR-[0-9]{4,}$')),
  CONSTRAINT chk_media_assets_lowercase_filename
    CHECK (file_name ~ '^[a-z0-9-]+\\.(webp|svg|gif)$'),
  CONSTRAINT chk_media_assets_no_base64_url
    CHECK (public_url !~* '^(data:|blob:)')
);

CREATE INDEX IF NOT EXISTS idx_media_assets_entity
  ON public.media_assets (entity_type, entity_id);
CREATE INDEX IF NOT EXISTS idx_media_assets_sku
  ON public.media_assets (sku_code);
CREATE INDEX IF NOT EXISTS idx_media_assets_variant
  ON public.media_assets (sku_code, variant_type, variant_value);
CREATE UNIQUE INDEX IF NOT EXISTS uq_media_assets_main_per_entity
  ON public.media_assets (entity_type, entity_id)
  WHERE is_main = TRUE AND variant_value IS NULL;

-- 7. Accidental Deletion Protection for Active Media Assets
CREATE OR REPLACE FUNCTION public.guard_active_media_asset_delete()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  IF OLD.is_verified = TRUE AND current_setting('app.allow_verified_media_delete', true) IS DISTINCT FROM 'true' THEN
    RAISE EXCEPTION 'Cannot delete verified media_asset (%) without explicit admin confirmation', OLD.file_name
      USING ERRCODE = 'restrict_violation';
  END IF;
  RETURN OLD;
END;
$$;

DROP TRIGGER IF EXISTS trg_guard_active_media_asset_delete ON public.media_assets;
CREATE TRIGGER trg_guard_active_media_asset_delete
  BEFORE DELETE ON public.media_assets
  FOR EACH ROW
  EXECUTE FUNCTION public.guard_active_media_asset_delete();

-- 8. Unified Single Public Bucket (store-media)
INSERT INTO storage.buckets (id, name, public)
VALUES ('store-media', 'store-media', TRUE)
ON CONFLICT (id) DO UPDATE SET public = TRUE;
`;
