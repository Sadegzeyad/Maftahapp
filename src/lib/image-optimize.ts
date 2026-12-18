import { supabase } from "@/integrations/supabase/client";
import { compressImage } from "@/lib/image-compress";
import { uploadImage } from "@/lib/admin";
import { isAllowedPublicFolder, normalizeMediaPath } from "@/lib/media-url";

const PRIMARY_BUCKET = "store-images";
const PUBLIC_BUCKET = "store-media";

async function downloadFromStoreBuckets(path: string): Promise<Blob | null> {
  const first = await supabase.storage.from(PRIMARY_BUCKET).download(path);
  if (!first.error && first.data) return first.data;
  const second = await supabase.storage.from(PUBLIC_BUCKET).download(path);
  if (!second.error && second.data) return second.data;
  return null;
}

/**
 * يحوّل صورة مخزّنة (مثل مخرجات الذكاء الاصطناعي بصيغة PNG) إلى WebP مضغوط
 * لتقليل الحجم وتسريع المتجر. يعيد المسار الأصلي عند تعذّر التحويل.
 * ملاحظة أمان: لا يحذف الملف القديم أبداً قبل تحديث قاعدة البيانات؛ التنظيف يتم لاحقاً عبر مدقق الوسائط.
 */
export async function webpifyStoredImage(path: string, folder?: string): Promise<string> {
  if (!path || path.startsWith("http")) return path;
  const normalized = normalizeMediaPath(path);
  if (!normalized) return path;

  try {
    const data = await downloadFromStoreBuckets(normalized);
    if (!data) return path;
    const parts = normalized.split("/");
    const fallbackFolder = parts.length > 1 ? parts[0]! : "products";
    const detectedFolder =
      folder && isAllowedPublicFolder(folder)
        ? folder
        : isAllowedPublicFolder(fallbackFolder)
          ? fallbackFolder
          : "products";
    const name = parts.pop() ?? "image.png";
    let mime = data.type;
    if (!mime || mime === "application/octet-stream") {
      const ext = name.split(".").pop()?.toLowerCase();
      if (ext === "png") mime = "image/png";
      else if (ext === "jpg" || ext === "jpeg") mime = "image/jpeg";
      else if (ext === "webp") mime = "image/webp";
      else mime = "image/png";
    }
    const file = new File([data], name, { type: mime });
    const limit = detectedFolder === "products" || detectedFolder === "variants" ? 900 : 1400;
    if (name.endsWith(".webp")) {
      const bmp = await createImageBitmap(data);
      const big = Math.max(bmp.width, bmp.height);
      bmp.close();
      if (big <= limit) return normalized; // مضغوطة مسبقاً بالحد الصحيح
    }
    const optimized = await compressImage(file, { maxSize: limit, quality: 0.8 });
    if (optimized.type !== "image/webp" && !optimized.name.endsWith(".webp")) return path;
    const newPath = await uploadImage(optimized, detectedFolder);
    // لا يتم استدعاء removeImage هنا إطلاقاً لحماية سلامة البيانات حتى تكتمل تحديثات قاعدة البيانات.
    return newPath;
  } catch {
    return path;
  }
}
