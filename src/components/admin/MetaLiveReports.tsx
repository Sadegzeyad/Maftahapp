import { useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { useQuery } from "@tanstack/react-query";
import {
  RefreshCw,
  TrendingUp,
  ShoppingBag,
  MousePointerClick,
  Eye,
  DollarSign,
  ExternalLink,
  Calendar,
} from "lucide-react";
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
} from "recharts";
import { Button } from "@/components/ui/button";
import { MetaGuardrailsPanel } from "@/components/admin/MetaGuardrailsPanel";
import { getMetaLiveInsights } from "@/lib/meta/cloud.functions";

type ReportPeriod = "today" | "last_7d" | "last_30d" | "custom";

function isoDaysAgo(days: number): string {
  return new Date(Date.now() - days * 86_400_000).toISOString().slice(0, 10);
}

function fmtNum(v: number | null | undefined, unit = ""): string {
  if (v === null || v === undefined || !Number.isFinite(v)) return "غير متاح";
  return `${v.toLocaleString("en-US", { maximumFractionDigits: 2 })}${unit ? ` ${unit}` : ""}`;
}

export function MetaLiveReports() {
  const [period, setPeriod] = useState<ReportPeriod>("last_7d");
  const [since, setSince] = useState<string>(() => isoDaysAgo(14));
  const [until, setUntil] = useState<string>(() => isoDaysAgo(0));

  const fetchReport = useServerFn(getMetaLiveInsights);
  const query = useQuery({
    queryKey: ["meta-live-insights", period, period === "custom" ? since : "", period === "custom" ? until : ""],
    queryFn: () =>
      fetchReport({
        data:
          period === "custom"
            ? { period: "custom", since, until }
            : { period },
      }),
    staleTime: 900_000,
    retry: false,
  });

  const r = query.data;
  const cur = r?.currency ?? "USD";

  const kpiCards = r
    ? [
        { label: "الإنفاق الإعلاني", value: fmtNum(r.spend, cur), icon: DollarSign },
        { label: "الشراء المنسوب (Meta)", value: fmtNum(r.purchases), sub: r.costPerPurchase != null ? `CPA: ${fmtNum(r.costPerPurchase, cur)}` : undefined, icon: ShoppingBag },
        { label: "قيمة الشراء المنسوبة", value: fmtNum(r.purchaseValue, cur), sub: r.roas != null ? `ROAS: ${r.roas}×` : undefined, icon: TrendingUp },
        { label: "نقرات الرابط", value: fmtNum(r.linkClicks), sub: r.ctr != null ? `CTR: ${r.ctr}%` : undefined, icon: MousePointerClick },
        { label: "مرات الظهور والوصول", value: fmtNum(r.impressions), sub: r.reach != null ? `الوصول: ${fmtNum(r.reach)}${r.frequency ? ` · تكرار ${r.frequency}×` : ""}` : undefined, icon: Eye },
        { label: "كلفة النقرة / ألف ظهور", value: fmtNum(r.cpc, cur), sub: r.cpm != null ? `CPM: ${fmtNum(r.cpm, cur)}` : undefined, icon: TrendingUp },
      ]
    : [];

  const verdict = (() => {
    if (!r || r.empty) return null;
    const sp = Number(r.spend ?? 0);
    const pu = Number(r.purchases ?? 0);
    const ro = r.roas == null ? null : Number(r.roas);
    if (sp < 2) {
      return {
        tone: "border-border bg-muted/40 text-foreground",
        title: "مرحلة جمع البيانات",
        body: "الإنفاق أقل من 2$؛ يُفضّل الانتظار 48 ساعة إضافية قبل اتخاذ قرار تعديل أو إيقاف.",
      };
    }
    if (pu > 0 && (ro == null || ro >= 1)) {
      return {
        tone: "border-emerald-500/30 bg-emerald-500/10 text-emerald-800 dark:text-emerald-300",
        title: "أداء رابح — استمر ووسّع تدريجياً",
        body: "الحملات تحقق طلبات بعائد إيجابي؛ حافظ على الإعلان الرابح وارفع الميزانية 20% تدريجياً.",
      };
    }
    if (pu > 0) {
      return {
        tone: "border-amber-500/30 bg-amber-500/10 text-amber-800 dark:text-amber-300",
        title: "تحت المراقبة — حسّن التصميم أو العرض",
        body: "توجد مشتريات لكن العائد أقل من الصرف؛ اختبر صورة منتج أو نصاً تسويقياً جديداً.",
      };
    }
    return {
      tone: "border-destructive/30 bg-destructive/10 text-destructive",
      title: "تنبيه: إنفاق بدون مشتريات منسوبة",
      body: "راجع قمع التحويل أدناه (الإضافة للسلة وبدء الدفع) وتأكد من مطابقة البكسل وCAPI.",
    };
  })();

  const chartData = (r?.daily ?? []).map((d) => ({
    date: d.dateStart ? d.dateStart.slice(5) : "",
    spend: d.spend ?? 0,
    revenue: d.purchaseValue ?? 0,
    clicks: d.linkClicks ?? 0,
  }));

  const funnelSteps = r
    ? [
        { label: "مشاهدة المنتج (ViewContent)", value: r.viewContent ?? 0 },
        { label: "إضافة للسلة (AddToCart)", value: r.addToCart ?? 0 },
        { label: "بدء الدفع (InitiateCheckout)", value: r.initiateCheckout ?? 0 },
        { label: "إتمام الشراء (Purchase)", value: r.purchases ?? 0 },
      ]
    : [];

  return (
    <section dir="rtl" className="space-y-5">
      {/* Header & Date Controls */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-border bg-card p-4 shadow-sm">
        <div>
          <h2 className="text-base font-bold text-foreground">تقارير أداء Facebook وInstagram</h2>
          <p className="text-xs text-muted-foreground">
            تحليل الإنفاق، قمع التحويل، أداء الحملات الفردية، ومقارنة العائد الحقيقي بالطلبات المدفوعة.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1 rounded-xl border border-border bg-muted/30 p-1">
            {(
              [
                ["today", "اليوم"],
                ["last_7d", "7 أيام"],
                ["last_30d", "30 يوماً"],
                ["custom", "مخصص"],
              ] as const
            ).map(([val, label]) => (
              <button
                key={val}
                type="button"
                onClick={() => setPeriod(val)}
                className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                  period === val
                    ? "bg-card text-foreground shadow-sm"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          {period === "custom" && (
            <div className="flex items-center gap-1.5 text-xs">
              <Calendar className="h-3.5 w-3.5 text-muted-foreground" />
              <input
                type="date"
                aria-label="من تاريخ"
                value={since}
                max={until}
                onChange={(e) => setSince(e.target.value)}
                className="rounded-lg border border-input bg-background px-2 py-1.5 text-xs tabular-nums"
              />
              <span className="text-muted-foreground">إلى</span>
              <input
                type="date"
                aria-label="إلى تاريخ"
                value={until}
                min={since}
                onChange={(e) => setUntil(e.target.value)}
                className="rounded-lg border border-input bg-background px-2 py-1.5 text-xs tabular-nums"
              />
            </div>
          )}

          <Button
            variant="outline"
            size="sm"
            aria-label="تحديث التقرير"
            disabled={query.isFetching}
            onClick={() => void query.refetch()}
          >
            <RefreshCw className={`h-3.5 w-3.5 ${query.isFetching ? "animate-spin" : ""}`} />
            تحديث
          </Button>
        </div>
      </div>

      {query.isPending && (
        <div className="rounded-2xl border border-border bg-card p-10 text-center text-sm text-muted-foreground">
          جارٍ جلب تقارير Meta ومطابقتها مع طلبات المتجر…
        </div>
      )}

      {query.error && (
        <div role="alert" className="rounded-2xl border border-destructive/30 bg-destructive/5 p-4 text-sm text-destructive">
          {query.error.message}
        </div>
      )}

      {/* Smart Verdict + True Store ROAS Comparison */}
      {r && (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
          {verdict && (
            <div role="status" className={`rounded-2xl border p-4 lg:col-span-2 ${verdict.tone}`}>
              <p className="text-sm font-bold">{verdict.title}</p>
              <p className="mt-1 text-xs leading-relaxed opacity-90">{verdict.body}</p>
            </div>
          )}

          <div
            className={`rounded-2xl border border-border bg-card p-4 shadow-sm ${
              verdict ? "" : "lg:col-span-3"
            }`}
          >
            <p className="text-xs font-semibold text-muted-foreground">
              المبيعات الفعلية في المتجر (الطلبات المدفوعة)
            </p>
            <div className="mt-2 flex items-baseline justify-between gap-2 tabular-nums">
              <p className="text-xl font-bold text-foreground">
                {r.storeOrders.paidRevenue.toLocaleString("en-US", { maximumFractionDigits: 2 })}{" "}
                <span className="text-xs font-medium text-muted-foreground">
                  {r.storeOrders.currency}
                </span>
              </p>
              <span className="text-xs font-semibold text-primary">
                {r.storeOrders.paidCount} طلب مدفوع
              </span>
            </div>
            <p className="mt-1 text-[11px] text-muted-foreground tabular-nums">
              {r.storeOrders.trueRoas != null
                ? `العائد الحقيقي (True ROAS): ${r.storeOrders.trueRoas}× مقابل إنفاق Meta`
                : r.storeOrders.currency !== cur
                  ? `عملة الطلبات (${r.storeOrders.currency}) تختلف عن عملة الحساب الإعلاني (${cur})`
                  : "لا يوجد إنفاق مسجل لحساب العائد الحقيقي خلال الفترة"}
            </p>
          </div>
        </div>
      )}

      {r?.empty ? (
        <div className="rounded-2xl border border-dashed border-border bg-card p-10 text-center text-sm text-muted-foreground">
          لا يوجد نشاط إعلاني مسجل في Meta خلال الفترة المحددة.
        </div>
      ) : r ? (
        <>
          {/* KPI Summary Grid */}
          <div className="grid grid-cols-2 gap-3 md:grid-cols-3">
            {kpiCards.map((item) => {
              const Icon = item.icon;
              return (
                <div
                  key={item.label}
                  className="min-w-0 rounded-2xl border border-border bg-card p-4 shadow-sm"
                >
                  <div className="flex items-center justify-between text-muted-foreground">
                    <span className="text-xs font-medium">{item.label}</span>
                    <Icon className="h-4 w-4 text-primary/70" />
                  </div>
                  <p className="mt-2 break-words text-xl font-bold text-foreground tabular-nums">
                    {item.value}
                  </p>
                  {item.sub && (
                    <p className="mt-1 text-[11px] text-muted-foreground tabular-nums">
                      {item.sub}
                    </p>
                  )}
                </div>
              );
            })}
          </div>

          {/* Conversion Funnel */}
          <div className="rounded-2xl border border-border bg-card p-5 shadow-sm">
            <h3 className="text-sm font-bold text-foreground">قمع التحويل الإعلاني (Conversion Funnel)</h3>
            <p className="mt-0.5 text-xs text-muted-foreground">
              تتبع رحلة العميل من مشاهدة المنتج حتى إتمام الشراء لتحديد نقطة التسرب بدقة.
            </p>
            <div className="mt-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
              {funnelSteps.map((step, i) => {
                const prev = i > 0 ? funnelSteps[i - 1]?.value ?? 0 : 0;
                const rate = prev > 0 ? Math.round((step.value / prev) * 100) : null;
                return (
                  <div key={step.label} className="rounded-xl border border-border bg-muted/30 p-3.5">
                    <p className="text-[11px] font-medium text-muted-foreground">{step.label}</p>
                    <p className="mt-1.5 text-xl font-bold text-foreground tabular-nums">
                      {step.value.toLocaleString("en-US")}
                    </p>
                    {rate !== null && (
                      <p className="mt-1 text-[11px] text-primary tabular-nums">
                        نسبة الانتقال: {rate}%
                      </p>
                    )}
                  </div>
                );
              })}
            </div>
          </div>

          {/* Daily Trend Chart */}
          {chartData.length > 0 && (
            <div className="rounded-2xl border border-border bg-card p-5 shadow-sm">
              <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-sm font-bold text-foreground">الأداء اليومي (الإنفاق مقابل قيمة المبيعات)</h3>
                  <p className="text-xs text-muted-foreground">
                    مقارنة يومية بعملة الحساب ({cur}) خلال الفترة المختارة.
                  </p>
                </div>
              </div>
              <div className="h-64 w-full" dir="ltr">
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={chartData} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" className="stroke-border" />
                    <XAxis dataKey="date" tick={{ fontSize: 11 }} />
                    <YAxis tick={{ fontSize: 11 }} />
                    <Tooltip />
                    <Area
                      type="monotone"
                      dataKey="revenue"
                      name={`قيمة الشراء (${cur})`}
                      stroke="#10b981"
                      fill="#10b981"
                      fillOpacity={0.18}
                      strokeWidth={2}
                    />
                    <Area
                      type="monotone"
                      dataKey="spend"
                      name={`الإنفاق (${cur})`}
                      stroke="#b34d5f"
                      fill="#b34d5f"
                      fillOpacity={0.16}
                      strokeWidth={2}
                    />
                  </AreaChart>
                </ResponsiveContainer>
              </div>
            </div>
          )}

          {/* Automated Guardrails & Smart Optimization Rules */}
          <MetaGuardrailsPanel
            campaigns={r.campaigns}
            currency={cur}
            trueRoas={r.storeOrders.trueRoas}
          />

          {/* Campaign Breakdown Table */}
          {r.campaigns.length > 0 && (
            <div className="overflow-hidden rounded-2xl border border-border bg-card shadow-sm">
              <div className="border-b border-border px-5 py-4">
                <h3 className="text-sm font-bold text-foreground">
                  تفصيل الأداء حسب الحملة ({r.campaigns.length})
                </h3>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-right text-xs">
                  <thead className="border-b border-border bg-muted/40 text-muted-foreground">
                    <tr>
                      <th className="px-4 py-3 font-semibold">الحملة</th>
                      <th className="px-4 py-3 font-semibold">الإنفاق</th>
                      <th className="px-4 py-3 font-semibold">الظهور</th>
                      <th className="px-4 py-3 font-semibold">نقرات الرابط</th>
                      <th className="px-4 py-3 font-semibold">CTR</th>
                      <th className="px-4 py-3 font-semibold">المشتريات</th>
                      <th className="px-4 py-3 font-semibold">كلفة الشراء</th>
                      <th className="px-4 py-3 font-semibold">ROAS</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border tabular-nums">
                    {r.campaigns.map((c, idx) => (
                      <tr key={c.campaignId ?? idx} className="hover:bg-muted/20">
                        <td className="px-4 py-3 font-semibold text-foreground">
                          <div className="flex items-center gap-2">
                            <span className="truncate max-w-[220px]">
                              {c.campaignName || c.campaignId || "حملة"}
                            </span>
                            {c.campaignId && (
                              <a
                                href={`https://adsmanager.facebook.com/adsmanager/manage/campaigns?act=${r.accountId}&selected_campaign_ids=${c.campaignId}`}
                                target="_blank"
                                rel="noreferrer"
                                className="text-primary hover:underline"
                                title="فتح في مدير الإعلانات"
                              >
                                <ExternalLink className="h-3 w-3" />
                              </a>
                            )}
                          </div>
                        </td>
                        <td className="px-4 py-3 font-medium">{fmtNum(c.spend, cur)}</td>
                        <td className="px-4 py-3">{fmtNum(c.impressions)}</td>
                        <td className="px-4 py-3">{fmtNum(c.linkClicks)}</td>
                        <td className="px-4 py-3">{c.ctr != null ? `${c.ctr}%` : "—"}</td>
                        <td className="px-4 py-3 font-semibold text-emerald-700 dark:text-emerald-400">
                          {fmtNum(c.purchases)}
                        </td>
                        <td className="px-4 py-3">{fmtNum(c.costPerPurchase, cur)}</td>
                        <td className="px-4 py-3 font-bold">
                          {c.roas != null ? `${c.roas}×` : "—"}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {r.truncated && (
            <p className="text-xs text-muted-foreground">
              ملاحظة: يحتوي الحساب على عدد كبير جداً من السجلات؛ تم تجميع أول 4 صفحات من التقارير.
            </p>
          )}
        </>
      ) : null}
    </section>
  );
}