import { useEffect, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import {
  RefreshCw,
  Trash2,
  Play,
  Pause,
  Save,
  Settings2,
  Archive,
  Wallet,
  ExternalLink,
  CheckCircle2,
  AlertCircle,
  Package,
  ChevronDown,
  ChevronUp,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  getMetaCloudStatus,
  getAvailableMetaAssets,
  saveActiveMetaAssets,
} from "@/lib/meta/cloud.functions";
import {
  setMetaCampaignStatus,
  deleteMetaCampaign,
  setMetaCampaignBudget,
  archiveMetaCampaign,
} from "@/lib/meta/ads-tools.functions";
import { fromMetaMinorUnits } from "@/lib/meta/helpers";
import { toast } from "sonner";
import { MetaAdCreator } from "./MetaAdCreator";
import { showConfirm } from "@/components/admin/ConfirmModal";

const inputClass =
  "w-full rounded-xl border border-input bg-background px-3 py-2 text-sm text-foreground outline-none transition focus:border-primary";

function formatMinor(raw: string | undefined, currency: string | undefined): string {
  if (!raw) return "—";
  const val = fromMetaMinorUnits(raw, currency);
  if (val === null) return "—";
  return `${val.toLocaleString("en-US", { maximumFractionDigits: 2 })} ${currency ?? ""}`.trim();
}

export function MetaCloudPanel({ manage = false }: { manage?: boolean }) {
  const fetchStatus = useServerFn(getMetaCloudStatus);
  const setStatus = useServerFn(setMetaCampaignStatus);
  const remove = useServerFn(deleteMetaCampaign);
  const fetchAssets = useServerFn(getAvailableMetaAssets);
  const saveAssets = useServerFn(saveActiveMetaAssets);
  const budgetFn = useServerFn(setMetaCampaignBudget);
  const archiveFn = useServerFn(archiveMetaCampaign);
  const qc = useQueryClient();

  const [open, setOpen] = useState(false);
  const [showQuickCreator, setShowQuickCreator] = useState(false);
  const [pick, setPick] = useState<{
    accountId: string;
    pixelId: string;
    pageId: string;
    catalogId: string;
  }>({
    accountId: "",
    pixelId: "",
    pageId: "",
    catalogId: "",
  });
  const [budgetEdit, setBudgetEdit] = useState<{ id: string; value: string } | null>(null);

  const { data, error, isFetching, refetch } = useQuery({
    queryKey: ["meta-cloud-status"],
    queryFn: () => fetchStatus(),
    staleTime: 900_000,
  });

  useEffect(() => {
    if (data?.active) {
      setPick({
        accountId: data.active.accountId ?? "",
        pixelId: data.active.pixelId ?? "",
        pageId: data.active.pageId ?? "",
        catalogId: data.active.catalogId ?? "",
      });
    }
  }, [data?.active]);

  const assets = useQuery({
    queryKey: ["meta-cloud-assets", pick.accountId],
    queryFn: () => fetchAssets({ data: pick.accountId ? { accountId: pick.accountId } : {} }),
    enabled: open,
    staleTime: 900_000,
  });

  const save = useMutation({
    mutationFn: () =>
      saveAssets({
        data: {
          accountId: pick.accountId,
          pixelId: pick.pixelId,
          pageId: pick.pageId,
          catalogId: pick.catalogId.trim() ? pick.catalogId.trim() : null,
        },
      }),
    onSuccess: () => {
      toast.success("تم حفظ الأصول النشطة ومزامنتها عبر جميع صفحات Meta");
      setOpen(false);
      void qc.invalidateQueries({ queryKey: ["meta-cloud-status"] });
      void qc.invalidateQueries({ queryKey: ["meta-settings"] });
      void qc.invalidateQueries({ queryKey: ["meta-campaigns"] });
      void qc.invalidateQueries({ queryKey: ["meta-live-insights"] });
      void qc.invalidateQueries({ queryKey: ["meta-catalog-sync-state"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const mutation = useMutation({
    mutationFn: async (a: {
      id: string;
      status?: "ACTIVE" | "PAUSED";
      budget?: number;
      archive?: boolean;
    }) =>
      a.budget
        ? budgetFn({ data: { campaignId: a.id, dailyBudget: a.budget, confirmed: true } })
        : a.archive
          ? archiveFn({ data: { campaignId: a.id, confirmed: true } })
          : a.status
            ? setStatus({ data: { campaignId: a.id, status: a.status, confirmed: true } })
            : remove({ data: { campaignId: a.id, confirmed: true } }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["meta-cloud-status"] });
      void qc.invalidateQueries({ queryKey: ["meta-campaigns"] });
      toast.success("تم حفظ التغيير لدى Meta");
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const renderOptions = (list: { id: string; name: string }[] | undefined, current: string) => {
    const items = list ?? [];
    const merged =
      items.some((x) => x.id === current) || !current
        ? items
        : [{ id: current, name: "المحفوظ حالياً" }, ...items];
    return merged.map((x) => (
      <option key={x.id} value={x.id}>
        {x.name} — {x.id}
      </option>
    ));
  };

  const activePageName =
    data?.pages.find((p) => p.id === data.active.pageId)?.name ?? data?.active.pageId;
  const currency = data?.account?.currency ?? "USD";

  return (
    <section
      dir="rtl"
      className="rounded-2xl border border-border bg-card p-5 text-card-foreground shadow-sm"
    >
      {/* Top Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <h2 className="text-base font-bold text-foreground">اتصال Meta السحابي والأصول النشطة</h2>
          {isFetching && !data ? (
            <span className="text-xs text-muted-foreground">جارٍ التحقق…</span>
          ) : data?.connected ? (
            <span className="inline-flex items-center gap-1 rounded-md bg-emerald-500/10 px-2 py-0.5 text-xs font-semibold text-emerald-700 dark:text-emerald-400">
              <CheckCircle2 className="h-3.5 w-3.5" />
              متصل
            </span>
          ) : (
            <span className="inline-flex items-center gap-1 rounded-md bg-destructive/10 px-2 py-0.5 text-xs font-semibold text-destructive">
              <AlertCircle className="h-3.5 w-3.5" />
              غير متحقق
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button variant="outline" size="sm" onClick={() => setOpen((o) => !o)}>
            <Settings2 className="h-4 w-4" />
            تبديل الأصول النشطة
          </Button>
          <Button variant="outline" size="sm" disabled={isFetching} onClick={() => void refetch()}>
            <RefreshCw className={`h-4 w-4 ${isFetching ? "animate-spin" : ""}`} />
            تحديث حي
          </Button>
        </div>
      </div>

      {(error || data?.error) && (
        <p
          role="alert"
          className="mt-3 rounded-xl border border-destructive/30 bg-destructive/5 px-3 py-2 text-xs text-destructive"
        >
          {error?.message || data?.error}
        </p>
      )}

      {/* Active Assets Summary Grid */}
      {data && (
        <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div className="rounded-xl border border-border bg-muted/30 p-3">
            <p className="text-[11px] font-medium text-muted-foreground">الحساب الإعلاني</p>
            <p className="mt-1 truncate text-sm font-semibold text-foreground">
              {data.account?.name || `act_${data.active.accountId}`}
            </p>
            <p className="mt-0.5 font-mono text-[11px] text-muted-foreground tabular-nums">
              {data.active.accountId} · {currency}
            </p>
          </div>

          <div className="rounded-xl border border-border bg-muted/30 p-3">
            <p className="text-[11px] font-medium text-muted-foreground">البكسل (Pixel / Dataset)</p>
            <p className="mt-1 truncate text-sm font-semibold text-foreground">
              {data.pixelName || data.pixelId}
            </p>
            <p className="mt-0.5 text-[11px] text-muted-foreground tabular-nums">
              <span className="font-mono">{data.pixelId}</span> ·{" "}
              <span className={data.pixelVerified ? "text-emerald-600 dark:text-emerald-400" : "text-amber-600 dark:text-amber-400"}>
                {data.pixelVerified ? "متحقق" : "غير متحقق"}
              </span>
            </p>
          </div>

          <div className="rounded-xl border border-border bg-muted/30 p-3">
            <p className="text-[11px] font-medium text-muted-foreground">الصفحة الرئيسية</p>
            <a
              className="mt-1 block truncate text-sm font-semibold text-primary hover:underline"
              href={`https://www.facebook.com/${data.active.pageId}`}
              target="_blank"
              rel="noreferrer"
            >
              {activePageName}
            </a>
            <p className="mt-0.5 font-mono text-[11px] text-muted-foreground tabular-nums">
              {data.active.pageId}
            </p>
          </div>

          <div className="rounded-xl border border-border bg-muted/30 p-3">
            <p className="flex items-center gap-1 text-[11px] font-medium text-muted-foreground">
              <Package className="h-3 w-3" />
              الكتالوج (Catalog)
            </p>
            <p className="mt-1 truncate text-sm font-semibold text-foreground">
              {data.catalogName || (data.catalogId ? `#${data.catalogId}` : "غير محدد")}
            </p>
            <p className="mt-0.5 text-[11px] text-muted-foreground tabular-nums">
              {data.catalogId ? (
                <>
                  <span className="font-mono">{data.catalogId}</span> ·{" "}
                  <span className={data.catalogVerified ? "text-emerald-600 dark:text-emerald-400" : "text-amber-600 dark:text-amber-400"}>
                    {data.catalogVerified ? "مرتبط" : "بانتظار التحقق"}
                  </span>
                </>
              ) : (
                "حدده من الأصول النشطة أو عبر خلاصة XML"
              )}
            </p>
          </div>
        </div>
      )}

      {/* Active Assets Editor Drawer */}
      {open && (
        <div className="mt-4 space-y-3 rounded-xl border border-border bg-muted/20 p-4">
          {assets.isFetching && (
            <p className="text-xs text-muted-foreground">جارٍ جلب الأصول المتاحة من Meta…</p>
          )}
          {(assets.error || assets.data?.error) && (
            <p role="alert" className="text-xs text-destructive">
              {assets.error?.message || assets.data?.error}
            </p>
          )}

          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            <label className="block space-y-1 text-xs font-medium text-foreground">
              <span>الحساب الإعلاني</span>
              <select
                className={inputClass}
                value={pick.accountId}
                onChange={(e) => setPick((p) => ({ ...p, accountId: e.target.value, pixelId: "" }))}
              >
                {renderOptions(assets.data?.accounts, pick.accountId)}
              </select>
            </label>

            <label className="block space-y-1 text-xs font-medium text-foreground">
              <span>البكسل (Meta Pixel)</span>
              <select
                className={inputClass}
                value={pick.pixelId}
                onChange={(e) => setPick((p) => ({ ...p, pixelId: e.target.value }))}
              >
                <option value="">اختر البكسل</option>
                {renderOptions(assets.data?.pixels, pick.pixelId)}
              </select>
            </label>

            <label className="block space-y-1 text-xs font-medium text-foreground">
              <span>الصفحة</span>
              <select
                className={inputClass}
                value={pick.pageId}
                onChange={(e) => setPick((p) => ({ ...p, pageId: e.target.value }))}
              >
                {renderOptions(assets.data?.pages, pick.pageId)}
              </select>
            </label>

            <label className="block space-y-1 text-xs font-medium text-foreground">
              <span>كتالوج المنتجات (اختياري)</span>
              {assets.data?.catalogs && assets.data.catalogs.length > 0 ? (
                <select
                  className={inputClass}
                  value={pick.catalogId}
                  onChange={(e) => setPick((p) => ({ ...p, catalogId: e.target.value }))}
                >
                  <option value="">بدون كتالوج محدد</option>
                  {renderOptions(assets.data.catalogs, pick.catalogId)}
                </select>
              ) : (
                <input
                  type="text"
                  dir="ltr"
                  placeholder="أدخل معرّف الكتالوج الرقمي (مثال: 123456789012345)"
                  className={`${inputClass} font-mono`}
                  value={pick.catalogId}
                  onChange={(e) =>
                    setPick((p) => ({ ...p, catalogId: e.target.value.replace(/\D/g, "") }))
                  }
                />
              )}
            </label>
          </div>

          <div className="flex items-center justify-end gap-2 pt-1">
            <Button variant="ghost" size="sm" onClick={() => setOpen(false)}>
              إغلاق
            </Button>
            <Button
              size="sm"
              disabled={save.isPending || !pick.accountId || !pick.pixelId || !pick.pageId}
              onClick={() => save.mutate()}
            >
              <Save className="h-4 w-4" />
              {save.isPending ? "جارٍ الحفظ…" : "حفظ الأصول النشطة"}
            </Button>
          </div>
        </div>
      )}

      {data?.partial && (
        <p className="mt-2 text-xs text-muted-foreground">
          ملاحظة: يتم عرض أول دفعة من الأصول/الحملات فقط.
        </p>
      )}

      {/* Campaigns Manager (Single Unified List — No Duplicates) */}
      {manage && (
        <div className="mt-5 border-t border-border pt-5">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-bold text-foreground">
                الحملات الحيّة في الحساب الإعلاني ({data?.campaigns.length ?? 0})
              </h3>
              <p className="text-xs text-muted-foreground">
                تحكم مباشر في حالة الحملات والميزانية اليومية لدى Meta.
              </p>
            </div>
            <Button
              variant="outline"
              size="sm"
              onClick={() => setShowQuickCreator((v) => !v)}
            >
              {showQuickCreator ? (
                <>
                  <ChevronUp className="h-4 w-4" />
                  إخفاء المنشئ السريع
                </>
              ) : (
                <>
                  <ChevronDown className="h-4 w-4" />
                  إنشاء إعلان سريع
                </>
              )}
            </Button>
          </div>

          {data?.campaignsVerified && data.campaigns.length === 0 && (
            <p className="rounded-xl border border-dashed border-border py-8 text-center text-sm text-muted-foreground">
              لا توجد حملات نشطة أو متوقفة حالياً في هذا الحساب الإعلاني.
            </p>
          )}

          {data && !data.campaignsVerified && (
            <p role="alert" className="rounded-xl border border-destructive/30 bg-destructive/5 p-3 text-xs text-destructive">
              تعذر قراءة الحملات من Meta؛ تحقق من اتصال الموصّل السحابي أو صلاحيات الحساب.
            </p>
          )}

          {data?.campaigns && data.campaigns.length > 0 && (
            <div className="divide-y divide-border rounded-xl border border-border">
              {data.campaigns.map((c) => {
                const isActive = c.status === "ACTIVE";
                const currentDaily = fromMetaMinorUnits(c.daily_budget, currency);
                return (
                  <div
                    key={c.id}
                    className="flex flex-col gap-3 p-4 transition hover:bg-muted/20 lg:flex-row lg:items-center lg:justify-between"
                  >
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="truncate text-sm font-bold text-foreground">{c.name}</p>
                        <span
                          className={`inline-flex items-center rounded-md px-2 py-0.5 text-[11px] font-semibold ${
                            isActive
                              ? "bg-emerald-500/10 text-emerald-700 dark:text-emerald-400"
                              : "bg-muted text-muted-foreground"
                          }`}
                        >
                          {isActive ? "مفعّلة" : "متوقفة"}
                        </span>
                        {c.effective_status && c.effective_status !== c.status && (
                          <span className="text-[11px] text-muted-foreground">
                            الحالة الفعلية: {c.effective_status}
                          </span>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground tabular-nums">
                        <span className="font-mono">#{c.id}</span>
                        <span>·</span>
                        <span>
                          اليومية:{" "}
                          <strong className="text-foreground">
                            {formatMinor(c.daily_budget, currency)}
                          </strong>
                        </span>
                        {c.lifetime_budget && (
                          <>
                            <span>·</span>
                            <span>الإجمالية: {formatMinor(c.lifetime_budget, currency)}</span>
                          </>
                        )}
                        {c.budget_remaining && (
                          <>
                            <span>·</span>
                            <span>المتبقية: {formatMinor(c.budget_remaining, currency)}</span>
                          </>
                        )}
                        {c.start_time && (
                          <>
                            <span>·</span>
                            <span>
                              البدء: {new Date(c.start_time).toLocaleDateString("ar-SA")}
                            </span>
                          </>
                        )}
                        <span>·</span>
                        <a
                          className="inline-flex items-center gap-1 text-primary hover:underline"
                          href={`https://adsmanager.facebook.com/adsmanager/manage/campaigns?act=${data.active.accountId}&selected_campaign_ids=${c.id}`}
                          target="_blank"
                          rel="noreferrer"
                        >
                          مدير الإعلانات
                          <ExternalLink className="h-3 w-3" />
                        </a>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      {budgetEdit?.id === c.id && (
                        <form
                          className="flex items-center gap-1.5"
                          onSubmit={async (e) => {
                            e.preventDefault();
                            const n = Number(budgetEdit.value);
                            if (!Number.isInteger(n) || n < 1 || n > 10) {
                              toast.error("أدخل رقماً صحيحاً بين 1 و10");
                              return;
                            }
                            const ok = await showConfirm({
                              title: "تعديل الميزانية اليومية",
                              message: `تعيين ${n} ${currency} يومياً لـ«${c.name}»؟`,
                              confirmText: "تحديث",
                            });
                            if (ok) {
                              mutation.mutate({ id: c.id, budget: n });
                              setBudgetEdit(null);
                            }
                          }}
                        >
                          <input
                            type="number"
                            min={1}
                            max={10}
                            step={1}
                            value={budgetEdit.value}
                            onChange={(e) =>
                              setBudgetEdit({ id: c.id, value: e.target.value })
                            }
                            className="w-16 rounded-lg border border-input bg-background px-2 py-1 text-xs tabular-nums"
                            aria-label="الميزانية اليومية"
                          />
                          <Button size="sm" type="submit" disabled={mutation.isPending}>
                            حفظ
                          </Button>
                          <Button
                            size="sm"
                            type="button"
                            variant="ghost"
                            onClick={() => setBudgetEdit(null)}
                          >
                            إلغاء
                          </Button>
                        </form>
                      )}

                      <Button
                        size="sm"
                        variant="outline"
                        disabled={mutation.isPending}
                        onClick={async () => {
                          const status = isActive ? "PAUSED" : "ACTIVE";
                          const ok = await showConfirm({
                            title: status === "ACTIVE" ? "تشغيل الحملة" : "إيقاف الحملة",
                            message:
                              status === "ACTIVE"
                                ? `تشغيل «${c.name}» بميزانيتها الحالية؟ قد يبدأ الإنفاق الفعلي.`
                                : `إيقاف «${c.name}» مؤقتاً؟`,
                            confirmText: status === "ACTIVE" ? "تشغيل" : "إيقاف",
                          });
                          if (ok) mutation.mutate({ id: c.id, status });
                        }}
                      >
                        {isActive ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
                        {isActive ? "إيقاف" : "تشغيل"}
                      </Button>

                      <Button
                        size="icon"
                        variant="outline"
                        title="تعديل الميزانية اليومية"
                        aria-label={`ميزانية ${c.name}`}
                        disabled={mutation.isPending}
                        onClick={() =>
                          setBudgetEdit(
                            budgetEdit?.id === c.id
                              ? null
                              : {
                                  id: c.id,
                                  value: String(
                                    currentDaily && currentDaily >= 1 && currentDaily <= 10
                                      ? Math.round(currentDaily)
                                      : 2,
                                  ),
                                },
                          )
                        }
                      >
                        <Wallet className="h-4 w-4" />
                      </Button>

                      <Button
                        size="icon"
                        variant="outline"
                        title="أرشفة الحملة"
                        aria-label={`أرشفة ${c.name}`}
                        disabled={mutation.isPending}
                        onClick={async () => {
                          const ok = await showConfirm({
                            title: "أرشفة الحملة",
                            message: `أرشفة «${c.name}»؟ ستتوقف ولن تظهر بالقائمة.`,
                            confirmText: "أرشفة",
                          });
                          if (ok) mutation.mutate({ id: c.id, archive: true });
                        }}
                      >
                        <Archive className="h-4 w-4" />
                      </Button>

                      <Button
                        size="icon"
                        variant="destructive"
                        title="حذف الحملة نهائياً"
                        aria-label={`حذف ${c.name}`}
                        disabled={mutation.isPending}
                        onClick={async () => {
                          const ok = await showConfirm({
                            title: "حذف الحملة نهائياً",
                            message: `حذف «${c.name}» من Meta نهائياً؟`,
                            confirmText: "حذف نهائي",
                            isDanger: true,
                          });
                          if (ok) mutation.mutate({ id: c.id });
                        }}
                      >
                        <Trash2 className="h-4 w-4" />
                      </Button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {showQuickCreator && <MetaAdCreator />}
        </div>
      )}
    </section>
  );
}
