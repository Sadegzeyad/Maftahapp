export type CurrencyLike = {
  code: string;
  name?: string | null;
  symbol?: string | null;
};

export type CurrencyDisplayBadge = {
  /** Three-letter ISO-style display code shown in the switcher (e.g. YER, SAR, USD) */
  displayCode: string;
  /** Optional small superscript tag (e.g. "NEW" for New Yemeni Rial) */
  badge: "NEW" | null;
  /** Human-readable currency name shown in the dropdown list */
  label: string;
};

const NEW_YER_CODE_RE =
  /^(YER[_-]?NEW|NEW[_-]?YER|YER2|YER[_-]?S|YER[_-]?SOUTH|YER[_-]?ADEN|YERN)$/;
const NEW_YER_NAME_RE = /(جديد|جديدة|عدن|الجنوب|جنوبي|\bnew\b)/i;
const YEMENI_NAME_RE = /(يمني|اليمني|\byer\b|\byemeni\b)/i;

/**
 * Normalizes any database currency record into a compact 3-letter header badge.
 * Detects "ريال يمني جديد" regardless of backend code naming (YER_NEW, YER2, NEW_YER, etc.)
 * so it displays "NEW" stacked cleanly above "YER".
 */
export function getCurrencyDisplayBadge(currency: CurrencyLike): CurrencyDisplayBadge {
  const rawCode = (currency.code || "").trim().toUpperCase();
  const rawName = (currency.name || "").trim();

  const isYemeni =
    rawCode.startsWith("YER") || rawCode === "NEW_YER" || YEMENI_NAME_RE.test(rawName);
  const isNewYemeni =
    NEW_YER_CODE_RE.test(rawCode) ||
    (isYemeni &&
      (NEW_YER_NAME_RE.test(rawName) || rawCode.includes("NEW") || rawCode.endsWith("2")));

  if (isNewYemeni) {
    return {
      displayCode: "YER",
      badge: "NEW",
      label: rawName || "ريال يمني جديد",
    };
  }

  if (isYemeni) {
    return {
      displayCode: "YER",
      badge: null,
      label: rawName || "ريال يمني",
    };
  }

  if (rawCode === "SAR" || rawCode.startsWith("SAR")) {
    return {
      displayCode: "SAR",
      badge: null,
      label: rawName || "ريال سعودي",
    };
  }

  if (rawCode === "USD" || rawCode.startsWith("USD")) {
    return {
      displayCode: "USD",
      badge: null,
      label: rawName || "دولار أمريكي",
    };
  }

  const cleanAlpha = rawCode.replace(/[^A-Z]/g, "");
  const displayCode = (cleanAlpha.slice(0, 3) || rawCode.slice(0, 3) || "YER").toUpperCase();

  return {
    displayCode,
    badge: null,
    label: rawName || displayCode,
  };
}
