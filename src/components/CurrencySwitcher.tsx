import { useEffect, useRef, useState } from "react";
import { ArrowLeftRight, Check, ChevronDown } from "lucide-react";
import { useCurrency } from "@/lib/currency";
import { getCurrencyDisplayBadge, type CurrencyDisplayBadge } from "@/lib/currency-display";

function CurrencyCodeStack({
  badge,
  compact = false,
}: {
  badge: CurrencyDisplayBadge;
  compact?: boolean;
}) {
  if (badge.badge === "NEW") {
    return (
      <span
        dir="ltr"
        className="inline-flex flex-col items-center justify-center leading-none select-none"
      >
        <span className="text-[8px] font-black uppercase leading-none tracking-[0.07em] text-emerald-600 dark:text-emerald-400">
          NEW
        </span>
        <span
          className={`mt-[1px] font-extrabold leading-none tracking-tight text-foreground ${
            compact ? "text-[12px] sm:text-[13px]" : "text-[13px]"
          }`}
        >
          {badge.displayCode}
        </span>
      </span>
    );
  }

  return (
    <span
      dir="ltr"
      className={`font-extrabold leading-none tracking-tight text-foreground select-none ${
        compact ? "text-[12px] sm:text-[13px]" : "text-[13px]"
      }`}
    >
      {badge.displayCode}
    </span>
  );
}

export function CurrencySwitcher() {
  const { code, setCode, currencies, currency } = useCurrency();
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return undefined;
    const onPointerDown = (e: PointerEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  if (currencies.length <= 1) return null;

  const activeCurrency = currency ?? currencies.find((c) => c.code === code) ?? currencies[0];
  const activeBadge = getCurrencyDisplayBadge(activeCurrency ?? { code: code || "YER" });

  return (
    <div ref={rootRef} className="relative shrink-0">
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        aria-label={`تبديل العملة (${activeBadge.label})`}
        aria-haspopup="listbox"
        aria-expanded={open}
        title={activeBadge.label}
        className={`flex h-9 shrink-0 cursor-pointer items-center gap-1 whitespace-nowrap rounded-lg bg-transparent px-1.5 text-foreground transition-colors duration-150 hover:bg-secondary/75 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40 active:scale-95 sm:gap-1.5 sm:px-2 ${
          open ? "bg-secondary/80" : ""
        }`}
      >
        <ArrowLeftRight
          strokeWidth={2}
          className="h-3.5 w-3.5 shrink-0 text-primary"
          aria-hidden="true"
        />
        <CurrencyCodeStack badge={activeBadge} compact />
        <ChevronDown
          strokeWidth={2}
          className={`h-3.5 w-3.5 shrink-0 text-muted-foreground transition-transform duration-150 ${
            open ? "rotate-180 text-primary" : ""
          }`}
          aria-hidden="true"
        />
      </button>

      {open && (
        <div
          role="listbox"
          aria-label="قائمة العملات"
          className="absolute end-0 top-full z-50 mt-1.5 w-56 max-w-[calc(100vw-1.5rem)] overflow-hidden rounded-xl border border-border/80 bg-card text-card-foreground shadow-lift animate-in fade-in zoom-in-95 duration-150"
        >
          <div className="flex items-center justify-between border-b border-border/70 bg-muted/40 px-3 py-2 text-[11px] font-bold text-muted-foreground">
            <span>العملة</span>
            <span>الرمز</span>
          </div>
          <div className="py-1">
            {currencies.map((item) => {
              const itemBadge = getCurrencyDisplayBadge(item);
              const isSelected = item.code === (activeCurrency?.code ?? code);
              return (
                <button
                  key={item.code}
                  type="button"
                  role="option"
                  aria-selected={isSelected}
                  onClick={() => {
                    setCode(item.code);
                    setOpen(false);
                  }}
                  className={`flex w-full cursor-pointer items-center justify-between gap-3 px-3 py-2.5 text-start transition-colors duration-150 ${
                    isSelected
                      ? "bg-primary/10 text-primary"
                      : "text-foreground hover:bg-secondary/70"
                  }`}
                >
                  <span className="flex min-w-0 items-center gap-2">
                    <span className="flex h-4 w-4 shrink-0 items-center justify-center">
                      {isSelected && (
                        <Check strokeWidth={2.5} className="h-3.5 w-3.5 text-primary" />
                      )}
                    </span>
                    <span className="truncate text-xs font-bold">{itemBadge.label}</span>
                  </span>
                  <span className="shrink-0">
                    <CurrencyCodeStack badge={itemBadge} />
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
