import { useState } from "react";
import { PenLine, Star, X } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";

/**
 * صندوق تقييم مبسط للمتجر — مخفي افتراضياً ولا يظهر إلا عند الضغط على «اكتب تقييم».
 */
export function StoreRating() {
  const [open, setOpen] = useState(false);
  const [rating, setRating] = useState(5);
  const [name, setName] = useState("");
  const [content, setContent] = useState("");
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!content.trim()) {
      toast.error("اكتب رأيك أولاً");
      return;
    }
    setBusy(true);
    const { error } = await supabase.from("testimonials").insert({
      customer_name: name.trim() || "عميل المتجر",
      content: content.trim(),
      rating: Math.min(5, Math.max(1, rating)),
      is_visible: false,
    });
    setBusy(false);
    if (error) {
      toast.error("تعذر إرسال التقييم، حاول لاحقاً");
      return;
    }
    setDone(true);
    setContent("");
    toast.success("شكراً لك! سيظهر رأيك بعد المراجعة");
  };

  if (done) {
    return (
      <div className="mx-auto mt-4 max-w-md rounded-2xl border border-gold/35 bg-gold-soft/60 px-4 py-2.5 text-center text-xs font-bold text-foreground shadow-2xs">
        <span className="inline-flex items-center gap-1.5">
          <Star strokeWidth={1.8} className="h-3.5 w-3.5 fill-amber-400 text-amber-400" />
          تم استلام تقييمك بنجاح، شكراً لثقتك ودعمك
        </span>
      </div>
    );
  }

  return (
    <div className="mt-4">
      {!open ? (
        <div className="flex justify-center">
          <button
            type="button"
            onClick={() => setOpen(true)}
            className="inline-flex items-center gap-2 rounded-xl border border-gold/45 bg-card px-5 py-2.5 text-xs font-extrabold text-foreground shadow-2xs transition-all hover:border-gold hover:bg-gold-soft/50 active:scale-95"
          >
            <PenLine strokeWidth={1.9} className="h-3.5 w-3.5 text-gold" />
            <span>اكتب تقييم</span>
          </button>
        </div>
      ) : (
        <div className="mx-auto max-w-md rounded-2xl border border-border/85 bg-card p-4 text-right shadow-soft animate-in fade-in slide-in-from-top-2 duration-200">
          <div className="flex items-center justify-between gap-2 pb-2">
            <div className="flex items-center gap-1.5">
              <Star strokeWidth={1.8} className="h-4 w-4 fill-amber-400 text-amber-400" />
              <h3 className="font-display text-sm font-extrabold text-foreground">اكتب تقييمك</h3>
            </div>
            <button
              type="button"
              onClick={() => setOpen(false)}
              aria-label="إغلاق صندوق التقييم"
              className="flex h-7 w-7 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground"
            >
              <X strokeWidth={1.8} className="h-4 w-4" />
            </button>
          </div>

          <form onSubmit={submit} className="mt-1 space-y-2.5">
            <div className="flex items-center justify-between gap-2 rounded-xl bg-secondary/45 px-3 py-1.5">
              <div className="flex items-center gap-1">
                {[1, 2, 3, 4, 5].map((n) => (
                  <button
                    key={n}
                    type="button"
                    aria-label={`${n} نجوم`}
                    onClick={() => setRating(n)}
                    className="p-0.5 transition-transform hover:scale-110 active:scale-95"
                  >
                    <Star
                      strokeWidth={1.75}
                      className={`h-5 w-5 transition-colors ${
                        n <= rating
                          ? "fill-amber-400 text-amber-400"
                          : "text-muted-foreground/30 hover:text-amber-400/70"
                      }`}
                    />
                  </button>
                ))}
              </div>
              <span className="text-[11px] font-bold text-gold">
                {rating === 5
                  ? "ممتاز (5/5)"
                  : rating === 4
                    ? "رائع (4/5)"
                    : rating === 3
                      ? "جيد (3/5)"
                      : rating === 2
                        ? "مقبول (2/5)"
                        : "نجمة واحدة"}
              </span>
            </div>

            <input
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="اسمك الكريم (اختياري)"
              className="w-full rounded-xl border border-border bg-background px-3 py-2 text-xs text-foreground outline-none transition-colors placeholder:text-muted-foreground/75 focus:border-gold focus:ring-1 focus:ring-gold/25"
            />
            <textarea
              rows={2}
              value={content}
              onChange={(e) => setContent(e.target.value)}
              placeholder="اكتب رأيك في منتجات وخدمات المتجر..."
              className="w-full rounded-xl border border-border bg-background px-3 py-2 text-xs text-foreground outline-none transition-colors placeholder:text-muted-foreground/75 focus:border-gold focus:ring-1 focus:ring-gold/25"
            />
            <div className="flex items-center gap-2">
              <button
                type="submit"
                disabled={busy}
                className="flex-1 rounded-xl gradient-gold py-2.5 text-xs font-extrabold text-primary-foreground shadow-2xs transition-opacity hover:opacity-95 active:scale-[0.98] disabled:opacity-60"
              >
                {busy ? "جاري الإرسال…" : "إرسال التقييم"}
              </button>
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="rounded-xl border border-border bg-background px-4 py-2.5 text-xs font-bold text-muted-foreground transition-colors hover:text-foreground"
              >
                إلغاء
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
