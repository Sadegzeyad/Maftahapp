import { useCallback, useState } from "react";
import { ImageOff } from "lucide-react";
import { useSignedImages, type ImageSize } from "@/lib/store";
import { defaultProductImage } from "@/lib/images";
import { getOptimizedImageUrl, imageCandidates } from "@/lib/image-pipeline";

const LOGO = defaultProductImage;

export function SmartImage({
  paths,
  fallbackPaths,
  fallback,
  src: directSrc,
  alt,
  className = "",
  wrapperClassName,
  index = 0,
  eager = false,
  width,
  height,
  sizes,
  size,
}: {
  /** مقاس تصغير الخادم: card للبطاقات وdetail لصفحة المنتج؛ يرجع للأصل عند الفشل */
  size?: ImageSize;
  paths?: string[] | undefined;
  /** مسارات تخزين احتياطية متدرجة (مثل: باقي صور المنتج ← صورة القسم ← غلاف القسم) تُحمَّل فقط عند غياب/فشل الأصل */
  fallbackPaths?: (string | null | undefined)[] | undefined;
  fallback?: string | undefined;
  /** رابط صورة جاهز عندما لا تكون الصورة مخزّنة داخل المتجر */
  src?: string | undefined;
  alt: string;
  className?: string;
  wrapperClassName?: string;
  index?: number;
  eager?: boolean;
  /** أبعاد تقريبية تمنع اهتزاز الصفحة أثناء التحميل وتساعد المتصفح على تخصيص المساحة */
  width?: number;
  height?: number;
  sizes?: string;
  /**
   * متوافق مع الاستدعاءات القديمة؛ لا يتم طلب ملفات المصغرات.
   */
  thumbnail?: boolean;
  /** متوافق مع الاستدعاءات القديمة؛ التحميل الأولي يعرض هيكلاً لا شعاراً. */
  progressive?: boolean;
}) {
  const original = paths?.[index];
  const cleanFallbacks = (fallbackPaths ?? [])
    .filter(
      (p): p is string => typeof p === "string" && p.trim().length > 0 && p.trim() !== original,
    )
    .map((p) => p.trim());
  const sizedQ = useSignedImages(size ? paths : undefined, size);
  const sizedSrc = size ? sizedQ.data?.[index] || "" : "";
  const identity = `${original ?? ""}|${directSrc ?? ""}|${cleanFallbacks.join(",")}|${fallback ?? ""}`;
  const [failures, setFailures] = useState<{ identity: string; urls: string[] }>({
    identity: "",
    urls: [],
  });
  const failed = failures.identity === identity ? failures.urls : [];
  const [loaded, setLoaded] = useState<{ identity: string; url: string } | null>(null);
  // The original is signed only when no size was requested or the resized copy failed.
  const sizedFailed = Boolean(sizedSrc && failed.includes(sizedSrc));
  const needOriginal = !size || (!sizedQ.isPending && !sizedSrc) || sizedFailed;
  const { data, isPending, isFetching } = useSignedImages(needOriginal ? paths : undefined);
  const rawSrc = data?.[index] || (original?.startsWith("http") ? original : directSrc) || "";
  const transformsEnabled = import.meta.env["VITE_SUPABASE_IMAGE_TRANSFORMS"] === "true";
  const primaryUrls = imageCandidates(
    sizedSrc,
    getOptimizedImageUrl(rawSrc, width, transformsEnabled),
    rawSrc,
  );
  const primaryExhausted =
    !original ||
    (primaryUrls.length > 0 && primaryUrls.every((url) => failed.includes(url))) ||
    (!sizedQ.isPending && !isPending && !isFetching && primaryUrls.length === 0);
  const needFallbacks = cleanFallbacks.length > 0 && primaryExhausted;
  const fallbackQ = useSignedImages(needFallbacks ? cleanFallbacks : undefined, size);
  const resolvedFallbackUrls = (fallbackQ.data ?? []).filter(Boolean);
  const waiting =
    (Boolean(size) && Boolean(original) && sizedQ.isPending && !failed.length) ||
    (Boolean(original) &&
      needOriginal &&
      !rawSrc &&
      (isPending || isFetching) &&
      (!sizedSrc || sizedFailed)) ||
    (needFallbacks && fallbackQ.isPending && resolvedFallbackUrls.length === 0);
  const candidates = imageCandidates(...primaryUrls, ...resolvedFallbackUrls, fallback, LOGO);
  const currentSrc = waiting ? "" : (candidates.find((url) => !failed.includes(url)) ?? "");
  const hasError = !waiting && !currentSrc;
  const isLoaded = loaded?.identity === identity && loaded.url === currentSrc;

  const imgRef = useCallback(
    (node: HTMLImageElement | null) => {
      if (node && node.complete && node.naturalWidth > 0 && currentSrc) {
        setLoaded((prev) =>
          prev?.identity === identity && prev.url === currentSrc
            ? prev
            : { identity, url: currentSrc },
        );
      }
    },
    [identity, currentSrc],
  );

  return (
    <div className={wrapperClassName ?? "relative h-full w-full overflow-hidden bg-secondary/30"}>
      {/* خلفية هيكلية ناعمة أثناء التحميل الأولي */}
      {!isLoaded && !hasError && (
        <div className="absolute inset-0 animate-pulse bg-muted/40" aria-hidden="true" />
      )}
      {hasError ? (
        <div
          role="img"
          aria-label={alt}
          className="absolute inset-0 flex flex-col items-center justify-center gap-1 bg-linear-to-br from-secondary/60 to-muted text-muted-foreground"
        >
          <ImageOff className="h-1/4 max-h-10 w-1/4 max-w-10 opacity-60" />
          <span className="text-[10px] font-bold opacity-70">الصورة غير متاحة</span>
        </div>
      ) : currentSrc ? (
        <img
          ref={imgRef}
          key={`${identity}|${currentSrc}`}
          src={currentSrc}
          alt={alt}
          className={`object-cover ${className} relative transition-opacity duration-300 motion-reduce:transition-none ${
            isLoaded || hasError ? "opacity-100" : "opacity-0"
          }`}
          width={width}
          height={height}
          sizes={sizes}
          loading={eager ? "eager" : "lazy"}
          fetchPriority={eager ? "high" : "auto"}
          decoding="async"
          referrerPolicy="no-referrer"
          onLoad={() => setLoaded({ identity, url: currentSrc })}
          onError={() => {
            setFailures((previous) => ({
              identity,
              urls: [...(previous.identity === identity ? previous.urls : []), currentSrc],
            }));
          }}
        />
      ) : null}
    </div>
  );
}
