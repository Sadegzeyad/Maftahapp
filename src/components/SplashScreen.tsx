import { useEffect, useState } from "react";
import defaultStoreLogo from "@/assets/logo.png";
import { BRAND_NAME, BRAND_SUBTITLE } from "@/lib/brand";

const KEY = "ehab-splash-shown";

/**
 * شاشة بداية ترحيبية شفافة تظهر مرة واحدة في كل جلسة تصفح
 * ولا تعطّل التفاعل بعد انتهائها.
 */
export function SplashScreen() {
  const [show, setShow] = useState(false);
  const [fading, setFading] = useState(false);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const first = !sessionStorage.getItem(KEY);
    if (first) sessionStorage.setItem(KEY, "1");
    if (first) setShow(true);
    const fade = setTimeout(() => setFading(true), 700);
    const hide = setTimeout(() => setShow(false), 1100);
    return () => {
      clearTimeout(fade);
      clearTimeout(hide);
    };
  }, []);

  if (!show) return null;

  return (
    <div
      aria-hidden
      className={`pointer-events-none fixed inset-0 z-[100] flex flex-col items-center justify-center bg-background transition-opacity duration-300 ${
        fading ? "opacity-0" : "opacity-100"
      }`}
    >
      <div className="animate-scale-in text-center">
        <div className="mx-auto flex h-28 w-28 items-center justify-center overflow-hidden rounded-[28px] border border-border/80 bg-white p-2 shadow-lift">
          <img src={defaultStoreLogo} alt={BRAND_NAME} className="h-full w-full object-contain" />
        </div>
        <h1 className="animate-fade-in font-display mt-5 text-2xl font-extrabold text-foreground">
          {BRAND_NAME}
        </h1>
        <p className="animate-fade-in mt-1.5 text-sm font-bold text-gold">{BRAND_SUBTITLE}</p>
        <div className="mx-auto mt-6 h-1 w-40 overflow-hidden rounded-full bg-secondary">
          <div className="h-full w-full origin-right gradient-gold animate-[fade-in_2.6s_ease-out]" />
        </div>
      </div>
    </div>
  );
}
