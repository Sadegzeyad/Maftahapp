import type { MediaEntityType } from "./schema";

export const SKU_START_NUMBER = 1001;
export const SKU_REGEX = /^PR-([0-9]{4,})$/;
export const CATEGORY_CODE_REGEX = /^[a-z0-9]{2}$/;
export const ALLOWED_MEDIA_OUTPUT_EXTENSIONS = ["webp", "svg", "gif"] as const;
export type MediaOutputExtension = (typeof ALLOWED_MEDIA_OUTPUT_EXTENSIONS)[number];

/** يتحقق من صيغة رمز المنتج الثابت PR-XXXX (أربعة أرقام على الأقل بدءاً من 1001). */
export function isValidSkuCode(value: string | null | undefined): boolean {
  if (!value) return false;
  const match = SKU_REGEX.exec(value.trim().toUpperCase());
  if (!match?.[1]) return false;
  return Number(match[1]) >= SKU_START_NUMBER;
}

/** يطبع رمز المنتج بصيغته الموحدة الكبرى (PR-1001) أو يعيد null إذا لم يطابق الصيغة. */
export function normalizeSkuCode(value: string | null | undefined): string | null {
  if (!value) return null;
  const upper = value.trim().toUpperCase();
  return isValidSkuCode(upper) ? upper : null;
}

/** يولّد رمز SKU من رقم تسلسلي (مثال: 1001 -> PR-1001). */
export function formatSkuFromSequence(seqNum: number): string {
  const safe = Math.max(SKU_START_NUMBER, Math.floor(Number.isFinite(seqNum) ? seqNum : SKU_START_NUMBER));
  return `PR-${safe}`;
}

/** يستخرج الرقم التسلسلي من PR-XXXX (مثال: PR-1001 -> "1001"). */
export function extractSkuDigits(skuCode: string): string {
  const normalized = normalizeSkuCode(skuCode);
  if (!normalized) {
    throw new Error(`رمز المنتج غير صالح (${skuCode}) — يجب أن يكون بصيغة PR-1001`);
  }
  return normalized.slice(3);
}

/** يحسب رمز SKU التالي لمعاينة لوحة التحكم قبل الإنشاء بناءً على أعلى رقم حالي. */
export function previewNextSkuCode(existingSkus: ReadonlyArray<string | null | undefined>): string {
  let maxNum = SKU_START_NUMBER - 1;
  for (const sku of existingSkus) {
    if (!sku) continue;
    const match = SKU_REGEX.exec(sku.trim().toUpperCase());
    if (match?.[1]) {
      const n = Number(match[1]);
      if (Number.isFinite(n) && n > maxNum) maxNum = n;
    }
  }
  return formatSkuFromSequence(maxNum + 1);
}

/** يتحقق من صحة كود القسم/القسم الفرعي (حرفان إنجليزيان صغيران أو أرقام فقط، مثل sk / sr). */
export function isValidCategoryCode(code: string | null | undefined): boolean {
  if (!code) return false;
  return CATEGORY_CODE_REGEX.test(code.trim().toLowerCase());
}

export function normalizeCategoryCode(code: string | null | undefined): string | null {
  if (!code) return null;
  const clean = code.trim().toLowerCase();
  return CATEGORY_CODE_REGEX.test(clean) ? clean : null;
}

/**
 * خريطة مساعدة لاقتراح كود من حرفين للأقسام العربية والإنجليزية الشائعة في متاجر التجميل.
 */
const ARABIC_CATEGORY_CODE_HINTS: Array<[RegExp, string]> = [
  [/عناية.*بشرة|بشرة|skin/i, "sk"],
  [/سيروم|serum/i, "sr"],
  [/مكياج|تجميل|makeup/i, "mk"],
  [/شفاه|روج|أحمر شفاه|lip/i, "lp"],
  [/عطور|عطر|perfume|fragrance/i, "pf"],
  [/شعر|hair/i, "hr"],
  [/جسم|body/i, "bd"],
  [/عدسات|lens/i, "ln"],
  [/أظافر|nail/i, "nl"],
  [/أجهزة|device|tool/i, "dv"],
  [/هدايا|مجموعات|gift|set/i, "gf"],
  [/عروض|تخفيضات|offer|deal/i, "of"],
  [/واقي شمس|شمس|sun/i, "sn"],
  [/غسول|تنظيف|cleanser/i, "cl"],
  [/مرطب|كريم|cream|moist/i, "cr"],
  [/عيون|ماسكارا|كحل|eye/i, "ey"],
];

/** يقترح كوداً موحداً من حرفين (lowercase) غير متعارض مع الأكواد الموجودة. */
export function suggestCategoryCode(
  nameOrSlug: string,
  takenCodes: ReadonlySet<string> = new Set(),
): string {
  const clean = nameOrSlug.trim();
  for (const [pattern, candidate] of ARABIC_CATEGORY_CODE_HINTS) {
    if (pattern.test(clean) && !takenCodes.has(candidate)) {
      return candidate;
    }
  }

  const ascii = clean
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
  const words = ascii.split(/\s+/).filter(Boolean);
  const candidates: string[] = [];

  if (words.length >= 2 && words[0]?.[0] && words[1]?.[0]) {
    candidates.push(`${words[0][0]}${words[1][0]}`);
  }
  const letters = ascii.replace(/[^a-z0-9]/g, "");
  if (letters.length >= 2) {
    candidates.push(letters.slice(0, 2));
    for (let i = 1; i < letters.length; i++) {
      candidates.push(`${letters[0]}${letters[i]}`);
    }
  }

  for (const c of candidates) {
    if (CATEGORY_CODE_REGEX.test(c) && !takenCodes.has(c)) return c;
  }

  const alphabet = "abcdefghijklmnopqrstuvwxyz";
  for (let i = 0; i < alphabet.length; i++) {
    for (let j = 0; j < alphabet.length; j++) {
      const code = `${alphabet[i]}${alphabet[j]}`;
      if (!takenCodes.has(code)) return code;
    }
  }
  return "ct";
}

/** يحوّل أي نص أو اسم خيار أو ماركة إلى مقطع إنجليزي آمن (lowercase + hyphens فقط). */
export function slugifyAsciiToken(raw: string, fallback = "item"): string {
  const mapped = raw
    .trim()
    .toLowerCase()
    .replace(/أحمر|احمر/g, "red")
    .replace(/وردي|زهري/g, "pink")
    .replace(/أسود|اسود/g, "black")
    .replace(/أبيض|ابيض/g, "white")
    .replace(/ذهبي/g, "gold")
    .replace(/فضي/g, "silver")
    .replace(/بني/g, "brown")
    .replace(/بيج|نيود/g, "nude")
    .replace(/عنابي/g, "burgundy")
    .replace(/برتقالي|خوخي/g, "peach")
    .replace(/بنفسجي/g, "purple")
    .replace(/أزرق|ازرق/g, "blue")
    .replace(/أخضر|اخضر/g, "green")
    .replace(/مل/g, "ml")
    .replace(/جرام|جم/g, "g")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .replace(/-{2,}/g, "-");

  return mapped || fallback;
}

export function normalizeBrandSlug(raw: string): string {
  return slugifyAsciiToken(raw, "brand").slice(0, 64);
}

export function padSequenceIndex(index: number): string {
  const safe = Math.max(1, Math.min(999, Math.floor(Number.isFinite(index) ? index : 1)));
  return String(safe).padStart(2, "0");
}

function assertValidExt(ext: string): MediaOutputExtension {
  const clean = ext.trim().toLowerCase().replace(/^\./, "");
  if (clean === "webp" || clean === "svg" || clean === "gif") return clean;
  throw new Error(`الامتداد النهائي غير مسموح (${ext}) — يُسمح فقط بـ webp أو svg أو gif`);
}

export type BuiltMediaNaming = {
  entityType: MediaEntityType;
  folder: "products" | "categories" | "brands" | "banners";
  fileName: string;
  storagePath: string;
  skuCode: string | null;
  variantType: string | null;
  variantValue: string | null;
  isMain: boolean;
  sortOrder: number;
};

/**
 * 1) تسمية صور المنتجات وخياراتها:
 * - بدون قسم فرعي: `[cat]-pr-[XXXX]-[NN]-[role|variant].[ext]` -> `sk-pr-1001-01-main.webp`
 * - مع قسم فرعي: `[cat]-[sub]-pr-[XXXX]-[NN]-[role|variant].[ext]` -> `sk-sr-pr-1001-01-main.webp`
 * - مع خيار: `sk-sr-pr-1001-02-red.webp` أو `sk-sr-pr-1001-03-50ml.webp`
 */
export function buildProductMediaNaming(params: {
  categoryCode: string;
  subcategoryCode?: string | null | undefined;
  skuCode: string;
  sequenceIndex: number;
  isMain?: boolean | undefined;
  variantType?: "color" | "size" | "option" | null | undefined;
  variantValue?: string | null | undefined;
  ext?: MediaOutputExtension | undefined;
}): BuiltMediaNaming {
  const cat = normalizeCategoryCode(params.categoryCode);
  if (!cat) {
    throw new Error("كود القسم الرئيسي إلزامي ويجب أن يتكون من حرفين إنجليزيين صغيرين (مثل sk)");
  }
  const sub = params.subcategoryCode ? normalizeCategoryCode(params.subcategoryCode) : null;
  if (params.subcategoryCode && !sub) {
    throw new Error("كود القسم الفرعي يجب أن يتكون من حرفين إنجليزيين صغيرين (مثل sr)");
  }

  const skuCode = normalizeSkuCode(params.skuCode);
  if (!skuCode) {
    throw new Error(`رمز المنتج SKU غير صالح (${params.skuCode}) — الصيغة المعتمدة PR-1001`);
  }
  const digits = extractSkuDigits(skuCode);
  const seq = padSequenceIndex(params.sequenceIndex);
  const ext = assertValidExt(params.ext ?? "webp");

  const cleanVariant = params.variantValue ? slugifyAsciiToken(params.variantValue, "") : "";
  const isMain = Boolean(params.isMain && !cleanVariant);
  const suffix = cleanVariant ? cleanVariant : isMain ? "main" : "gallery";

  const parts = sub
    ? [cat, sub, "pr", digits, seq, suffix]
    : [cat, "pr", digits, seq, suffix];
  const fileName = `${parts.join("-")}.${ext}`;

  const inferredVariantType = cleanVariant
    ? (params.variantType ?? inferVariantTypeFromToken(cleanVariant))
    : null;

  return {
    entityType: "product",
    folder: "products",
    fileName,
    storagePath: `products/${fileName}`,
    skuCode,
    variantType: inferredVariantType,
    variantValue: cleanVariant || null,
    isMain,
    sortOrder: Math.max(0, Math.floor(params.sequenceIndex) - 1),
  };
}

/**
 * 2) تسمية صور الأقسام (`cat`):
 * - رئيسي: `cat-[cat]-main.webp` | `cat-[cat]-cover.webp`
 * - فرعي: `cat-[cat]-[sub]-main.webp` | `cat-[cat]-[sub]-cover.webp`
 */
export function buildCategoryMediaNaming(params: {
  categoryCode: string;
  subcategoryCode?: string | null | undefined;
  slot: "main" | "cover";
  ext?: MediaOutputExtension | undefined;
}): BuiltMediaNaming {
  const cat = normalizeCategoryCode(params.categoryCode);
  if (!cat) {
    throw new Error("كود القسم الرئيسي إلزامي ويجب أن يتكون من حرفين إنجليزيين (مثل sk)");
  }
  const sub = params.subcategoryCode ? normalizeCategoryCode(params.subcategoryCode) : null;
  if (params.subcategoryCode && !sub) {
    throw new Error("كود القسم الفرعي يجب أن يتكون من حرفين إنجليزيين (مثل sr)");
  }
  const ext = assertValidExt(params.ext ?? "webp");
  const fileName = sub
    ? `cat-${cat}-${sub}-${params.slot}.${ext}`
    : `cat-${cat}-${params.slot}.${ext}`;

  return {
    entityType: "category",
    folder: "categories",
    fileName,
    storagePath: `categories/${fileName}`,
    skuCode: null,
    variantType: null,
    variantValue: null,
    isMain: params.slot === "main",
    sortOrder: params.slot === "main" ? 0 : 1,
  };
}

/**
 * 3) تسمية صور الماركات (`br`):
 * - `br-[brand-slug]-logo.webp` (أو `.svg`) | `br-[brand-slug]-cover.webp`
 */
export function buildBrandMediaNaming(params: {
  brandSlug: string;
  slot: "logo" | "cover";
  ext?: MediaOutputExtension | undefined;
}): BuiltMediaNaming {
  const slug = normalizeBrandSlug(params.brandSlug);
  const ext = assertValidExt(params.ext ?? "webp");
  const fileName = `br-${slug}-${params.slot}.${ext}`;
  return {
    entityType: "brand",
    folder: "brands",
    fileName,
    storagePath: `brands/${fileName}`,
    skuCode: null,
    variantType: null,
    variantValue: null,
    isMain: params.slot === "logo",
    sortOrder: params.slot === "logo" ? 0 : 1,
  };
}

/**
 * 4) تسمية صور البانرات (`bn`):
 * - `bn-[slot]-[NN]-desktop.webp` | `bn-[slot]-[NN]-mobile.webp` | `bn-promo-01.webp`
 */
export function buildBannerMediaNaming(params: {
  slot: string;
  sequenceIndex: number;
  viewport?: "desktop" | "mobile" | null | undefined;
  ext?: MediaOutputExtension | undefined;
}): BuiltMediaNaming {
  const cleanSlot = slugifyAsciiToken(params.slot, "home-hero").slice(0, 40);
  const seq = padSequenceIndex(params.sequenceIndex);
  const ext = assertValidExt(params.ext ?? "webp");
  const fileName = params.viewport
    ? `bn-${cleanSlot}-${seq}-${params.viewport}.${ext}`
    : `bn-${cleanSlot}-${seq}.${ext}`;

  return {
    entityType: "banner",
    folder: "banners",
    fileName,
    storagePath: `banners/${fileName}`,
    skuCode: null,
    variantType: params.viewport ?? null,
    variantValue: null,
    isMain: params.viewport !== "mobile",
    sortOrder: Math.max(0, Math.floor(params.sequenceIndex) - 1),
  };
}

const SIZE_TOKEN_PATTERN =
  /^(?:[0-9]+(?:ml|g|gr|kg|l|oz|cm|mm|pcs)|xxs|xs|s|m|l|xl|xxl|xxxl|mini|travel|full|standard|small|medium|large)$/i;

const COLOR_TOKEN_SET = new Set([
  "red",
  "pink",
  "rose",
  "nude",
  "beige",
  "brown",
  "black",
  "white",
  "gold",
  "silver",
  "bronze",
  "peach",
  "coral",
  "berry",
  "burgundy",
  "mauve",
  "plum",
  "purple",
  "violet",
  "blue",
  "navy",
  "green",
  "olive",
  "ivory",
  "sand",
  "honey",
  "caramel",
  "mocha",
  "espresso",
  "natural",
  "fair",
  "light",
  "warm",
  "cool",
  "deep",
  "clear",
]);

export function inferVariantTypeFromToken(token: string): "color" | "size" | "option" {
  const clean = token.trim().toLowerCase();
  if (SIZE_TOKEN_PATTERN.test(clean)) return "size";
  if (COLOR_TOKEN_SET.has(clean)) return "color";
  if (/^[0-9]+(?:ml|g|oz|l)$/i.test(clean)) return "size";
  return "color";
}

export type ParsedProductMediaFilename = {
  categoryCode: string;
  subcategoryCode: string | null;
  skuCode: string;
  sequenceIndex: number;
  suffix: string;
  isMain: boolean;
  variantType: "color" | "size" | "option" | null;
  variantValue: string | null;
  ext: MediaOutputExtension;
};

/**
 * يحلل اسم ملف منتج مفهرس (أو اسم ملف مرفوع يحمل لاحقة خيار مثل `-red` أو `-50ml`)
 * لاستخراج رمز الـ SKU والربط التلقائي للخيار المطابق (`Variant Auto-Linking`).
 */
export function parseProductMediaFilename(rawFileName: string): ParsedProductMediaFilename | null {
  const base = rawFileName.split("/").pop()?.trim().toLowerCase() ?? "";
  // مطابقة الصيغة القياسية الكاملة: [cat](-[sub])?-pr-[digits]-[seq](-[suffix])?.[ext]
  const fullMatch =
    /^([a-z0-9]{2})(?:-([a-z0-9]{2}))?-pr-([0-9]{4,})-([0-9]{2,3})(?:-([a-z0-9-]+))?\.(webp|svg|gif)$/.exec(
      base,
    );
  if (!fullMatch) return null;

  const categoryCode = fullMatch[1]!;
  const subcategoryCode = fullMatch[2] ?? null;
  const skuDigits = fullMatch[3]!;
  const sequenceIndex = Number(fullMatch[4]!);
  const suffix = fullMatch[5] ?? "gallery";
  const ext = fullMatch[6] as MediaOutputExtension;

  const isMain = suffix === "main";
  const isReserved = suffix === "main" || suffix === "gallery" || suffix === "thumb";

  return {
    categoryCode,
    subcategoryCode,
    skuCode: `PR-${skuDigits}`,
    sequenceIndex,
    suffix,
    isMain,
    variantType: isReserved ? null : inferVariantTypeFromToken(suffix),
    variantValue: isReserved ? null : suffix,
    ext,
  };
}

/**
 * يستخرج لاحقة خيار اختيارية من اسم الملف الأصلي الذي يرفعه المشرف
 * (مثال: `serum-50ml.jpg` -> `{ variantType: 'size', variantValue: '50ml' }`,
 * أو `lipstick-red.png` -> `{ variantType: 'color', variantValue: 'red' }`).
 */
export function extractVariantHintFromOriginalFilename(
  originalFilename: string,
): { variantType: "color" | "size" | "option"; variantValue: string } | null {
  const parsedStandard = parseProductMediaFilename(originalFilename);
  if (parsedStandard?.variantValue && parsedStandard.variantType) {
    return {
      variantType: parsedStandard.variantType,
      variantValue: parsedStandard.variantValue,
    };
  }

  const base = originalFilename
    .split(/[/\\]/)
    .pop()
    ?.replace(/\.[^.]+$/, "")
    .trim()
    .toLowerCase();
  if (!base) return null;

  const tokens = base
    .split(/[-_\s]+/)
    .map((t) => slugifyAsciiToken(t, ""))
    .filter(Boolean);
  if (tokens.length === 0) return null;

  const last = tokens[tokens.length - 1]!;
  if (last === "main" || last === "cover" || last === "gallery" || /^[0-9]{1,2}$/.test(last)) {
    return null;
  }
  if (SIZE_TOKEN_PATTERN.test(last)) {
    return { variantType: "size", variantValue: last };
  }
  if (COLOR_TOKEN_SET.has(last)) {
    return { variantType: "color", variantValue: last };
  }
  return null;
}

export type OptionValueMatchCandidate = {
  id: string;
  name: string;
  sku?: string | null | undefined;
  code?: string | null | undefined;
};

/**
 * يطابق لاحقة الخيار المستخرجة من اسم الملف (`red`, `50ml`) مع قيم خيارات المنتج المخزّنة
 * لربط `public_url` تلقائياً بقيمة الخيار المناسبة.
 */
export function matchVariantOptionValue<T extends OptionValueMatchCandidate>(
  variantValue: string | null | undefined,
  options: ReadonlyArray<T>,
): T | null {
  if (!variantValue) return null;
  const target = slugifyAsciiToken(variantValue, "");
  if (!target) return null;
  const targetCompact = target.replace(/-/g, "");

  for (const opt of options) {
    const candidates = [
      slugifyAsciiToken(opt.name, ""),
      opt.sku ? slugifyAsciiToken(opt.sku, "") : "",
      opt.code ? slugifyAsciiToken(opt.code, "") : "",
      opt.name.trim().toLowerCase().replace(/\s+/g, ""),
    ].filter(Boolean);

    if (
      candidates.some((c) => {
        const compact = c.replace(/-/g, "");
        return (
          c === target ||
          compact === targetCompact ||
          c.endsWith(`-${target}`) ||
          c.includes(target) ||
          compact.includes(targetCompact)
        );
      })
    ) {
      return opt;
    }
  }
  return null;
}
