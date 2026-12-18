import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";

type Earning = { status: string; order_total: number | string; commission_amount: number | string };

export function InfluencerInsights({ code, earnings }: { code: string; earnings: Earning[] }) {
  const stats = useMemo(() => {
    const c = (s: string) => earnings.filter((e) => e.status === s);
    const settled = c("settled");
    const reversed = c("reversed");
    const pending = c("pending");
    const total = earnings.length;
    return {
      total,
      settled: settled.length,
      reversed: reversed.length,
      pending: pending.length,
      conversion: total ? Math.round((settled.length / total) * 100) : 0,
      sales: settled.reduce((s, e) => s + Number(e.order_total || 0), 0),
    };
  }, [earnings]);

  const [kind, setKind] = useState<"product" | "category">("product");
  const [q, setQ] = useState("");
  const { data: options = [] } = useQuery({
    queryKey: ["inf-link-options", kind, q],
    queryFn: async () => {
      const table = kind === "product" ? "products" : "categories";
      let query = supabase.from(table).select("name, slug").limit(8);
      if (q.trim()) query = query.ilike("name", `%${q.trim().slice(0, 50)}%`);
      const { data } = await query;
      return (data ?? []) as { name: string; slug: string }[];
    },
  });

  const linkFor = (slug: string) => {
    const origin = typeof window !== "undefined" ? window.location.origin : "";
    const path = kind === "product" ? `/product/${slug}` : `/products?category=${slug}`;
    return `${origin}${path}${path.includes("?") ? "&" : "?"}ref=${code}`;
  };

  const max = Math.max(1, stats.settled, stats.pending, stats.reversed);
  const bars = [
    { label: "مكتملة", v: stats.settled, cls: "bg-primary" },
    { label: "قيد التسليم", v: stats.pending, cls: "bg-secondary" },
    { label: "ملغاة", v: stats.reversed, cls: "bg-destructive" },
  ];

  return (
    <div className="grid gap-4 md:grid-cols-2">
      <div className="rounded-3xl border border-border bg-card p-5 space-y-4">
        <h3 className="font-black text-foreground">إحصاءاتك</h3>
        <div className="grid grid-cols-3 gap-2 text-center">
          <Stat label="الطلبات" value={stats.total} />
          <Stat label="نسبة التحويل" value={`${stats.conversion}%`} />
          <Stat label="مبيعات مكتملة" value={stats.sales.toLocaleString()} />
        </div>
        <div className="space-y-2">
          {bars.map((b) => (
            <div key={b.label} className="flex items-center gap-2 text-xs font-bold">
              <span className="w-20 text-muted-foreground">{b.label}</span>
              <div className="flex-1 h-3 rounded-full bg-muted overflow-hidden">
                <div className={`h-full ${b.cls}`} style={{ width: `${(b.v / max) * 100}%` }} />
              </div>
              <span className="w-6 tabular-nums">{b.v}</span>
            </div>
          ))}
        </div>
      </div>

      <div className="rounded-3xl border border-border bg-card p-5 space-y-3">
        <h3 className="font-black text-foreground">روابط مباشرة لمنتج أو قسم</h3>
        <div className="flex gap-2">
          {(["product", "category"] as const).map((k) => (
            <button
              key={k}
              onClick={() => setKind(k)}
              className={`px-3 py-1.5 rounded-xl text-xs font-bold border border-border ${
                kind === k ? "bg-primary text-primary-foreground" : "bg-background"
              }`}
            >
              {k === "product" ? "منتج" : "قسم"}
            </button>
          ))}
        </div>
        <input
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="ابحث بالاسم..."
          className="w-full rounded-xl border border-input bg-background px-3 py-2 text-sm"
        />
        <ul className="space-y-1 max-h-56 overflow-auto">
          {options.map((o) => (
            <li key={o.slug} className="flex items-center justify-between gap-2 text-sm">
              <span className="truncate">{o.name}</span>
              <button
                onClick={() => {
                  void navigator.clipboard.writeText(linkFor(o.slug));
                  toast.success("تم نسخ الرابط");
                }}
                className="shrink-0 px-2 py-1 rounded-lg bg-secondary text-secondary-foreground text-xs font-bold"
              >
                نسخ الرابط
              </button>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}

function Stat({ label, value }: { label: string; value: string | number }) {
  return (
    <div className="rounded-2xl bg-muted p-3">
      <div className="text-lg font-black tabular-nums">{value}</div>
      <div className="text-[11px] text-muted-foreground font-bold">{label}</div>
    </div>
  );
}
