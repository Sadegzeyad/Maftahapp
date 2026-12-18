export type DetectedMediaFormat =
  | "jpeg"
  | "png"
  | "webp"
  | "gif"
  | "bmp"
  | "tiff"
  | "heic"
  | "avif"
  | "svg";

export const MAX_DAM_UPLOAD_BYTES = 10 * 1024 * 1024; // 10 MB

export const SUPPORTED_RASTER_INPUT_FORMATS = new Set<DetectedMediaFormat>([
  "jpeg",
  "png",
  "webp",
  "bmp",
  "tiff",
  "heic",
  "avif",
]);

function ascii(bytes: Uint8Array, start: number, len: number): string {
  if (bytes.length < start + len) return "";
  let out = "";
  for (let i = start; i < start + len; i++) {
    out += String.fromCharCode(bytes[i]!);
  }
  return out;
}

/**
 * يفحص البصمة الحقيقية (Magic Bytes) لملف الصورة دون الوثوق بالامتداد أو Content-Type المرسل من العميل.
 */
export function detectMediaFormatFromBytes(bytes: Uint8Array): DetectedMediaFormat | null {
  if (bytes.length < 4) return null;

  // JPEG: FF D8 FF
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return "jpeg";
  }

  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    bytes.length >= 8 &&
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47 &&
    bytes[4] === 0x0d &&
    bytes[5] === 0x0a &&
    bytes[6] === 0x1a &&
    bytes[7] === 0x0a
  ) {
    return "png";
  }

  // WebP: RIFF....WEBP
  if (bytes.length >= 12 && ascii(bytes, 0, 4) === "RIFF" && ascii(bytes, 8, 4) === "WEBP") {
    return "webp";
  }

  // GIF: GIF87a or GIF89a
  if (bytes.length >= 6) {
    const hdr = ascii(bytes, 0, 6);
    if (hdr === "GIF87a" || hdr === "GIF89a") return "gif";
  }

  // BMP: 42 4D ("BM")
  if (bytes[0] === 0x42 && bytes[1] === 0x4d) {
    return "bmp";
  }

  // TIFF: II*\0 or MM\0*
  if (
    (bytes[0] === 0x49 && bytes[1] === 0x49 && bytes[2] === 0x2a && bytes[3] === 0x00) ||
    (bytes[0] === 0x4d && bytes[1] === 0x4d && bytes[2] === 0x00 && bytes[3] === 0x2a)
  ) {
    return "tiff";
  }

  // ISO BMFF (HEIC / HEIF / AVIF): ....ftyp[brand]
  if (bytes.length >= 12 && ascii(bytes, 4, 4) === "ftyp") {
    const brand = ascii(bytes, 8, 4).toLowerCase();
    if (["avif", "avis"].includes(brand)) return "avif";
    if (["heic", "heix", "hevc", "hevx", "heim", "heis", "mif1", "msf1"].includes(brand)) {
      return "heic";
    }
  }

  // SVG (XML/Text)
  const headText = new TextDecoder("utf-8", { fatal: false })
    .decode(bytes.subarray(0, Math.min(bytes.length, 1024)))
    .replace(/^\uFEFF/, "")
    .trimStart();
  if (/^(?:<\?xml[^>]*>\s*)?(?:<!--[\s\S]*?-->\s*)*<svg[\s>]/i.test(headText)) {
    return "svg";
  }

  return null;
}

/**
 * يعقّم ملفات SVG المتجهة (لشعارات الماركات) بإزالة أي كود تنفيذي أو روابط خارجية أو كيانات XML خطرة.
 */
export function sanitizeSvgMarkup(rawSvg: string): { sanitized: string; widthPx: number; heightPx: number } {
  const trimmed = rawSvg.replace(/^\uFEFF/, "").trim();
  if (!/<svg[\s>]/i.test(trimmed)) {
    throw new Error("ملف SVG غير صالح: لا يحتوي على عنصر <svg>");
  }
  if (/<!ENTITY\b/i.test(trimmed) || /<!DOCTYPE\b/i.test(trimmed)) {
    throw new Error("ملف SVG مرفوض أمنياً: يحتوي على تعريفات DOCTYPE/ENTITY غير مسموحة");
  }

  let clean = trimmed
    // إزالة العناصر النشطة والخطرة بالكامل
    .replace(/<(script|foreignObject|iframe|object|embed|applet|meta|link|base)\b[^>]*>[\s\S]*?<\/\1>/gi, "")
    .replace(/<(script|foreignObject|iframe|object|embed|applet|meta|link|base)\b[^>]*\/?>/gi, "")
    // إزالة سمات الأحداث on* مثل onload / onclick / onerror
    .replace(/\s+on[a-z0-9_-]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, "")
    // إزالة روابط javascript: أو vbscript: أو data:text/html
    .replace(
      /\s+(?:xlink:)?href\s*=\s*(?:"\s*(?:javascript:|vbscript:|data:text\/html|https?:\/\/)[^"]*"|'\s*(?:javascript:|vbscript:|data:text\/html|https?:\/\/)[^']*')/gi,
      "",
    )
    // إزالة أي استدعاء expression(...) أو url(http...) داخل CSS inline
    .replace(/url\(\s*['"]?\s*(?:https?:|javascript:|data:text\/html)[^)]*\)/gi, "none");

  // فحص نهائي للتأكد من خلو النتيجة من أي أثر خطر
  if (
    /<script\b/i.test(clean) ||
    /<foreignObject\b/i.test(clean) ||
    /\son[a-z]+\s*=/i.test(clean) ||
    /javascript\s*:/i.test(clean)
  ) {
    throw new Error("تعذر تعقيم ملف SVG بالكامل؛ تم رفضه لحماية المتجر");
  }

  clean = clean.trim();

  let widthPx = 400;
  let heightPx = 200;
  const vb = /viewBox\s*=\s*["']\s*[\d.-]+\s+[\d.-]+\s+([\d.]+)\s+([\d.]+)\s*["']/i.exec(clean);
  if (vb?.[1] && vb[2]) {
    const w = Math.round(Number(vb[1]));
    const h = Math.round(Number(vb[2]));
    if (w > 0 && h > 0) {
      widthPx = w;
      heightPx = h;
    }
  } else {
    const wMatch = /\bwidth\s*=\s*["']\s*([\d.]+)/i.exec(clean);
    const hMatch = /\bheight\s*=\s*["']\s*([\d.]+)/i.exec(clean);
    if (wMatch?.[1] && hMatch?.[1]) {
      const w = Math.round(Number(wMatch[1]));
      const h = Math.round(Number(hMatch[1]));
      if (w > 0 && h > 0) {
        widthPx = w;
        heightPx = h;
      }
    }
  }

  return { sanitized: clean, widthPx, heightPx };
}

/**
 * يمنع تماماً تخزين صور Base64 أو روابط blob/مؤقتة في قاعدة البيانات.
 */
export function assertNotBase64OrTempUrl(value: string | null | undefined, fieldLabel = "رابط الصورة"): void {
  if (!value) return;
  const trimmed = value.trim();
  if (/^(?:data:|blob:|file:|javascript:|vbscript:)/i.test(trimmed)) {
    throw new Error(`مرفوض: لا يُسمح بتخزين Base64 أو روابط مؤقتة في ${fieldLabel}`);
  }
}

/** يستخرج الامتداد الأصلي للملف بصيغة نظيفة (بدون نقطة وبأحرف صغيرة) لأغراض التدقيق في media_assets. */
export function extractOriginalExtension(filename: string, fallbackFormat: DetectedMediaFormat): string {
  const raw = filename.trim().split(".").pop()?.toLowerCase().replace(/[^a-z0-9]/g, "") ?? "";
  if (raw && raw.length <= 10 && raw !== filename.trim().toLowerCase()) {
    return raw;
  }
  return fallbackFormat === "jpeg" ? "jpg" : fallbackFormat;
}

/** يعقّم اسم الملف الأصلي قبل حفظه في عمود original_filename للتدقيق. */
export function sanitizeAuditFilename(rawFilename: string): string {
  const base = rawFilename.split(/[/\\]/).pop() ?? "upload";
  return base.replace(/[\r\n\0<>:"|?*]/g, "_").trim().slice(0, 250) || "upload";
}

/** يتحقق من سلامة مسار التخزين داخل حاوية store-media ويمنع Path Traversal تماماً. */
export function assertSafeStoreMediaPath(storagePath: string): string {
  const clean = storagePath.trim().replace(/^\/+/, "");
  if (
    !clean ||
    clean.includes("..") ||
    clean.includes("\\") ||
    /[\r\n\0]/.test(clean) ||
    !/^(?:products|categories|brands|banners)\/[a-z0-9-]+\.(?:webp|svg|gif)$/.test(clean)
  ) {
    throw new Error(`مسار تخزين غير صالح في حاوية store-media: ${storagePath}`);
  }
  return clean;
}
