export type WatermarkConfig = {
  enabled: boolean;
  type: "text" | "logo" | "both";
  text: string;
  opacity: number;
  position: "bottom-right" | "bottom-left" | "center";
  scope: "product" | "all";
  size: number;
  layout: "logo-top" | "text-top" | "side";
  logo: string;
  color: "light" | "dark" | "primary" | "gold";
  pattern: boolean;
};

export const DEFAULT_WATERMARK: WatermarkConfig = {
  enabled: false,
  type: "text",
  text: "مفتاح الجمال",
  opacity: 25,
  position: "bottom-right",
  scope: "product",
  size: 35,
  layout: "logo-top",
  logo: "",
  color: "light",
  pattern: false,
};

/** إعداد عرض فقط؛ متوافق مع الإعدادات القديمة. */
export function normalizeWatermark(raw: unknown): WatermarkConfig {
  const r = (raw && typeof raw === "object" ? raw : {}) as Partial<WatermarkConfig>;
  const op = Number(r.opacity);
  const size = Number(r.size);
  return {
    enabled: r.enabled === true,
    type: r.type === "logo" || r.type === "both" ? r.type : "text",
    text: typeof r.text === "string" && r.text.trim() ? r.text.slice(0, 40) : DEFAULT_WATERMARK.text,
    opacity: Number.isFinite(op) ? Math.min(70, Math.max(10, Math.round(op))) : 25,
    position: r.position === "bottom-left" || r.position === "center" ? r.position : "bottom-right",
    scope: r.scope === "all" ? "all" : "product",
    size: Number.isFinite(size) ? Math.min(100, Math.max(10, Math.round(size))) : 35,
    layout: r.layout === "text-top" || r.layout === "side" ? r.layout : "logo-top",
    logo: typeof r.logo === "string" && /^watermarks\/[a-zA-Z0-9_-]+\.png$/.test(r.logo) ? r.logo : "",
    color: r.color === "dark" || r.color === "primary" || r.color === "gold" ? r.color : "light",
    pattern: r.pattern === true,
  };
}

export function watermarkVisible(c: WatermarkConfig, place: "product" | "card"): boolean {
  return c.enabled && (place === "product" || c.scope === "all");
}
