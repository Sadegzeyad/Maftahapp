import { useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import {
  BellRing,
  Send,
  Sparkles,
  Eye,
  Clock,
  ShoppingBag,
  Zap,
  Info,
  CheckCircle2,
} from "lucide-react";
import { toast } from "sonner";
import {
  dispatchWebNotification,
  getNotificationPermission,
  requestNotificationPermission,
} from "@/lib/notifications";
import {
  clearNotificationLogsServer,
  getNotificationLogsServer,
  saveNotificationLogServer,
  type NotificationCampaignLog,
} from "@/lib/notifications.functions";
import { useAdmin } from "@/hooks/useAdmin";
import { showConfirm } from "@/components/admin/ConfirmModal";

export const Route = createFileRoute("/admin/notifications")({
  head: () => ({
    meta: [
      { title: "إشعارات الويب | لوحة التحكم" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: AdminNotificationsPage,
});

const INITIAL_TEMPLATES = [
  {
    title: "🔥 تخفيضات كبرى وصلت المتجر!",
    body: "خصومات تصل إلى 40% على أرقى منتجات العناية والمكياج لفترة محدودة. تسوق الآن!",
    url: "/products?deals=1",
    tag: "تخفيضات كبرى",
    icon: Zap,
  },
  {
    title: "✨ وصول دفعة جديدة ومميزة!",
    body: "منتجات أصلية جديدة وصلت حديثاً إلى قسم العناية بالبشرة والعطور. اكتشفها الآن.",
    url: "/products?sort=newest",
    tag: "وصل حديثاً",
    icon: Sparkles,
  },
  {
    title: "🛒 سلتك تنتظرك — العرض ينتهي قريباً",
    body: "لا تفوت منتجاتك المفضلة، أتمم طلبك الآن واستفد من الشحن السريع إلى محافظتك.",
    url: "/cart",
    tag: "تذكير بالسلة",
    icon: ShoppingBag,
  },
];

function AdminNotificationsPage() {
  const qc = useQueryClient();
  const { isSuperAdmin, isRegularAdmin } = useAdmin();
  const canManage = isSuperAdmin || isRegularAdmin;

  const [title, setTitle] = useState("🔥 عرض حصري لعملاء مفتاح الجمال!");
  const [body, setBody] = useState(
    "استمتع بخصم 15% على جميع مستحضرات التجميل اليوم باستخدام الكود BEAUTY15",
  );
  const [url, setUrl] = useState("/products");
  const [permission, setPermission] = useState(() => getNotificationPermission());

  const fetchLogs = useServerFn(getNotificationLogsServer);
  const saveLog = useServerFn(saveNotificationLogServer);
  const clearLogs = useServerFn(clearNotificationLogsServer);

  const { data: logs = [], isLoading } = useQuery<NotificationCampaignLog[]>({
    queryKey: ["admin", "notification-logs"],
    queryFn: () => fetchLogs(),
  });

  const sendMutation = useMutation({
    mutationFn: async () => {
      if (!title.trim() || !body.trim()) {
        throw new Error("يرجى ملء عنوان ونص الإشعار");
      }
      const previewShown = await dispatchWebNotification(title.trim(), {
        body: body.trim(),
        url: url.trim() || "/",
        tag: "admin-broadcast-preview",
      });

      const updated = await saveLog({
        data: {
          title: title.trim(),
          body: body.trim(),
          url: url.trim() || "/",
          localPreviewShown: previewShown,
        },
      });
      return { updated, previewShown };
    },
    onSuccess: ({ updated, previewShown }) => {
      qc.setQueryData(["admin", "notification-logs"], updated);
      toast.success(
        previewShown
          ? "تم عرض المعاينة على جهازك وحفظ الحملة في سجل قاعدة البيانات"
          : "تم حفظ الحملة في السجل (لم تُفعّل إشعارات المتصفح على هذا الجهاز بعد)",
      );
    },
    onError: (e: unknown) => {
      toast.error(e instanceof Error ? e.message : "حدث خطأ أثناء حفظ الإشعار");
    },
  });

  const clearMutation = useMutation({
    mutationFn: () => clearLogs(),
    onSuccess: () => {
      qc.setQueryData(["admin", "notification-logs"], []);
      toast.success("تم مسح سجل الحملات من قاعدة البيانات");
    },
    onError: (e: unknown) => {
      toast.error(e instanceof Error ? e.message : "تعذر مسح السجل");
    },
  });

  const handleEnableBrowserPreview = async () => {
    const granted = await requestNotificationPermission();
    setPermission(getNotificationPermission());
    if (granted) {
      toast.success("تم تفعيل معاينة إشعارات المتصفح لهذا الجهاز");
    } else {
      toast.error("لم يتم منح إذن إشعارات المتصفح");
    }
  };

  const handleClearLogs = async () => {
    const confirmed = await showConfirm({
      title: "مسح سجل الإشعارات",
      message: "هل أنت متأكد من مسح سجل حملات الإشعارات المحفوظ في قاعدة البيانات؟",
      confirmText: "مسح السجل",
      isDanger: true,
    });
    if (!confirmed) return;
    clearMutation.mutate();
  };

  return (
    <div className="space-y-6 pb-12">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-border/60 pb-5">
        <div className="flex items-center gap-3">
          <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-primary/10 text-primary shadow-soft">
            <BellRing className="h-6 w-6" />
          </span>
          <div>
            <h1 className="text-xl font-black text-foreground sm:text-2xl">
              إدارة ومعاينة إشعارات الويب
            </h1>
            <p className="text-xs text-muted-foreground sm:text-sm">
              تصميم ومعاينة قوالب إشعارات المتصفح وحفظ سجل الحملات في قاعدة البيانات
            </p>
          </div>
        </div>

        {permission !== "granted" && permission !== "unsupported" && (
          <button
            type="button"
            onClick={handleEnableBrowserPreview}
            className="inline-flex items-center gap-2 rounded-xl border border-primary/30 bg-primary/10 px-4 py-2 text-xs font-bold text-primary transition hover:bg-primary/20"
          >
            <CheckCircle2 className="h-4 w-4" />
            تفعيل معاينة الإشعارات على هذا الجهاز
          </button>
        )}
      </div>

      {/* Honest delivery status banner */}
      <div className="flex items-start gap-3 rounded-2xl border border-amber-500/30 bg-amber-500/5 p-4 text-xs leading-relaxed text-muted-foreground">
        <Info className="mt-0.5 h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
        <div>
          <p className="font-bold text-foreground">ملاحظة تشغيلية حول البث الجماعي (Web Push)</p>
          <p className="mt-0.5">
            إرسال الإشعارات من هذه الصفحة يعرض معاينة حقيقية على متصفحك الحالي ويحفظ سجل الحملة في
            قاعدة البيانات لمشاركته مع فريق الإدارة. للبث الجماعي عن بُعد لجميع أجهزة الزوار، يلزم
            ربط مزوّد Web Push بمفاتيح VAPID وجدول اشتراكات الأجهزة.
          </p>
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        {/* Form Column */}
        <div className="space-y-6 lg:col-span-2">
          {/* Quick Templates */}
          <div className="rounded-2xl border border-border bg-card p-5 shadow-soft">
            <h2 className="flex items-center gap-2 text-sm font-extrabold text-foreground">
              <Sparkles className="h-4 w-4 text-primary" /> قوالب سريعة جاهزة:
            </h2>
            <div className="mt-3 grid gap-2.5 sm:grid-cols-3">
              {INITIAL_TEMPLATES.map((tmpl) => (
                <button
                  key={tmpl.tag}
                  type="button"
                  onClick={() => {
                    setTitle(tmpl.title);
                    setBody(tmpl.body);
                    setUrl(tmpl.url);
                    toast.info(`تم اختيار قالب: ${tmpl.tag}`);
                  }}
                  className="group flex flex-col items-start gap-1.5 rounded-xl border border-border/80 bg-muted/40 p-3 text-start transition-all hover:border-primary/60 hover:bg-card hover:shadow-soft"
                >
                  <span className="flex items-center gap-1 text-xs font-bold text-primary">
                    <tmpl.icon className="h-3.5 w-3.5" /> {tmpl.tag}
                  </span>
                  <span className="line-clamp-2 text-[11px] font-medium text-muted-foreground group-hover:text-foreground">
                    {tmpl.title}
                  </span>
                </button>
              ))}
            </div>
          </div>

          {/* Composer Card */}
          <div className="space-y-4 rounded-2xl border border-border bg-card p-6 shadow-soft">
            <h2 className="text-sm font-extrabold text-foreground">
              إنشاء معاينة وتسجيل حملة إشعار
            </h2>

            <div>
              <label className="mb-1.5 block text-xs font-bold text-muted-foreground">
                عنوان الإشعار
              </label>
              <input
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="مثال: خصم 20% على العطور اليوم فقط!"
                className="w-full rounded-xl border border-border bg-background px-4 py-2.5 text-sm font-bold text-foreground transition-colors focus:border-primary focus:outline-none"
              />
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-bold text-muted-foreground">
                نص الإشعار
              </label>
              <textarea
                rows={3}
                value={body}
                onChange={(e) => setBody(e.target.value)}
                placeholder="اكتب رسالة جذابة تحفز العميل على النقر وزيارة المتجر..."
                className="w-full rounded-xl border border-border bg-background p-4 text-sm text-foreground transition-colors focus:border-primary focus:outline-none"
              />
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-bold text-muted-foreground">
                رابط التوجيه عند النقر (URL)
              </label>
              <input
                type="text"
                value={url}
                onChange={(e) => setUrl(e.target.value)}
                placeholder="/products?deals=1"
                className="w-full rounded-xl border border-border bg-background px-4 py-2.5 text-sm text-foreground transition-colors focus:border-primary focus:outline-none"
              />
            </div>

            <div className="flex items-center justify-between gap-3 pt-2">
              <button
                type="button"
                onClick={() => sendMutation.mutate()}
                disabled={sendMutation.isPending || !canManage}
                className="flex items-center gap-2 rounded-xl gradient-gold px-6 py-3 text-sm font-extrabold text-primary-foreground shadow-soft transition-transform hover:opacity-95 active:scale-95 disabled:opacity-50"
              >
                {sendMutation.isPending ? (
                  <div className="h-4 w-4 animate-spin rounded-full border-2 border-primary-foreground border-t-transparent" />
                ) : (
                  <>
                    <Send className="h-4 w-4" /> معاينة الإشعار وحفظه في السجل
                  </>
                )}
              </button>
            </div>
          </div>
        </div>

        {/* Preview & Logs Column */}
        <div className="space-y-6">
          {/* Live Mobile Notification Preview */}
          <div className="rounded-2xl border border-border bg-card p-5 shadow-soft">
            <h2 className="mb-4 flex items-center gap-2 text-xs font-extrabold text-foreground">
              <Eye className="h-4 w-4 text-primary" /> معاينة الإشعار على شاشة الجوال:
            </h2>

            <div className="rounded-2xl border border-border/80 bg-slate-900 p-4 text-white shadow-2xl">
              <div className="flex items-center gap-2 border-b border-white/10 pb-2.5 text-[11px] text-slate-400">
                <span className="flex h-5 w-5 items-center justify-center rounded-md bg-amber-500 text-[10px] font-black text-slate-950">
                  إ
                </span>
                <span className="font-bold text-slate-200">مفتاح الجمال • الآن</span>
              </div>
              <div className="mt-3 flex items-start gap-3">
                <div className="min-w-0 flex-1">
                  <p className="text-xs font-bold text-white">{title || "عنوان الإشعار"}</p>
                  <p className="mt-1 line-clamp-3 text-[11px] leading-relaxed text-slate-300">
                    {body ||
                      "نص الإشعار الترويجي سيظهر للعميل هنا على شاشة القفل أو شريط التنبيهات."}
                  </p>
                </div>
              </div>
            </div>
          </div>

          {/* Notification History Log */}
          <div className="rounded-2xl border border-border bg-card p-5 shadow-soft">
            <div className="mb-3 flex items-center justify-between border-b border-border/60 pb-3">
              <h2 className="flex items-center gap-1.5 text-xs font-extrabold text-foreground">
                <Clock className="h-3.5 w-3.5 text-primary" /> سجل الحملات المحفوظة
              </h2>
              {logs.length > 0 && canManage && (
                <button
                  type="button"
                  onClick={() => void handleClearLogs()}
                  disabled={clearMutation.isPending}
                  className="text-[11px] text-destructive hover:underline disabled:opacity-50"
                >
                  مسح السجل
                </button>
              )}
            </div>

            {isLoading ? (
              <p className="py-6 text-center text-xs text-muted-foreground">جاري تحميل السجل...</p>
            ) : logs.length === 0 ? (
              <p className="py-6 text-center text-xs text-muted-foreground">
                لم يتم تسجيل أي حملات إشعارات بعد.
              </p>
            ) : (
              <div className="space-y-3">
                {logs.map((log) => (
                  <div
                    key={log.id}
                    className="space-y-1 rounded-xl border border-border/60 bg-muted/30 p-3 text-xs"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="max-w-[180px] truncate font-bold text-foreground">
                        {log.title}
                      </span>
                      <span className="text-[10px] text-muted-foreground">
                        {new Date(log.sentAt).toLocaleString("ar-YE", {
                          day: "numeric",
                          month: "short",
                          hour: "2-digit",
                          minute: "2-digit",
                        })}
                      </span>
                    </div>
                    <p className="line-clamp-2 text-[11px] text-muted-foreground">{log.body}</p>
                    <div className="flex items-center justify-between pt-1 text-[10px] font-bold text-primary">
                      <span>
                        {log.deliveryMode === "local_preview"
                          ? "معاينة محلية + محفوظ بالسجل"
                          : "محفوظ بالسجل"}
                      </span>
                      <span className="text-muted-foreground underline">{log.url}</span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
