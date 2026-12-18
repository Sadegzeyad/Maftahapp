export type MediaDimensionSlot =
  | "product"
  | "category_icon"
  | "category_cover"
  | "brand_logo"
  | "brand_cover"
  | "banner_desktop"
  | "banner_mobile";

export type DimensionGuideSpec = {
  slot: MediaDimensionSlot;
  titleAr: string;
  recommendedWidth: number;
  recommendedHeight: number;
  minWidth: number;
  minHeight: number;
  ratioLabel: string;
  targetRatio: number;
  /** نسبة الانحراف المسموحة في نسبة العرض إلى الارتفاع قبل إطلاق تنبيه لطيف */
  ratioTolerance: number;
  maxFileSizeBytes: number;
  backgroundHintAr: string;
  namingExample: string;
  allowSvg: boolean;
  allowGif: boolean;
};

const MB = 1024 * 1024;

export const MEDIA_DIMENSION_GUIDES: Record<MediaDimensionSlot, DimensionGuideSpec> = {
  product: {
    slot: "product",
    titleAr: "صور المنتجات والخيارات",
    recommendedWidth: 1000,
    recommendedHeight: 1000,
    minWidth: 600,
    minHeight: 600,
    ratioLabel: "1:1 (مربع)",
    targetRatio: 1,
    ratioTolerance: 0.18,
    maxFileSizeBytes: 10 * MB,
    backgroundHintAr: "خلفية بيضاء أو شفافة لإبراز تفاصيل المنتج",
    namingExample: "sk-sr-pr-1001-01-main.webp",
    allowSvg: false,
    allowGif: false,
  },
  category_icon: {
    slot: "category_icon",
    titleAr: "أيقونة / صورة القسم الرئيسي والفرعي",
    recommendedWidth: 600,
    recommendedHeight: 600,
    minWidth: 400,
    minHeight: 400,
    ratioLabel: "1:1 (مربع)",
    targetRatio: 1,
    ratioTolerance: 0.18,
    maxFileSizeBytes: 5 * MB,
    backgroundHintAr: "صورة واضحة متمركزة في المنتصف",
    namingExample: "cat-sk-main.webp",
    allowSvg: false,
    allowGif: false,
  },
  category_cover: {
    slot: "category_cover",
    titleAr: "غلاف القسم (Category Cover)",
    recommendedWidth: 1600,
    recommendedHeight: 400,
    minWidth: 1200,
    minHeight: 300,
    ratioLabel: "4:1 (بانورامي عريض)",
    targetRatio: 4,
    ratioTolerance: 0.28,
    maxFileSizeBytes: 8 * MB,
    backgroundHintAr: "تصميم أفقي عريض بدون نصوص على الأطراف",
    namingExample: "cat-sk-cover.webp",
    allowSvg: false,
    allowGif: false,
  },
  brand_logo: {
    slot: "brand_logo",
    titleAr: "شعار الماركة (Brand Logo)",
    recommendedWidth: 400,
    recommendedHeight: 200,
    minWidth: 240,
    minHeight: 120,
    ratioLabel: "2:1 (أفقي)",
    targetRatio: 2,
    ratioTolerance: 0.45,
    maxFileSizeBytes: 2 * MB,
    backgroundHintAr: "خلفية شفافة (يُدعم .svg المعقّم أو .webp)",
    namingExample: "br-cerave-logo.webp",
    allowSvg: true,
    allowGif: false,
  },
  brand_cover: {
    slot: "brand_cover",
    titleAr: "غلاف صفحة الماركة (Brand Cover)",
    recommendedWidth: 1600,
    recommendedHeight: 450,
    minWidth: 1200,
    minHeight: 340,
    ratioLabel: "~3.5:1 (عريض)",
    targetRatio: 1600 / 450,
    ratioTolerance: 0.3,
    maxFileSizeBytes: 8 * MB,
    backgroundHintAr: "صورة عريضة تعكس هوية العلامة التجارية",
    namingExample: "br-cerave-cover.webp",
    allowSvg: false,
    allowGif: false,
  },
  banner_desktop: {
    slot: "banner_desktop",
    titleAr: "بانر الرئيسية للكمبيوتر (Desktop Hero)",
    recommendedWidth: 1920,
    recommendedHeight: 650,
    minWidth: 1440,
    minHeight: 480,
    ratioLabel: "3:1 (عريض للكمبيوتر)",
    targetRatio: 1920 / 650,
    ratioTolerance: 0.25,
    maxFileSizeBytes: 10 * MB,
    backgroundHintAr: "دقة عالية بعرض كامل (يدعم .gif للبانرات المتحركة)",
    namingExample: "bn-home-hero-01-desktop.webp",
    allowSvg: false,
    allowGif: true,
  },
  banner_mobile: {
    slot: "banner_mobile",
    titleAr: "بانر الرئيسية للجوال (Mobile Hero)",
    recommendedWidth: 800,
    recommendedHeight: 1000,
    minWidth: 600,
    minHeight: 750,
    ratioLabel: "4:5 (عمودي للجوال)",
    targetRatio: 800 / 1000,
    ratioTolerance: 0.25,
    maxFileSizeBytes: 8 * MB,
    backgroundHintAr: "تصميم عمودي متناسق مع شاشات الجوال",
    namingExample: "bn-home-hero-01-mobile.webp",
    allowSvg: false,
    allowGif: true,
  },
};

export type DimensionWarningCode = "undersized" | "aspect_ratio_mismatch" | "oversized_file";

export type DimensionEvaluation = {
  slot: MediaDimensionSlot;
  status: "optimal" | "warning";
  widthPx: number;
  heightPx: number;
  actualRatioLabel: string;
  recommendedLabel: string;
  codes: DimensionWarningCode[];
  warnings: string[];
};

export function formatAspectRatio(widthPx: number, heightPx: number): string {
  if (widthPx <= 0 || heightPx <= 0) return "غير محدد";
  const ratio = widthPx / heightPx;
  if (Math.abs(ratio - 1) < 0.06) return "1:1";
  if (Math.abs(ratio - 0.8) < 0.06) return "4:5";
  if (Math.abs(ratio - 2) < 0.1) return "2:1";
  if (Math.abs(ratio - 3) < 0.15) return "3:1";
  if (Math.abs(ratio - 4) < 0.15) return "4:1";
  return `${ratio.toFixed(2)}:1`;
}

/**
 * يقيّم أبعاد الصورة ونسبة العرض إلى الارتفاع مقارنةً بإرشادات المكان المخصص
 * ويطلق تحذيراً لطيفاً غير معطِّل عند صغر الدقة أو تشوّه النسبة.
 */
export function evaluateImageDimensions(
  slot: MediaDimensionSlot,
  widthPx: number,
  heightPx: number,
  fileSizeBytes?: number,
): DimensionEvaluation {
  const spec = MEDIA_DIMENSION_GUIDES[slot];
  const codes: DimensionWarningCode[] = [];
  const warnings: string[] = [];

  const recommendedLabel = `${spec.recommendedWidth} × ${spec.recommendedHeight} px`;
  const actualRatioLabel = formatAspectRatio(widthPx, heightPx);

  if (widthPx > 0 && heightPx > 0) {
    if (widthPx < spec.minWidth || heightPx < spec.minHeight) {
      codes.push("undersized");
      warnings.push(
        `دقة الصورة الحالية (${widthPx} × ${heightPx} px) أقل من الحد الموصى به (${spec.minWidth} × ${spec.minHeight} px) وقد تظهر غير حادة؛ المقاس المثالي هو ${recommendedLabel}.`,
      );
    }

    const actualRatio = widthPx / heightPx;
    const relativeDiff = Math.abs(actualRatio - spec.targetRatio) / spec.targetRatio;
    if (relativeDiff > spec.ratioTolerance) {
      codes.push("aspect_ratio_mismatch");
      warnings.push(
        `نسبة أبعاد الصورة (${actualRatioLabel}) تختلف عن النسبة المثالية (${spec.ratioLabel}) وقد تتعرض للاقتصاص.`,
      );
    }
  }

  if (typeof fileSizeBytes === "number" && fileSizeBytes > spec.maxFileSizeBytes) {
    codes.push("oversized_file");
    const maxMb = (spec.maxFileSizeBytes / MB).toFixed(0);
    const actualMb = (fileSizeBytes / MB).toFixed(1);
    warnings.push(`حجم الملف (${actualMb} MB) يتجاوز الحد المسموح (${maxMb} MB).`);
  }

  return {
    slot,
    status: warnings.length > 0 ? "warning" : "optimal",
    widthPx,
    heightPx,
    actualRatioLabel,
    recommendedLabel,
    codes,
    warnings,
  };
}

/**
 * يقرأ أبعاد ملف الصورة داخل المتصفح قبل إرساله للخادم لعرض تنبيه فوري للمشرف.
 */
export async function measureBrowserImageFile(
  file: File,
): Promise<{ width: number; height: number } | null> {
  if (typeof window === "undefined") return null;

  if (file.type === "image/svg+xml" || file.name.toLowerCase().endsWith(".svg")) {
    try {
      const text = await file.text();
      const vb = /viewBox\s*=\s*["']\s*[\d.-]+\s+[\d.-]+\s+([\d.]+)\s+([\d.]+)\s*["']/i.exec(text);
      if (vb?.[1] && vb[2]) {
        const width = Math.round(Number(vb[1]));
        const height = Math.round(Number(vb[2]));
        if (width > 0 && height > 0) return { width, height };
      }
      const wMatch = /\bwidth\s*=\s*["']\s*([\d.]+)/i.exec(text);
      const hMatch = /\bheight\s*=\s*["']\s*([\d.]+)/i.exec(text);
      if (wMatch?.[1] && hMatch?.[1]) {
        const width = Math.round(Number(wMatch[1]));
        const height = Math.round(Number(hMatch[1]));
        if (width > 0 && height > 0) return { width, height };
      }
      return { width: 400, height: 200 };
    } catch {
      return null;
    }
  }

  return new Promise((resolve) => {
    const objectUrl = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      const dims = { width: img.naturalWidth, height: img.naturalHeight };
      URL.revokeObjectURL(objectUrl);
      resolve(dims);
    };
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      resolve(null);
    };
    img.src = objectUrl;
  });
}
