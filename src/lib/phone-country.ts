export type PhoneCountryCode = "YE" | "SA";

export interface PhoneCountryMeta {
  code: PhoneCountryCode;
  dial: string;
  dialDigits: string;
  name: string;
  shortName: string;
  flag: string;
  placeholder: string;
  localLength: number;
  startsWith: string;
  example: string;
}

export const PHONE_COUNTRIES: Record<PhoneCountryCode, PhoneCountryMeta> = {
  YE: {
    code: "YE",
    dial: "+967",
    dialDigits: "967",
    name: "اليمن",
    shortName: "اليمن",
    flag: "🇾🇪",
    placeholder: "77XXXXXXX",
    localLength: 9,
    startsWith: "7",
    example: "771234567",
  },
  SA: {
    code: "SA",
    dial: "+966",
    dialDigits: "966",
    name: "السعودية",
    shortName: "السعودية",
    flag: "🇸🇦",
    placeholder: "5XXXXXXXX",
    localLength: 9,
    startsWith: "5",
    example: "551234567",
  },
};

export const PHONE_COUNTRY_LIST: readonly PhoneCountryMeta[] = [
  PHONE_COUNTRIES.YE,
  PHONE_COUNTRIES.SA,
];

/** تحويل الأرقام المشرقية/الفارسية والرموز الخفية إلى أرقام لاتينية قياسية */
export function toWesternPhoneDigits(input?: string | null): string {
  return (input || "")
    .replace(/[٠-٩]/g, (d) => String("٠١٢٣٤٥٦٧٨٩".indexOf(d)))
    .replace(/[۰-۹]/g, (d) => String("۰۱۲۳۴۵۶۷۸۹".indexOf(d)))
    .replace(/[\u200B-\u200F\u202A-\u202E\u2060-\u206F\uFEFF]/g, "");
}

/** تحويل الأرقام اللاتينية إلى أرقام مشرقية عربية */
export function toEasternPhoneDigits(input?: string | null): string {
  return (input || "").replace(/\d/g, (d) => "٠١٢٣٤٥٦٧٨٩"[parseInt(d, 10)] ?? d);
}

/** استخراج الأرقام فقط بعد توحيد الأرقام المشرقية واللاتينية */
export function stripToDigits(input?: string | null): string {
  return toWesternPhoneDigits(input).replace(/[^\d]/g, "");
}

/** كشف الدولة من البادئة الدولية أو نمط الرقم المحلي (اليمن +967 أو السعودية +966) */
export function detectPhoneCountry(
  raw?: string | null,
  fallback: PhoneCountryCode = "YE",
): PhoneCountryCode {
  const digits = stripToDigits(raw);
  if (!digits) return fallback;
  if (digits.startsWith("00966") || digits.startsWith("966")) return "SA";
  if (digits.startsWith("00967") || digits.startsWith("967")) return "YE";
  if (digits.startsWith("05")) return "SA";
  if (digits.startsWith("07")) return "YE";
  if (digits.startsWith("5") && digits.length >= 2) return "SA";
  if (digits.startsWith("7") && digits.length >= 2) return "YE";
  return fallback;
}

/** هل يحتوي الرقم صراحةً على مفتاح دولة يمني أو سعودي؟ */
export function detectExplicitCountryPrefix(raw?: string | null): PhoneCountryCode | null {
  const digits = stripToDigits(raw);
  if (digits.startsWith("00966") || digits.startsWith("966")) return "SA";
  if (digits.startsWith("00967") || digits.startsWith("967")) return "YE";
  return null;
}

/** استخراج الرقم المحلي (بدون مفتاح الدولة وبدون الصفر البادئ) */
export function extractLocalPhone(
  raw?: string | null,
  country?: PhoneCountryCode,
): string {
  const digits = stripToDigits(raw);
  if (!digits) return "";
  const explicit = detectExplicitCountryPrefix(raw);
  const target = explicit ?? country ?? detectPhoneCountry(raw);
  let rest = digits;
  if (target === "SA") {
    if (rest.startsWith("00966")) rest = rest.slice(5);
    else if (rest.startsWith("966")) rest = rest.slice(3);
  } else {
    if (rest.startsWith("00967")) rest = rest.slice(5);
    else if (rest.startsWith("967")) rest = rest.slice(3);
  }
  rest = rest.replace(/^0+/, "");
  return rest;
}

/** تنسيق الرقم بصيغة دولية نظيفة مثل +967771234567 أو +966551234567 */
export function formatInternationalPhone(
  country: PhoneCountryCode,
  localRaw: string,
): string {
  const local = extractLocalPhone(localRaw, country).slice(0, 10);
  if (!local) return "";
  return `${PHONE_COUNTRIES[country].dial}${local}`;
}

/** تنسيق عرض مقروء للرقم مثل +967 771 234 567 أو +966 551 234 567 */
export function formatPhoneDisplay(raw?: string | null): string {
  if (!raw || !raw.trim()) return "";
  const explicit = detectExplicitCountryPrefix(raw);
  const country = explicit ?? detectPhoneCountry(raw);
  const local = extractLocalPhone(raw, country);
  if (!local) return raw.trim();
  const dial = PHONE_COUNTRIES[country].dial;
  if (local.length === 9) {
    return `${dial} ${local.slice(0, 3)} ${local.slice(3, 6)} ${local.slice(6)}`;
  }
  return `${dial} ${local}`;
}

/** توحيد الرقم إلى صيغة قياسية بدون علامة + (9677XXXXXXXX أو 9665XXXXXXXX) للتخزين والمطابقة */
export function normalizePhoneCanonical(
  raw?: string | null,
  fallbackCountry: PhoneCountryCode = "YE",
): string {
  const digits = stripToDigits(raw);
  if (!digits) return "";
  const explicit = detectExplicitCountryPrefix(raw);
  const country = explicit ?? detectPhoneCountry(raw, fallbackCountry);
  const local = extractLocalPhone(raw, country);
  if (!local) return digits;
  if (country === "SA" && (explicit === "SA" || local.startsWith("5"))) {
    return `966${local}`;
  }
  if (country === "YE" && (explicit === "YE" || local.startsWith("7"))) {
    return `967${local}`;
  }
  return `${PHONE_COUNTRIES[country].dialDigits}${local}`;
}

export type PhoneValidationResult =
  | {
      ok: true;
      country: PhoneCountryCode;
      local: string;
      e164: string;
      canonical: string;
      display: string;
    }
  | {
      ok: false;
      error: string;
    };

/** تحقق صارم من رقم الجوال اليمني (+967) أو السعودي (+966) */
export function validateYemenSaudiPhone(
  raw?: string | null,
  preferredCountry?: PhoneCountryCode,
): PhoneValidationResult {
  const trimmed = (raw ?? "").trim();
  if (!trimmed) {
    return { ok: false, error: "يرجى إدخال رقم الجوال" };
  }

  const explicit = detectExplicitCountryPrefix(trimmed);
  const country = explicit ?? preferredCountry ?? detectPhoneCountry(trimmed);
  const local = extractLocalPhone(trimmed, country);

  if (!local) {
    return { ok: false, error: "يرجى إدخال رقم الجوال بشكل صحيح" };
  }

  const meta = PHONE_COUNTRIES[country];
  if (!local.startsWith(meta.startsWith)) {
    return {
      ok: false,
      error:
        country === "YE"
          ? "رقم الجوال اليمني يبدأ بالرقم 7 (مثال: 77XXXXXXX)"
          : "رقم الجوال السعودي يبدأ بالرقم 5 (مثال: 5XXXXXXXX)",
    };
  }

  if (local.length !== meta.localLength) {
    return {
      ok: false,
      error:
        country === "YE"
          ? "رقم الجوال اليمني يتكون من 9 أرقام بعد +967"
          : "رقم الجوال السعودي يتكون من 9 أرقام بعد +966",
    };
  }

  const canonical = `${meta.dialDigits}${local}`;
  const e164 = `${meta.dial}${local}`;
  const display = `${meta.dial} ${local.slice(0, 3)} ${local.slice(3, 6)} ${local.slice(6)}`;

  return {
    ok: true,
    country,
    local,
    e164,
    canonical,
    display,
  };
}

/** توليد كافة الصيغ الممكنة للرقم (يمني أو سعودي، لاتيني ومشرقي) للبحث في قاعدة البيانات */
export function phoneLookupVariants(raw?: string | null): string[] {
  if (!raw || !raw.trim()) return [];
  const trimmed = raw.trim();
  const digits = stripToDigits(trimmed);
  const country = detectExplicitCountryPrefix(trimmed) ?? detectPhoneCountry(trimmed);
  const local = extractLocalPhone(trimmed, country);
  const canonical = normalizePhoneCanonical(trimmed, country);
  const dialDigits = PHONE_COUNTRIES[country].dialDigits;

  const base = new Set<string>([
    trimmed,
    digits,
    canonical,
    `+${canonical}`,
    `00${canonical}`,
  ]);

  if (local) {
    base.add(local);
    base.add(`0${local}`);
    base.add(`${dialDigits}${local}`);
    base.add(`+${dialDigits}${local}`);
    base.add(`00${dialDigits}${local}`);
    if (local.length === 9) {
      base.add(`+${dialDigits} ${local}`);
      base.add(`+${dialDigits} ${local.slice(0, 3)} ${local.slice(3, 6)} ${local.slice(6)}`);
    }
  }

  const all: string[] = [];
  for (const item of base) {
    if (!item) continue;
    all.push(item);
    const eastern = toEasternPhoneDigits(item);
    if (eastern !== item) all.push(eastern);
  }
  return Array.from(new Set(all));
}

/** مقارنة موثوقة بين رقمين (تدعم +967 و +966 والأرقام المشرقية والفراغات دون خلط بين الدولتين) */
export function areSamePhone(phoneA?: string | null, phoneB?: string | null): boolean {
  if (!phoneA || !phoneB) return false;
  const digitsA = stripToDigits(phoneA);
  const digitsB = stripToDigits(phoneB);
  if (!digitsA || !digitsB) return false;
  if (digitsA === digitsB) return true;

  const countryA = detectExplicitCountryPrefix(phoneA) ?? detectPhoneCountry(phoneA);
  const countryB = detectExplicitCountryPrefix(phoneB) ?? detectPhoneCountry(phoneB);
  if (countryA !== countryB) return false;

  const normA = normalizePhoneCanonical(phoneA, countryA);
  const normB = normalizePhoneCanonical(phoneB, countryB);
  if (normA && normB && normA === normB) return true;

  const localA = extractLocalPhone(phoneA, countryA);
  const localB = extractLocalPhone(phoneB, countryB);
  return localA.length >= 8 && localA === localB;
}
