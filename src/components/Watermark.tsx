import type { CSSProperties } from "react";
import { publicMediaUrl, useSettings } from "@/lib/store";
import { normalizeWatermark, watermarkVisible, type WatermarkConfig } from "@/lib/watermark";
import { StoreLogo } from "./StoreLogo";
import { SmartImage } from "./SmartImage";

const POS: Record<WatermarkConfig["position"], string> = {
  "bottom-right": "items-end justify-end", "bottom-left": "items-end justify-start", center: "items-center justify-center",
};
const COLORS = { light: "var(--watermark-ink)", dark: "var(--watermark-dark)", primary: "var(--primary)", gold: "var(--gold)" };

/** Presentation only: no image writes, fetch loops or pointer interception. */
export function WatermarkLayer({ config, small }: { config: WatermarkConfig; small?: boolean }) {
  const { data } = useSettings();
  const c = normalizeWatermark(config);
  const customLogo = c.logo ? (publicMediaUrl(c.logo, "card") ?? "") : "";
  const mark = (key: number) => (
    <span key={key} dir="rtl" className={`watermark-mark ${c.layout === "side" ? "watermark-side" : c.layout === "text-top" ? "watermark-text-top" : ""}`}>
      {c.type !== "text" && (c.logo ? (customLogo ? <img src={customLogo} alt="" draggable={false} className="watermark-logo" decoding="async" loading="lazy" /> : <SmartImage paths={[c.logo]} size="card" alt="" className="h-full w-full object-contain" wrapperClassName="watermark-logo" />) : data?.logo ? <SmartImage paths={[data.logo]} size="card" alt="" className="h-full w-full object-contain" wrapperClassName="watermark-logo" /> : <StoreLogo className="watermark-logo" />)}
      {c.type !== "logo" && <span className="watermark-text">{c.text}</span>}
    </span>
  );
  return (
    <div aria-hidden dir="ltr" data-watermark="true"
      className={`watermark-layer pointer-events-none absolute inset-0 z-[5] select-none ${c.pattern ? "watermark-pattern" : `flex ${POS[c.position]}`} ${small ? "p-1.5" : "p-3"}`}
      style={{ opacity: c.opacity / 100, "--watermark-size": `${c.size}%`, "--watermark-color": COLORS[c.color] } as CSSProperties}>
      {c.pattern ? Array.from({ length: 9 }, (_, i) => mark(i)) : mark(0)}
    </div>
  );
}

export function Watermark({ place }: { place: "product" | "card" }) {
  const { data } = useSettings();
  const config = normalizeWatermark(data?.watermark);
  return watermarkVisible(config, place) ? <WatermarkLayer config={config} small={place === "card"} /> : null;
}
