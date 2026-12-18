import { useEffect, useMemo, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { toast } from "sonner";
import {
  AlertTriangle,
  CheckCircle2,
  PauseCircle,
  Settings2,
  ShieldAlert,
  TrendingUp,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { showConfirm } from "@/components/admin/ConfirmModal";
import { setMetaCampaignBudget, setMetaCampaignStatus } from "@/lib/meta/ads-tools.functions";
import { getMetaCloudStatus } from "@/lib/meta/cloud.functions";
import { getMetaGuardrailsConfig, saveMetaGuardrailsConfig } from "@/lib/meta/automation.functions";
import {
  DEFAULT_GUARDRAILS_CONFIG,
  evaluateCampaignGuardrails,
  type GuardrailRuleConfig,
} from "@/lib/meta/automation";
import type { ParsedMetaInsight } from "@/lib/meta/insights";

type Props = {
  campaigns: ParsedMetaInsight[];
  currency: string;
  trueRoas?: number | null | undefined;
};

export function MetaGuardrailsPanel({ campaigns, currency, trueRoas }: Props) {
  const qc = useQueryClient();
  const fetchConfig = useServerFn(getMetaGuardrailsConfig);
  const saveConfig = useServerFn(saveMetaGuardrailsConfig);
  const fetchCloud = useServerFn(getMetaCloudStatus);
  const setStatusFn = useServerFn(setMetaCampaignStatus);
  const setBudgetFn = useServerFn(setMetaCampaignBudget);

  const [showSettings, setShowSettings] = useState(false);
  const [dismissedIds, setDismissedIds] = useState<Set<string>>(new Set());

  const configQuery = useQuery({
    queryKey: ["meta-guardrails-config"],
    queryFn: () => fetchConfig(),
    staleTime: 60_000,
  });

  const cloudQuery = useQuery({
    queryKey: ["meta-cloud-status"],
    queryFn: () => fetchCloud(),
    staleTime: 120_000,
    retry: false,
  });

  const activeConfig = configQuery.data ?? DEFAULT_GUARDRAILS_CONFIG;
  const [draft, setDraft] = useState<GuardrailRuleConfig>(activeConfig);

  useEffect(() => {
    if (configQuery.data) setDraft(configQuery.data);
  }, [configQuery.data]);

  const { dailyBudgetsById, statusById } = useMemo(() => {
    const budgets: Record<string, number> = {};
    const statuses: Record<string, string> = {};
    for (const c of cloudQuery.data?.campaigns ?? []) {
      statuses[c.id] = c.effective_status || c.status || "ACTIVE";
      if (c.daily_budget) {
        const major = Math.round(Number(c.daily_budget) / 100);
        if (major > 0) budgets[c.id] = major;
      }
    }
    return { dailyBudgetsById: budgets, statusById: statuses };
  }, [cloudQuery.data?.campaigns]);

  const alerts = useMemo(
    () =>
      evaluateCampaignGuardrails(campaigns, activeConfig, {
        currency,
        dailyBudgetsById,
        statusById,
        accountTrueRoas: trueRoas ?? null,
      }).filter((a) => !dismissedIds.has(a.id)),
    [campaigns, activeConfig, currency, dailyBudgetsById, statusById, trueRoas, dismissedIds],
  );

  const saveMutation = useMutation({
    mutationFn: (next: GuardrailRuleConfig) => saveConfig({ data: next }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["meta-guardrails-config"] });
      toast.success("تم حفظ قواعد التحسين والتنبيهات الذكية");
      setShowSettings(false);
    },
    onError: (e: Error) => toast.error(e.message || "تعذر حفظ القواعد"),
  });

  const pauseMutation = useMutation({
    mutationFn: (campaignId: string) =>
      setStatusFn({ data: { campaignId, status: "PAUSED", confirmed: true } }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["meta-cloud-status"] });
      void qc.invalidateQueries({ queryKey: ["meta-live-insights"] });
      toast.success("تم إيقاف الحملة مؤقتاً في Meta بنجاح");
    },
    onError: (e: Error) => toast.error(e.message || "تعذر إيقاف الحملة"),
  });

  const scaleMutation = useMutation({
    mutationFn: ({ id, dailyBudget }: { id: string; dailyBudget: number }) =>
      setBudgetFn({ data: { campaignId: id, dailyBudget, confirmed: true } }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["meta-cloud-status"] });
      toast.success("تم تحديث الميزانية اليومية للحملة بنجاح");
    },
    onError: (e: Error) => toast.error(e.message || "تعذر تعديل الميزانية"),
  });

  return (
    <div className="rounded-2xl border border-border bg-card p-5 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-sm font-bold text-foreground">
            محرك القواعد والتنبيهات الذكية للحملات
          </h3>
          <p className="mt-0.5 text-xs text-muted-foreground tabular-nums">
            {activeConfig.enabled
              ? `مفعّل · حد CPA ${activeConfig.maxCpa} ${currency} · إنفاق بدون نتائج ${activeConfig.minSpendNoResults} ${currency} · توسّع ROAS ≥ ${activeConfig.scaleRoasThreshold}× · تكرار ≤ ${activeConfig.maxFrequency}×`
              : "القواعد التلقائية متوقفة حالياً"}
          </p>
        </div>

        <Button
          type="button"
          size="sm"
          variant="outline"
          onClick={() => setShowSettings((v) => !v)}
          className="whitespace-nowrap shrink-0"
        >
          <Settings2 className="h-3.5 w-3.5" />
          تخصيص القواعد
        </Button>
      </div>

      {showSettings && (
        <div className="rounded-xl border border-border bg-muted/20 p-4 space-y-4">
          <label className="flex items-center justify-between text-xs font-semibold text-foreground">
            <span>تفعيل فحص القواعد وإظهار التوصيات الفورية</span>
            <input
              type="checkbox"
              checked={draft.enabled}
              onChange={(e) => setDraft((d) => ({ ...d, enabled: e.target.checked }))}
              className="h-4 w-4 rounded accent-primary"
            />
          </label>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4 tabular-nums">
            <label className="block text-xs font-medium text-foreground">
              أقصى تكلفة شراء CPA ({currency})
              <input
                type="number"
                min={1}
                max={500}
                step={0.5}
                value={draft.maxCpa}
                onChange={(e) => setDraft((d) => ({ ...d, maxCpa: Number(e.target.value) || 1 }))}
                className="mt-1 w-full rounded-lg border border-input bg-background px-3 py-1.5 text-xs font-semibold outline-none focus:border-primary"
              />
            </label>

            <label className="block text-xs font-medium text-foreground">
              تنبيه الإنفاق بلا نتائج ({currency})
              <input
                type="number"
                min={1}
                max={200}
                step={0.5}
                value={draft.minSpendNoResults}
                onChange={(e) =>
                  setDraft((d) => ({ ...d, minSpendNoResults: Number(e.target.value) || 1 }))
                }
                className="mt-1 w-full rounded-lg border border-input bg-background px-3 py-1.5 text-xs font-semibold outline-none focus:border-primary"
              />
            </label>

            <label className="block text-xs font-medium text-foreground">
              عتبة ROAS للتوسّع (+20%)
              <input
                type="number"
                min={1}
                max={20}
                step={0.5}
                value={draft.scaleRoasThreshold}
                onChange={(e) =>
                  setDraft((d) => ({ ...d, scaleRoasThreshold: Number(e.target.value) || 1 }))
                }
                className="mt-1 w-full rounded-lg border border-input bg-background px-3 py-1.5 text-xs font-semibold outline-none focus:border-primary"
              />
            </label>

            <label className="block text-xs font-medium text-foreground">
              أقصى تكرار قبل التشبّع (Frequency)
              <input
                type="number"
                min={1.5}
                max={15}
                step={0.5}
                value={draft.maxFrequency}
                onChange={(e) =>
                  setDraft((d) => ({ ...d, maxFrequency: Number(e.target.value) || 2 }))
                }
                className="mt-1 w-full rounded-lg border border-input bg-background px-3 py-1.5 text-xs font-semibold outline-none focus:border-primary"
              />
            </label>
          </div>

          <div className="flex items-center justify-end gap-2">
            <Button
              type="button"
              size="sm"
              variant="ghost"
              onClick={() => {
                setDraft(activeConfig);
                setShowSettings(false);
              }}
            >
              إلغاء
            </Button>
            <Button
              type="button"
              size="sm"
              disabled={saveMutation.isPending}
              onClick={() => saveMutation.mutate(draft)}
            >
              {saveMutation.isPending ? "جارٍ الحفظ…" : "حفظ القواعد"}
            </Button>
          </div>
        </div>
      )}

      {!activeConfig.enabled ? null : alerts.length === 0 ? (
        <div className="flex items-center gap-2.5 rounded-xl border border-border bg-muted/20 p-3.5 text-xs text-muted-foreground">
          <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
          <span>
            لا توجد مخالفات أو تنبيهات عاجلة للحملات ضمن الفترة المحددة — جميع المؤشرات ضمن الحدود المعتمدة.
          </span>
        </div>
      ) : (
        <div className="divide-y divide-border rounded-xl border border-border">
          {alerts.map((alert) => {
            const Icon =
              alert.severity === "critical"
                ? ShieldAlert
                : alert.severity === "opportunity"
                  ? TrendingUp
                  : AlertTriangle;
            const iconColor =
              alert.severity === "critical"
                ? "text-destructive"
                : alert.severity === "opportunity"
                  ? "text-emerald-600 dark:text-emerald-400"
                  : "text-amber-600 dark:text-amber-400";

            return (
              <div
                key={alert.id}
                className="flex flex-col gap-3 p-3.5 sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="flex items-start gap-2.5 min-w-0">
                  <Icon className={`mt-0.5 h-4 w-4 shrink-0 ${iconColor}`} />
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs">
                      <span className="font-bold text-foreground">{alert.title}</span>
                      <span className="text-muted-foreground" aria-hidden="true">
                        ·
                      </span>
                      <span className="font-semibold text-foreground">{alert.campaignName}</span>
                    </div>
                    <p className="text-xs text-muted-foreground leading-relaxed">{alert.message}</p>
                    <p className="text-[11px] font-medium text-muted-foreground tabular-nums">
                      {alert.metricLabel}
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  {alert.recommendedAction === "pause" && (
                    <Button
                      type="button"
                      size="sm"
                      variant="destructive"
                      disabled={pauseMutation.isPending}
                      onClick={async () => {
                        const ok = await showConfirm({
                          title: "إيقاف الحملة مؤقتاً",
                          message: `هل تريد إيقاف الحملة «${alert.campaignName}» في Meta الآن لتفادي استنزاف الميزانية؟`,
                          confirmText: "إيقاف الحملة",
                          isDanger: true,
                        });
                        if (ok) pauseMutation.mutate(alert.campaignId);
                      }}
                      className="whitespace-nowrap"
                    >
                      <PauseCircle className="h-3.5 w-3.5" />
                      إيقاف الحملة
                    </Button>
                  )}

                  {alert.recommendedAction === "scale_budget" && alert.suggestedDailyBudget && (
                    <Button
                      type="button"
                      size="sm"
                      disabled={scaleMutation.isPending}
                      onClick={async () => {
                        const ok = await showConfirm({
                          title: "تأكيد رفع الميزانية اليومية",
                          message: `رفع الميزانية اليومية للحملة «${alert.campaignName}» إلى ${alert.suggestedDailyBudget} ${currency} يومياً (ضمن الحد الأقصى 10)؟`,
                          confirmText: "تحديث الميزانية",
                        });
                        if (ok) {
                          scaleMutation.mutate({
                            id: alert.campaignId,
                            dailyBudget: alert.suggestedDailyBudget!,
                          });
                        }
                      }}
                      className="whitespace-nowrap"
                    >
                      <TrendingUp className="h-3.5 w-3.5" />
                      رفع إلى {alert.suggestedDailyBudget} {currency}
                    </Button>
                  )}

                  {alert.recommendedAction === "refresh_creative" && (
                    <Link
                      to="/admin/ads"
                      search={{ tab: "ab" } as never}
                      className="inline-flex items-center rounded-lg border border-border px-3 py-1.5 text-xs font-semibold text-foreground hover:bg-muted whitespace-nowrap"
                    >
                      اختبار تصميم بديل
                    </Link>
                  )}

                  <Button
                    type="button"
                    size="icon"
                    variant="ghost"
                    aria-label="تجاهل التنبيه"
                    onClick={() =>
                      setDismissedIds((prev) => {
                        const next = new Set(prev);
                        next.add(alert.id);
                        return next;
                      })
                    }
                  >
                    <X className="h-3.5 w-3.5 text-muted-foreground" />
                  </Button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
