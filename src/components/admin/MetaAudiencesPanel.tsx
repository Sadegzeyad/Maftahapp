import { useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import {
  CopyPlus,
  RefreshCw,
  ShieldCheck,
  Trash2,
  UploadCloud,
  Users,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { showConfirm } from "@/components/admin/ConfirmModal";
import {
  createMetaLookalikeAudience,
  getMetaAudienceSegmentsSummary,
  removeSavedMetaAudienceRecord,
  syncMetaCustomAudience,
} from "@/lib/meta/automation.functions";
import type { AudienceSegmentKey, SavedMetaAudienceRecord } from "@/lib/meta/automation";

const SEGMENT_ORDER: AudienceSegmentKey[] = [
  "repeat_buyers",
  "top_20_spenders",
  "abandoned_30d",
];

const SEGMENT_TITLES: Record<AudienceSegmentKey, string> = {
  repeat_buyers: "المشتريات المتكررات (طلبان مدفوعان فأكثر)",
  top_20_spenders: "أعلى 20% إنفاقاً (عملاء VIP)",
  abandoned_30d: "السلات المتروكة خلال آخر 30 يوماً",
};

export function MetaAudiencesPanel() {
  const qc = useQueryClient();
  const fetchSummary = useServerFn(getMetaAudienceSegmentsSummary);
  const syncCustomFn = useServerFn(syncMetaCustomAudience);
  const createLalFn = useServerFn(createMetaLookalikeAudience);
  const removeRecordFn = useServerFn(removeSavedMetaAudienceRecord);

  const summaryQuery = useQuery({
    queryKey: ["meta-audiences-summary"],
    queryFn: () => fetchSummary(),
    staleTime: 60_000,
  });

  const [lookalikeSource, setLookalikeSource] = useState<SavedMetaAudienceRecord | null>(null);
  const [lalName, setLalName] = useState("");
  const [lalCountry, setLalCountry] = useState("YE");
  const [lalRatio, setLalRatio] = useState(0.01);

  const syncMutation = useMutation({
    mutationFn: (vars: {
      segment: AudienceSegmentKey;
      existingMetaAudienceId?: string | undefined;
    }) =>
      syncCustomFn({
        data: {
          segment: vars.segment,
          ...(vars.existingMetaAudienceId
            ? { existingMetaAudienceId: vars.existingMetaAudienceId }
            : {}),
        },
      }),
    onSuccess: (res) => {
      void qc.invalidateQueries({ queryKey: ["meta-audiences-summary"] });
      toast.success(
        `تمت مزامنة الجمهور بنجاح (${res.uploadedCount} عميل مشفّرة بـ SHA-256 في Meta)`,
      );
    },
    onError: (e: Error) => toast.error(e.message || "تعذرت مزامنة الجمهور مع Meta"),
  });

  const lalMutation = useMutation({
    mutationFn: () => {
      if (!lookalikeSource) throw new Error("اختر جمهوراً مخصصاً أولاً");
      return createLalFn({
        data: {
          sourceMetaAudienceId: lookalikeSource.metaAudienceId,
          name:
            lalName.trim() ||
            `جمهور مشابه ${Math.round(lalRatio * 100)}% (${lalCountry}) — ${lookalikeSource.name.slice(0, 40)}`,
          country: lalCountry,
          ratio: lalRatio,
        },
      });
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["meta-audiences-summary"] });
      toast.success("تم إنشاء الجمهور المشابه (Lookalike) في Meta بنجاح");
      setLookalikeSource(null);
      setLalName("");
    },
    onError: (e: Error) => toast.error(e.message || "تعذر إنشاء الجمهور المشابه"),
  });

  const removeMutation = useMutation({
    mutationFn: (metaAudienceId: string) =>
      removeRecordFn({ data: { metaAudienceId } }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["meta-audiences-summary"] });
      toast.success("تمت إزالة السجل من القائمة المحلية");
    },
    onError: (e: Error) => toast.error(e.message || "تعذر الحذف"),
  });

  const data = summaryQuery.data;
  const savedAudiences = data?.savedAudiences ?? [];

  return (
    <section dir="rtl" className="space-y-6">
      {/* Header & Privacy Compliance Summary */}
      <div className="flex flex-wrap items-start justify-between gap-4 rounded-2xl border border-border bg-card p-5">
        <div className="space-y-1.5">
          <div className="flex items-center gap-2">
            <Users className="h-4 w-4 text-primary" />
            <h2 className="text-base font-bold text-foreground">
              الجماهير المخصصة والمشابهة (Custom & Lookalike Audiences)
            </h2>
          </div>
          <p className="text-xs text-muted-foreground leading-relaxed max-w-3xl">
            بناء شرائح عالية التحويل من عملاء المتجر الموافقين إعلانياً فقط، مع تشفير كامل لبيانات
            الاتصال عبر SHA-256 على الخادم قبل الإرسال إلى Meta.
          </p>
          <div className="flex flex-wrap items-center gap-2 pt-1 text-xs text-muted-foreground tabular-nums">
            <ShieldCheck className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
            <span>
              إجمالي العملاء الموافقين إعلانياً:{" "}
              <strong className="text-foreground">{data?.totalConsentedCustomers ?? 0}</strong>
            </span>
            <span aria-hidden="true">·</span>
            <span>السلات المتروكة (30 يوم): {data?.abandoned30dTotalUnfiltered ?? 0} إجمالاً</span>
            <span aria-hidden="true">·</span>
            <span>تشفير خادمي SHA-256</span>
          </div>
        </div>

        <Button
          type="button"
          size="sm"
          variant="outline"
          disabled={summaryQuery.isFetching}
          onClick={() => void summaryQuery.refetch()}
          className="whitespace-nowrap shrink-0"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${summaryQuery.isFetching ? "animate-spin" : ""}`} />
          تحديث الأعداد
        </Button>
      </div>

      {/* Segment Builder Grid */}
      <div className="rounded-2xl border border-border bg-card">
        <div className="border-b border-border px-5 py-3.5">
          <h3 className="text-sm font-bold text-foreground">
            شرائح العملاء الجاهزة للمزامنة الآمنة
          </h3>
        </div>

        {summaryQuery.isLoading ? (
          <div className="space-y-3 p-5">
            {[1, 2, 3].map((n) => (
              <div key={n} className="h-14 animate-pulse rounded-lg bg-muted/40" />
            ))}
          </div>
        ) : (
          <div className="divide-y divide-border">
            {SEGMENT_ORDER.map((segKey) => {
              const seg = data?.segments[segKey];
              const existing = savedAudiences.find(
                (a) => a.subtype === "CUSTOM" && a.segment === segKey,
              );
              const count = seg?.count ?? 0;

              return (
                <div
                  key={segKey}
                  className="flex flex-col gap-3 px-5 py-4 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="space-y-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-sm">
                      <span className="font-bold text-foreground">{SEGMENT_TITLES[segKey]}</span>
                      <span className="text-muted-foreground" aria-hidden="true">
                        ·
                      </span>
                      <span className="text-xs font-semibold text-primary tabular-nums">
                        {count} عميل مؤهلة
                      </span>
                    </div>
                    <p className="text-xs text-muted-foreground">{seg?.description}</p>
                    {existing && (
                      <p className="text-[11px] text-muted-foreground tabular-nums">
                        مرتبط بالجمهور #{existing.metaAudienceId} · آخر تحديث:{" "}
                        {new Date(existing.lastSyncedAt).toLocaleDateString("ar-SA")} ({existing.uploadedCount} سجل)
                      </p>
                    )}
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <Button
                      type="button"
                      size="sm"
                      variant={existing ? "outline" : "default"}
                      disabled={syncMutation.isPending || count === 0}
                      onClick={async () => {
                        const ok = await showConfirm({
                          title: existing ? "تحديث الجمهور المخصص في Meta" : "إنشاء جمهور مخصص في Meta",
                          message: `سيتم تشفير ${count} سجل لعملاء موافقين إعلانياً عبر SHA-256 ورفعها إلى حساب Meta الإعلاني. هل تريد المتابعة؟`,
                          confirmText: existing ? "تحديث الآن" : "إنشاء ومزامنة",
                        });
                        if (ok) {
                          syncMutation.mutate({
                            segment: segKey,
                            existingMetaAudienceId: existing?.metaAudienceId,
                          });
                        }
                      }}
                      className="whitespace-nowrap"
                    >
                      <UploadCloud className="h-3.5 w-3.5" />
                      {existing ? "تحديث في Meta" : "إنشاء جمهور مخصص"}
                    </Button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Lookalike Creation Form (Inline Drawer when triggered) */}
      {lookalikeSource && (
        <div className="rounded-2xl border border-primary/40 bg-card p-5 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-bold text-foreground">
                إنشاء جمهور مشابه (Lookalike Audience)
              </h3>
              <p className="text-xs text-muted-foreground">
                المصدر: {lookalikeSource.name} (#{lookalikeSource.metaAudienceId})
              </p>
            </div>
            <Button
              type="button"
              size="sm"
              variant="ghost"
              onClick={() => setLookalikeSource(null)}
            >
              إلغاء
            </Button>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <label className="block text-xs font-semibold text-foreground">
              اسم الجمهور المشابه
              <input
                type="text"
                value={lalName}
                onChange={(e) => setLalName(e.target.value)}
                placeholder={`مشابه ${Math.round(lalRatio * 100)}% — ${lookalikeSource.name.slice(0, 28)}`}
                className="mt-1 w-full rounded-lg border border-input bg-background px-3 py-2 text-xs outline-none focus:border-primary"
              />
            </label>

            <label className="block text-xs font-semibold text-foreground">
              الدولة المستهدفة
              <select
                value={lalCountry}
                onChange={(e) => setLalCountry(e.target.value)}
                className="mt-1 w-full rounded-lg border border-input bg-background px-3 py-2 text-xs outline-none focus:border-primary"
              >
                <option value="YE">اليمن (YE)</option>
                <option value="SA">السعودية (SA)</option>
                <option value="AE">الإمارات (AE)</option>
                <option value="KW">الكويت (KW)</option>
              </select>
            </label>

            <label className="block text-xs font-semibold text-foreground">
              نسبة التشابه (الأدق 1% — الأوسع 5%)
              <select
                value={lalRatio}
                onChange={(e) => setLalRatio(Number(e.target.value))}
                className="mt-1 w-full rounded-lg border border-input bg-background px-3 py-2 text-xs tabular-nums outline-none focus:border-primary"
              >
                <option value={0.01}>1% (أعلى دقة وتشابه)</option>
                <option value={0.02}>2% (متوازن)</option>
                <option value={0.03}>3% (توسّع متوسط)</option>
                <option value={0.05}>5% (وصول أوسع)</option>
              </select>
            </label>
          </div>

          <div className="flex justify-end">
            <Button
              type="button"
              size="sm"
              disabled={lalMutation.isPending}
              onClick={() => lalMutation.mutate()}
            >
              <CopyPlus className="h-3.5 w-3.5" />
              {lalMutation.isPending ? "جارٍ الإنشاء في Meta…" : "إنشاء الجمهور المشابه"}
            </Button>
          </div>
        </div>
      )}

      {/* Saved Audiences Registry */}
      <div className="rounded-2xl border border-border bg-card">
        <div className="border-b border-border px-5 py-3.5">
          <h3 className="text-sm font-bold text-foreground">
            سجل الجماهير المحفوظة والمرتبطة بـ Meta ({savedAudiences.length})
          </h3>
        </div>

        {savedAudiences.length === 0 ? (
          <div className="p-6 text-center text-xs text-muted-foreground">
            لم يتم إنشاء أي جمهور مخصص بعد. اختر شريحة من الأعلى واضغط «إنشاء جمهور مخصص» للبدء.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-right text-xs">
              <thead className="border-b border-border bg-muted/20 text-muted-foreground">
                <tr>
                  <th className="px-4 py-2.5 font-semibold">اسم الجمهور</th>
                  <th className="px-4 py-2.5 font-semibold">النوع</th>
                  <th className="px-4 py-2.5 font-semibold">معرّف Meta</th>
                  <th className="px-4 py-2.5 font-semibold">السجلات / النطاق</th>
                  <th className="px-4 py-2.5 font-semibold">آخر مزامنة</th>
                  <th className="px-4 py-2.5 font-semibold">إجراءات</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border tabular-nums">
                {savedAudiences.map((aud) => (
                  <tr key={aud.id} className="hover:bg-muted/20">
                    <td className="px-4 py-3 font-semibold text-foreground">{aud.name}</td>
                    <td className="px-4 py-3 text-muted-foreground">
                      {aud.subtype === "LOOKALIKE"
                        ? `مشابه ${Math.round((aud.ratio ?? 0.01) * 100)}% (${aud.country ?? "YE"})`
                        : "جمهور مخصص (SHA-256)"}
                    </td>
                    <td className="px-4 py-3 font-mono text-[11px] text-muted-foreground">
                      {aud.metaAudienceId}
                    </td>
                    <td className="px-4 py-3 text-foreground">
                      {aud.subtype === "LOOKALIKE" ? "تلقائي من Meta" : `${aud.uploadedCount} عميل`}
                    </td>
                    <td className="px-4 py-3 text-muted-foreground">
                      {new Date(aud.lastSyncedAt).toLocaleDateString("ar-SA")}
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-1.5">
                        {aud.subtype === "CUSTOM" && (
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            onClick={() => {
                              setLookalikeSource(aud);
                              setLalName(`مشابه 1% — ${aud.name.slice(0, 32)}`);
                            }}
                            className="whitespace-nowrap"
                          >
                            <CopyPlus className="h-3.5 w-3.5" />
                            جمهور مشابه
                          </Button>
                        )}
                        <Button
                          type="button"
                          size="icon"
                          variant="ghost"
                          aria-label={`إزالة ${aud.name}`}
                          onClick={async () => {
                            const ok = await showConfirm({
                              title: "إزالة من السجل المحلي",
                              message: `إزالة «${aud.name}» من سجل المتجر؟ (سيبقى الجمهور موجوداً داخل مدير إعلانات Meta)`,
                              confirmText: "إزالة",
                              isDanger: true,
                            });
                            if (ok) removeMutation.mutate(aud.metaAudienceId);
                          }}
                        >
                          <Trash2 className="h-3.5 w-3.5 text-muted-foreground hover:text-destructive" />
                        </Button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </section>
  );
}
