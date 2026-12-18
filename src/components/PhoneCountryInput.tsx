import { useEffect, useId, useState } from "react";
import {
  PHONE_COUNTRIES,
  PHONE_COUNTRY_LIST,
  detectExplicitCountryPrefix,
  detectPhoneCountry,
  extractLocalPhone,
  formatInternationalPhone,
  type PhoneCountryCode,
} from "@/lib/phone-country";

export interface PhoneCountryInputProps {
  /** القيمة المخزنة (مثل +967771234567 أو +966551234567) */
  value: string;
  onChange: (nextValue: string, country: PhoneCountryCode) => void;
  label?: string | undefined;
  hint?: string | undefined;
  error?: string | undefined;
  id?: string | undefined;
  required?: boolean | undefined;
  disabled?: boolean | undefined;
  defaultCountry?: PhoneCountryCode | undefined;
  /** عرض مدمج داخل النماذج المختصرة */
  compact?: boolean | undefined;
}

/**
 * حقل رقم جوال احترافي بمفتاح اليمن (+967) والسعودية (+966)
 * يكتشف الدولة تلقائياً عند اللصق، يحوّل الأرقام المشرقية، ويعيد الرقم بصيغة دولية نظيفة.
 */
export function PhoneCountryInput({
  value,
  onChange,
  label,
  hint,
  error,
  id,
  required,
  disabled,
  defaultCountry = "YE",
  compact = false,
}: PhoneCountryInputProps) {
  const autoId = useId();
  const inputId = id ?? autoId;
  const [country, setCountry] = useState<PhoneCountryCode>(() =>
    value ? detectPhoneCountry(value, defaultCountry) : defaultCountry,
  );

  // مزامنة الدولة تلقائياً إذا تغيّرت القيمة خارجياً (مثل التعبئة من الملف الشخصي أو المسودة)
  useEffect(() => {
    if (!value) return;
    const explicit = detectExplicitCountryPrefix(value);
    if (explicit && explicit !== country) {
      setCountry(explicit);
    } else if (!explicit) {
      const detected = detectPhoneCountry(value, country);
      if (detected !== country) {
        setCountry(detected);
      }
    }
  }, [value, country]);

  const meta = PHONE_COUNTRIES[country];
  const localValue = extractLocalPhone(value, country);

  const handleCountrySelect = (nextCountry: PhoneCountryCode) => {
    setCountry(nextCountry);
    const cleaned = extractLocalPhone(value, country);
    onChange(cleaned ? formatInternationalPhone(nextCountry, cleaned) : "", nextCountry);
  };

  const handleLocalChange = (rawInput: string) => {
    const explicit = detectExplicitCountryPrefix(rawInput);
    const activeCountry = explicit ?? country;
    if (explicit && explicit !== country) {
      setCountry(explicit);
    }
    const local = extractLocalPhone(rawInput, activeCountry).slice(0, 9);
    onChange(local ? formatInternationalPhone(activeCountry, local) : "", activeCountry);
  };

  return (
    <div>
      {label && (
        <div className="mb-1.5 flex items-center justify-between gap-2">
          <label htmlFor={inputId} className="block text-xs font-bold text-foreground">
            {label}
            {required && <span className="ms-0.5 text-primary">*</span>}
          </label>
          <span className="text-[11px] font-semibold text-muted-foreground">
            {meta.name} (<span dir="ltr">{meta.dial}</span>)
          </span>
        </div>
      )}

      <div
        className={`flex items-stretch overflow-hidden rounded-2xl border bg-background transition-all focus-within:border-primary focus-within:ring-2 focus-within:ring-primary/20 ${
          error ? "border-destructive" : "border-border"
        } ${disabled ? "opacity-60" : ""}`}
      >
        {/* محول مفتاح الدولة — اليمن أو السعودية */}
        <div
          role="group"
          aria-label="اختيار مفتاح الدولة"
          className="flex shrink-0 items-center border-e border-border bg-secondary/45 p-1"
        >
          {PHONE_COUNTRY_LIST.map((c) => {
            const active = country === c.code;
            return (
              <button
                key={c.code}
                type="button"
                disabled={disabled}
                aria-pressed={active}
                aria-label={`${c.name} ${c.dial}`}
                onClick={() => handleCountrySelect(c.code)}
                className={`inline-flex items-center gap-1 rounded-xl px-2.5 font-bold transition-all ${
                  compact ? "py-1.5 text-[11px]" : "py-2 text-xs"
                } ${
                  active
                    ? "bg-card text-foreground shadow-2xs ring-1 ring-primary/35"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                <span aria-hidden="true" className="text-sm leading-none">
                  {c.flag}
                </span>
                <span dir="ltr" className="tabular-nums">
                  {c.dial}
                </span>
              </button>
            );
          })}
        </div>

        {/* حقل الرقم المحلي (9 أرقام) */}
        <input
          id={inputId}
          type="tel"
          dir="ltr"
          inputMode="numeric"
          autoComplete="tel-national"
          required={required}
          disabled={disabled}
          value={localValue}
          maxLength={14}
          placeholder={meta.placeholder}
          onChange={(e) => handleLocalChange(e.target.value)}
          className={`min-w-0 flex-1 bg-transparent px-3.5 text-end font-semibold tabular-nums text-foreground outline-none placeholder:text-muted-foreground/60 ${
            compact ? "py-2 text-xs sm:text-sm" : "py-3 text-sm"
          }`}
        />
      </div>

      {error ? (
        <p role="alert" className="mt-1.5 text-xs font-bold text-destructive">
          {error}
        </p>
      ) : hint ? (
        <p className="mt-1.5 text-[11px] text-muted-foreground">{hint}</p>
      ) : null}
    </div>
  );
}
