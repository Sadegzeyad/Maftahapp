import { AlertTriangle, CheckCircle2, Info, Maximize2 } from "lucide-react";
import {
  MEDIA_DIMENSION_GUIDES,
  type DimensionEvaluation,
  type MediaDimensionSlot,
} from "@/lib/dam/dimensions";

type MediaDimensionGuideCardProps = {
  slot: MediaDimensionSlot;
  evaluation?: DimensionEvaluation | null;
  namingPreview?: string | null;
  compact?: boolean;
};

/**
 * بطاقة إرشادات المقاسات السياقية (Contextual Dimension Guide) تظهر داخل كل صندوق رفع
 * مع تنبيه لطيف غير معطِّل عند رفع صورة بدقة أقل من الموصى بها أو بنسبة مشوّهة.
 */
export function MediaDimensionGuideCard({
  slot,
  evaluation,
  namingPreview,
  compact = false,
}: MediaDimensionGuideCardProps) {
  const spec = MEDIA_DIMENSION_GUIDES[slot];
  const maxMb = Math.round(spec.maxFileSizeBytes / (1024 * 1024));

  return (
    <div className="space-y-2 rounded-xl border border-border bg-secondary/35 p-3 text-start">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 text-xs font-extrabold text-foreground">
          <Maximize2 className="h-3.5 w-3.5 text-primary" />
          <span>إرشاد المقاس المثالي — {spec.titleAr}</span>
        </div>
        <span
          dir="ltr"
          className="rounded-md border border-border bg-card px-2 py-0.5 font-mono text-[11px] font-bold tabular-nums text-foreground"
        >
          {spec.recommendedWidth} × {spec.recommendedHeight} px
        </span>
      </div>

      <div className="grid gap-1.5 text-[11px] text-muted-foreground sm:grid-cols-3">
        <div>
          <span className="font-bold text-foreground">النسبة:</span> {spec.ratioLabel}
        </div>
        <div>
          <span className="font-bold text-foreground">الحد الأقصى:</span>{" "}
          <span className="font-mono tabular-nums">{maxMb} MB</span>
        </div>
        <div>
          <span className="font-bold text-foreground">التحويل التلقائي:</span>{" "}
          <span dir="ltr" className="font-mono font-bold text-foreground">
            .webp (82%)
          </span>
          {spec.allowSvg && <span className="ms-1 text-primary">+ .svg</span>}
          {spec.allowGif && <span className="ms-1 text-primary">+ .gif</span>}
        </div>
      </div>

      {!compact && (
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border/60 pt-2 text-[11px] text-muted-foreground">
          <span className="flex items-center gap-1">
            <Info className="h-3.5 w-3.5 shrink-0 text-primary" />
            {spec.backgroundHintAr}
          </span>
          <span
            dir="ltr"
            className="font-mono text-[10px] text-muted-foreground"
            title="نمط التسمية التلقائي المفهرس"
          >
            {namingPreview || spec.namingExample}
          </span>
        </div>
      )}

      {evaluation && evaluation.status === "warning" && evaluation.warnings.length > 0 && (
        <div
          role="status"
          className="space-y-1 rounded-lg border border-amber-500/40 bg-amber-500/10 p-2.5 text-[11px] text-amber-800 dark:text-amber-200"
        >
          <div className="flex items-center gap-1.5 font-extrabold">
            <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
            <span>
              تنبيه لطيف حول مقاس الصورة ({evaluation.widthPx} × {evaluation.heightPx} px)
            </span>
          </div>
          {evaluation.warnings.map((w, i) => (
            <p key={i} className="leading-relaxed">
              {w}
            </p>
          ))}
        </div>
      )}

      {evaluation && evaluation.status === "optimal" && (
        <div className="flex items-center gap-1.5 rounded-lg border border-emerald-500/35 bg-emerald-500/10 px-2.5 py-1.5 text-[11px] font-bold text-emerald-700 dark:text-emerald-300">
          <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
          <span className="tabular-nums">
            أبعاد ممتازة ({evaluation.widthPx} × {evaluation.heightPx} px — نسبة{" "}
            {evaluation.actualRatioLabel})
          </span>
        </div>
      )}
    </div>
  );
}
