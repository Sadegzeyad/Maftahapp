import { uiTones } from "@/lib/ui-tones";
import { useState, useEffect } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import {
  Users,
  DollarSign,
  TrendingUp,
  Copy,
  Check,
  Receipt,
  Gift,
  ArrowLeft,
  Lock,
  LogIn,
  CheckCircle2,
  AlertCircle,
  Clock,
  X,
  CreditCard,
  ChevronRight,
} from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useSessionUser } from "@/lib/account";
import { PageHeader } from "@/components/admin/ui/AdminUI";
import { InfluencerInsights } from "@/components/InfluencerInsights";
import { registerInfluencerSelf, requestInfluencerWithdrawal } from "@/lib/influencer.functions";

export const Route = createFileRoute("/influencer")({
  ssr: false,
  head: () => ({
    meta: [
      { title: "برنامج المؤثرين | مفتاح الجمال" },
      {
        name: "description",
        content: "برنامج المؤثرين في مفتاح الجمال: تابع روابطك التسويقية وعمولاتك وطلبات السحب.",
      },
      { property: "og:title", content: "برنامج المؤثرين | مفتاح الجمال" },
      {
        property: "og:description",
        content: "برنامج المؤثرين في مفتاح الجمال: تابع روابطك التسويقية وعمولاتك وطلبات السحب.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: InfluencerPortalPage,
});

function InfluencerPortalPage() {
  const queryClient = useQueryClient();
  const { userId, loading: loadingSession } = useSessionUser();
  const [copiedLink, setCopiedLink] = useState(false);
  const [copiedCode, setCopiedCode] = useState(false);
  const [activeTab, setActiveTab] = useState<"earnings" | "withdrawals">("earnings");

  // Modals
  const [isWithdrawModalOpen, setIsWithdrawModalOpen] = useState(false);

  // Withdraw form state
  const [withdrawAmount, setWithdrawAmount] = useState("");
  const [payoutMethod, setPayoutMethod] = useState("kuraimi");
  const [payoutDetails, setPayoutDetails] = useState("");

  // Self registration state
  const [isRegistering, setIsRegistering] = useState(false);
  const [regForm, setRegForm] = useState({
    name: "",
    phone: "",
    email: "",
    code: "",
  });

  // Server actions
  const registerInfluencerFn = useServerFn(registerInfluencerSelf);
  const requestWithdrawFn = useServerFn(requestInfluencerWithdrawal);

  // 1. Query for checking if user is an influencer
  const { data: influencerProfile, isLoading: isLoadingProfile } = useQuery({
    queryKey: ["my-influencer-profile", userId],
    queryFn: async () => {
      if (!userId) return null;
      const { data, error } = await supabase
        .from("influencers")
        .select("*")
        .eq("user_id", userId)
        .maybeSingle();
      if (error) throw error;
      return data;
    },
    enabled: !!userId,
  });

  // 2. Query for influencer earnings (referral commission history)
  const { data: myEarnings = [], isLoading: isLoadingEarnings } = useQuery({
    queryKey: ["my-earnings", influencerProfile?.id],
    queryFn: async () => {
      if (!influencerProfile?.id) return [];
      const { data, error } = await supabase
        .from("affiliate_earnings")
        .select("*")
        .eq("influencer_id", influencerProfile.id)
        .order("created_at", { ascending: false });
      if (error) throw error;
      return data || [];
    },
    enabled: !!influencerProfile?.id,
  });

  // 3. Query for influencer withdrawal requests
  const { data: myWithdrawals = [], isLoading: isLoadingWithdrawals } = useQuery({
    queryKey: ["my-withdrawals", influencerProfile?.id],
    queryFn: async () => {
      if (!influencerProfile?.id) return [];
      const { data, error } = await supabase
        .from("affiliate_withdrawals")
        .select("*")
        .eq("influencer_id", influencerProfile.id)
        .order("created_at", { ascending: false });
      if (error) throw error;
      return data || [];
    },
    enabled: !!influencerProfile?.id,
  });

  // Mutations
  const registerMutation = useMutation({
    mutationFn: async (data: typeof regForm) => {
      return registerInfluencerFn({
        data: {
          name: data.name,
          phone: data.phone,
          email: data.email || null,
          code: data.code.trim().toUpperCase(),
        },
      });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["my-influencer-profile"] });
      toast.success("تم استلام طلبك! سيتم تفعيل حسابك بعد مراجعة الإدارة 🌸");
      setIsRegistering(false);
    },
    onError: (err: any) => {
      toast.error(err.message || "حدث خطأ أثناء التسجيل، يرجى المحاولة بكود آخر");
    },
  });

  const withdrawMutation = useMutation({
    mutationFn: async (data: { amount: number; method: string; details: string }) => {
      if (!influencerProfile) throw new Error("لا يوجد ملف تعريف مؤثر");
      return requestWithdrawFn({
        data: {
          influencerId: influencerProfile.id,
          amount: data.amount,
          payoutMethod: data.method,
          payoutDetails: data.details,
        },
      });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["my-withdrawals"] });
      queryClient.invalidateQueries({ queryKey: ["my-influencer-profile"] });
      setIsWithdrawModalOpen(false);
      setWithdrawAmount("");
      setPayoutDetails("");
      toast.success("تم إرسال طلب السحب بنجاح، جاري مراجعته من قبل الإدارة 💸");
    },
    onError: (err: any) => {
      toast.error(err.message || "فشل إرسال طلب السحب");
    },
  });

  // Prefill registration phone if possible
  useEffect(() => {
    if (userId && !regForm.phone) {
      supabase.auth.getUser().then(({ data }) => {
        const phone = data.user?.phone || "";
        if (phone) {
          setRegForm((prev) => ({ ...prev, phone: phone.replace(/^\+967/, "") }));
        }
      });
    }
  }, [userId, regForm.phone]);

  const handleCopyLink = () => {
    if (!influencerProfile) return;
    const origin = typeof window !== "undefined" ? window.location.origin : "";
    const url = `${origin}/?ref=${influencerProfile.code}`;
    navigator.clipboard.writeText(url);
    setCopiedLink(true);
    toast.success("تم نسخ رابط الإحالة المباشر الخاص بك! 🌸");
    setTimeout(() => setCopiedLink(false), 2000);
  };

  const handleCopyCode = () => {
    if (!influencerProfile) return;
    navigator.clipboard.writeText(influencerProfile.code);
    setCopiedCode(true);
    toast.success("تم نسخ كود الخصم! 💖");
    setTimeout(() => setCopiedCode(false), 2000);
  };

  const handleWithdrawSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const amount = Number(withdrawAmount);
    if (amount <= 0 || isNaN(amount)) {
      toast.error("الرجاء إدخال مبلغ سحب صحيح");
      return;
    }
    withdrawMutation.mutate({
      amount,
      method: payoutMethod,
      details: payoutDetails,
    });
  };

  const handleRegSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    registerMutation.mutate(regForm);
  };

  // 1. Loading state
  if (loadingSession || isLoadingProfile) {
    return (
      <div className="min-h-screen bg-background flex items-center justify-center p-4">
        <div className="text-primary font-bold animate-pulse text-lg">جاري تحميل البوابة...</div>
      </div>
    );
  }

  // 2. Guest landing page (If not logged in)
  if (!userId) {
    return (
      <div className="min-h-screen bg-background text-foreground py-12 px-4" dir="rtl">
        <div className="max-w-xl mx-auto bg-card rounded-[32px] border border-border overflow-hidden shadow-soft">
          <div className="p-8 bg-secondary text-center space-y-4">
            <div className="w-20 h-20 mx-auto rounded-3xl bg-secondary flex items-center justify-center text-primary shadow-inner">
              <Gift className="w-10 h-10" />
            </div>
            <h1 className="text-2xl font-black text-primary">بوابة التسويق بالعمولة</h1>
            <p className="text-muted-foreground font-medium leading-relaxed">
              انضم الآن لبرنامج المؤثرين والمسوقين بالعمولة لـ{" "}
              <strong className="text-primary">مفتاح الجمال</strong>، وشارك
              منتجاتنا الرائعة مع جمهورك واحصل على عمولات مجزية وفورية!
            </p>
          </div>

          <div className="p-8 space-y-6">
            <h3 className="font-bold text-foreground text-sm border-r-4 border-primary pr-3">
              مميزات برنامج المؤثرين معنا:
            </h3>

            <div className="grid grid-cols-1 gap-4 text-sm font-semibold text-foreground">
              <div className="flex items-start gap-3">
                <div className="w-6 h-6 rounded-full bg-success-subtle text-success flex items-center justify-center shrink-0">
                  ✓
                </div>
                <p>
                  عمولة مبيعات مرتفعة تبلغ <span className="text-primary font-bold">10%</span> على
                  كل طلب ناجح يتم من خلالك.
                </p>
              </div>
              <div className="flex items-start gap-3">
                <div className="w-6 h-6 rounded-full bg-success-subtle text-success flex items-center justify-center shrink-0">
                  ✓
                </div>
                <p>رابط تتبع ذكي وكود خصم مخصص لجمهورك بنقرة واحدة.</p>
              </div>
              <div className="flex items-start gap-3">
                <div className="w-6 h-6 rounded-full bg-success-subtle text-success flex items-center justify-center shrink-0">
                  ✓
                </div>
                <p>
                  سحب سهل وسريع لأرباحك عبر حساب{" "}
                  <span className="text-primary font-bold">الكريمي</span> أو محفظة جوال.
                </p>
              </div>
            </div>

            <div className="pt-4 border-t border-border">
              <Link
                to="/auth"
                search={{ next: "/influencer" }}
                className="w-full py-4 bg-primary text-primary-foreground font-bold text-center rounded-2xl shadow-md hover:opacity-95 flex items-center justify-center gap-2 transition-all"
              >
                <LogIn className="w-5 h-5" />
                تسجيل الدخول لبدء الأرباح الآن ✨
              </Link>
            </div>
          </div>
        </div>
      </div>
    );
  }

  // 3. Registered but status pending/suspended OR has no profile (Self registration form)
  if (!influencerProfile) {
    return (
      <div className="min-h-screen bg-background text-foreground py-12 px-4" dir="rtl">
        <div className="max-w-lg mx-auto bg-card rounded-[32px] border border-border overflow-hidden shadow-soft">
          <div className="p-6 bg-background border-b border-border flex items-center justify-between">
            <h3 className="text-lg font-black text-primary">تفعيل حساب التسويق بالعمولة</h3>
            <Link
              to="/"
              className="text-muted-foreground hover:text-primary flex items-center gap-1 text-xs font-bold"
            >
              <ChevronRight className="w-4 h-4" />
              العودة للمتجر
            </Link>
          </div>

          <form onSubmit={handleRegSubmit} className="p-6 space-y-4">
            <p className="text-xs font-semibold text-muted-foreground leading-relaxed bg-secondary p-3.5 rounded-xl border border-border">
              يرجى ملء البيانات التالية لتوليد كود الخصم ورابط التتبع الخاص بك لتتمكني من بدء النشر
              فوراً وتتبع العمولات حياً!
            </p>

            <div className="space-y-1">
              <label className="text-xs font-bold text-muted-foreground">اسمك الثلاثي</label>
              <input
                type="text"
                required
                value={regForm.name}
                onChange={(e) => setRegForm({ ...regForm, name: e.target.value })}
                placeholder="الاسم الكامل لإرسال الأرباح عليه"
                className="w-full p-3 rounded-xl border border-border focus:border-primary outline-none font-semibold text-sm"
              />
            </div>

            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-1">
                <label className="text-xs font-bold text-muted-foreground">
                  رقم هاتف تحويل الأرباح (الواتساب)
                </label>
                <input
                  type="tel"
                  required
                  value={regForm.phone}
                  onChange={(e) => setRegForm({ ...regForm, phone: e.target.value })}
                  placeholder="77xxxxxxx"
                  className="w-full p-3 rounded-xl border border-border focus:border-primary outline-none font-semibold text-sm"
                />
              </div>
              <div className="space-y-1">
                <label className="text-xs font-bold text-muted-foreground">
                  الكود التسويقي المفضل (إنجليزي)
                </label>
                <input
                  type="text"
                  required
                  value={regForm.code}
                  onChange={(e) =>
                    setRegForm({
                      ...regForm,
                      code: e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ""),
                    })
                  }
                  placeholder="SARA10"
                  className="w-full p-3 rounded-xl border border-border focus:border-primary outline-none font-mono font-bold text-sm"
                />
              </div>
            </div>

            <div className="space-y-1">
              <label className="text-xs font-bold text-muted-foreground">
                البريد الإلكتروني (اختياري)
              </label>
              <input
                type="email"
                value={regForm.email}
                onChange={(e) => setRegForm({ ...regForm, email: e.target.value })}
                placeholder="sara@example.com"
                className="w-full p-3 rounded-xl border border-border focus:border-primary outline-none text-sm"
              />
            </div>

            <div className="pt-4">
              <button
                type="submit"
                disabled={registerMutation.isPending}
                className="w-full py-3.5 text-primary-foreground font-bold bg-primary rounded-2xl hover:opacity-95 shadow-md disabled:opacity-50"
              >
                {registerMutation.isPending
                  ? "جاري تسجيل حسابك..."
                  : "تسجيل وتفعيل حسابي كمسوق ✨"}
              </button>
            </div>
          </form>
        </div>
      </div>
    );
  }

  // 4. If account is suspended
  if (influencerProfile.status !== "active") {
    return (
      <div
        className="min-h-screen bg-background flex items-center justify-center p-4 text-center"
        dir="rtl"
      >
        <div className="max-w-md bg-card p-8 rounded-[32px] border border-border shadow-sm space-y-4">
          <div className="w-16 h-16 bg-destructive/10 text-destructive rounded-2xl flex items-center justify-center mx-auto">
            <Lock className="w-8 h-8" />
          </div>
          <h2 className="text-xl font-black text-primary">{influencerProfile.status === "pending" ? "طلبك قيد المراجعة" : "حساب المؤثر موقف مؤقتاً"}</h2>
          <p className="text-muted-foreground text-sm font-semibold leading-relaxed">
            حساب التسويق بالعمولة الخاص بك غير مفعّل حالياً أو تم إيقافه مؤقتاً من قبل الإدارة.
            يرجى مراجعة الدعم الفني أو الاتصال بالمتجر لتنشيط الحساب لبدء استلام العمولات.
          </p>
          <Link
            to="/"
            className="inline-block mt-4 px-6 py-2.5 rounded-xl bg-secondary text-primary font-bold border border-border"
          >
            تصفح المتجر
          </Link>
        </div>
      </div>
    );
  }

  // 5. Active Influencer Dashboard
  return (
    <div className="min-h-screen bg-background text-foreground p-4 md:p-8" dir="rtl">
      <div className="max-w-5xl mx-auto space-y-6">
        {/* Top Header Panel */}
        <div className="bg-card p-6 rounded-[28px] border border-border shadow-sm flex flex-col md:flex-row md:items-center md:justify-between gap-4">
          <PageHeader
            icon={TrendingUp}
            title={`مرحباً بك، ${influencerProfile.name} ✨`}
            subtitle="لوحة تحكم المسوق بالعمولة - تابع مبيعاتك وأرباحك أولاً بأول"
          />
          <button
            onClick={() => setIsWithdrawModalOpen(true)}
            disabled={Number(influencerProfile.balance) <= 0}
            className="px-6 py-3 rounded-2xl font-bold text-primary-foreground bg-primary disabled:opacity-50 hover:opacity-90 transition-all shadow-md self-start md:self-auto"
          >
            طلب سحب الأرباح 💸
          </button>
        </div>

        {/* Dynamic Statistics Cards */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          {/* Card 1: Available Balance */}
          <div className="bg-card p-6 rounded-[24px] border border-border shadow-sm flex items-center justify-between">
            <div className="space-y-1">
              <span className="text-xs text-muted-foreground font-bold">الرصيد المتاح للسحب</span>
              <h3 className="text-2xl font-black text-primary">
                {Number(influencerProfile.balance || 0).toLocaleString()}{" "}
                <span className="text-xs font-bold">YER</span>
              </h3>
            </div>
            <div className="w-12 h-12 bg-secondary text-primary rounded-2xl flex items-center justify-center font-bold">
              <DollarSign className="w-6 h-6" />
            </div>
          </div>

          {/* Card 2: Total Earnings */}
          <div className="bg-card p-6 rounded-[24px] border border-border shadow-sm flex items-center justify-between">
            <div className="space-y-1">
              <span className="text-xs text-muted-foreground font-bold">
                إجمالي الأرباح المستلمة والمحققة
              </span>
              <h3 className="text-2xl font-black text-primary">
                {Number(influencerProfile.total_earned || 0).toLocaleString()}{" "}
                <span className="text-xs font-bold">YER</span>
              </h3>
            </div>
            <div className="w-12 h-12 bg-background text-primary rounded-2xl flex items-center justify-center">
              <TrendingUp className="w-6 h-6" />
            </div>
          </div>

          {/* Card 3: Commission rate */}
          <div className="bg-card p-6 rounded-[24px] border border-border shadow-sm flex items-center justify-between">
            <div className="space-y-1">
              <span className="text-xs text-muted-foreground font-bold">نسبة عمولتك الحالية</span>
              <h3 className="text-2xl font-black text-success">
                {influencerProfile.commission_percent}%
              </h3>
            </div>
            <div className="w-12 h-12 bg-success-subtle text-success rounded-2xl flex items-center justify-center">
              <Gift className="w-6 h-6" />
            </div>
          </div>
        </div>

        {/* DIRECT COPIES LINKS BOX */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6 bg-card p-6 rounded-[28px] border border-border shadow-sm">
          <div className="space-y-2">
            <label className="text-xs font-black text-muted-foreground">
              رابط الإحالة المباشر الخاص بك
            </label>
            <div className="flex rounded-2xl border border-border bg-background overflow-hidden p-1">
              <input
                type="text"
                readOnly
                value={
                  typeof window !== "undefined"
                    ? `${window.location.origin}/?ref=${influencerProfile.code}`
                    : ""
                }
                className="w-full px-3 py-2 bg-transparent text-xs font-mono font-bold text-foreground outline-none"
              />
              <button
                onClick={handleCopyLink}
                className="px-4 py-2 bg-secondary text-primary hover:bg-secondary rounded-xl font-bold text-xs flex items-center gap-1 shrink-0 transition-colors"
              >
                {copiedLink ? (
                  <Check className="w-4 h-4 text-success" />
                ) : (
                  <Copy className="w-4 h-4" />
                )}
                {copiedLink ? "تم النسخ" : "نسخ الرابط"}
              </button>
            </div>
          </div>

          <div className="space-y-2">
            <label className="text-xs font-black text-muted-foreground">كود خصم التتبع لجمهورك</label>
            <div className="flex rounded-2xl border border-border bg-background overflow-hidden p-1">
              <input
                type="text"
                readOnly
                value={influencerProfile.code}
                className="w-full px-3 py-2 bg-transparent font-mono font-bold text-center text-sm text-primary outline-none"
              />
              <button
                onClick={handleCopyCode}
                className="px-4 py-2 bg-secondary text-primary hover:bg-secondary rounded-xl font-bold text-xs flex items-center gap-1 shrink-0 transition-colors"
              >
                {copiedCode ? (
                  <Check className="w-4 h-4 text-success" />
                ) : (
                  <Copy className="w-4 h-4" />
                )}
                {copiedCode ? "تم النسخ" : "نسخ الكود"}
              </button>
            </div>
          </div>
        </div>

        <InfluencerInsights code={influencerProfile.code} earnings={myEarnings as any} />

        {/* TABS INTERACTIVE */}
        <div className="space-y-4">
          <div className="flex border-b border-border gap-4">
            <button
              onClick={() => setActiveTab("earnings")}
              className={`pb-3 px-4 text-sm font-bold transition-all ${
                activeTab === "earnings"
                  ? "text-primary border-b-2 border-primary"
                  : "text-muted-foreground hover:text-foreground"
              }`}
            >
              سجل العمولات والأرباح
            </button>
            <button
              onClick={() => setActiveTab("withdrawals")}
              className={`pb-3 px-4 text-sm font-bold transition-all ${
                activeTab === "withdrawals"
                  ? "text-primary border-b-2 border-primary"
                  : "text-muted-foreground hover:text-foreground"
              }`}
            >
              سجل طلبات سحب الأرباح
            </button>
          </div>

          {/* Earnings History list */}
          {activeTab === "earnings" && (
            <div className="bg-card rounded-3xl border border-border overflow-hidden shadow-sm">
              {isLoadingEarnings ? (
                <div className="p-12 text-center text-muted-foreground">جاري تحميل سجل المبيعات...</div>
              ) : myEarnings.length === 0 ? (
                <div className="p-12 text-center text-muted-foreground">
                  لم يتم تسجيل مبيعات عبر الكود الخاص بك بعد. شارك رابطك لتفعيل الأرباح! 💖
                </div>
              ) : (
                <div className="divide-y divide-border">
                  {myEarnings.map((earn: any) => (
                    <div
                      key={earn.id}
                      className="p-4 flex items-center justify-between hover:bg-background transition-colors"
                    >
                      <div className="space-y-1">
                        <span className="text-xs font-bold text-foreground block">
                          طلب رقم: #{earn.order_number || "—"}
                        </span>
                        <span className="text-[10px] text-muted-foreground block font-semibold">
                          قيمة مشتريات المنتجات: {Number(earn.order_total).toLocaleString()} YER
                        </span>
                      </div>
                      <div className="text-left">
                        <span className="text-sm font-black text-primary block">
                          +{Number(earn.commission_amount).toLocaleString()} YER
                        </span>
                        <span className="text-[9px] text-muted-foreground font-semibold block">
                          عمولة {earn.commission_percent}%
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* Withdraw History list */}
          {activeTab === "withdrawals" && (
            <div className="bg-card rounded-3xl border border-border overflow-hidden shadow-sm">
              {isLoadingWithdrawals ? (
                <div className="p-12 text-center text-muted-foreground">جاري تحميل طلبات السحب...</div>
              ) : myWithdrawals.length === 0 ? (
                <div className="p-12 text-center text-muted-foreground">
                  لم تقدمي أي طلبات سحب للأرباح حتى الآن.
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-right border-collapse text-xs md:text-sm">
                    <thead>
                      <tr className="bg-background border-b border-border text-primary font-bold">
                        <th className="p-4">القيمة المطلوبة</th>
                        <th className="p-4">طريقة التحويل</th>
                        <th className="p-4">الحالة</th>
                        <th className="p-4">تاريخ التقديم</th>
                        <th className="p-4">ملاحظات الإدارة</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border">
                      {myWithdrawals.map((w: any) => (
                        <tr key={w.id} className="hover:bg-muted transition-colors">
                          <td className="p-4 font-black text-foreground">
                            {Number(w.amount).toLocaleString()} YER
                          </td>
                          <td className="p-4 text-foreground font-semibold">
                            {w.payout_method === "kuraimi"
                              ? "الكريمي"
                              : w.payout_method === "jawal"
                                ? "تحويل جوال"
                                : w.payout_method === "cash"
                                  ? "نقداً"
                                  : "تحويل بنكي"}
                          </td>
                          <td className="p-4">
                            <span
                              className={`inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold ${
                                w.status === "completed" || w.status === "approved"
                                  ? "border " + uiTones.success
                                  : w.status === "rejected"
                                    ? "border " + uiTones.danger
                                    : "border " + uiTones.warning
                              }`}
                            >
                              {w.status === "completed" || w.status === "approved"
                                ? "تم التحويل"
                                : w.status === "rejected"
                                  ? "مرفوض"
                                  : "قيد المراجعة"}
                            </span>
                          </td>
                          <td className="p-4 text-muted-foreground text-xs">
                            {new Date(w.created_at).toLocaleDateString("ar-YE")}
                          </td>
                          <td
                            className="p-4 text-muted-foreground font-semibold max-w-[150px] truncate"
                            title={w.admin_notes}
                          >
                            {w.admin_notes || "—"}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {/* WITHDRAW MODAL REQUEST */}
      {isWithdrawModalOpen && (
        <div
          className="fixed inset-0 bg-foreground/40 backdrop-blur-sm flex items-center justify-center p-4 z-50"
          dir="rtl"
        >
          <div className="bg-card w-full max-w-md rounded-[28px] border border-border overflow-hidden shadow-xl animate-scaleIn">
            <div className="p-6 bg-background border-b border-border flex items-center justify-between">
              <h3 className="text-lg font-black text-primary">تقديم طلب سحب الأرباح</h3>
              <button
                onClick={() => setIsWithdrawModalOpen(false)}
                className="text-muted-foreground hover:text-foreground"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleWithdrawSubmit} className="p-6 space-y-4">
              <div className="p-4 bg-secondary rounded-2xl border border-border">
                <div className="flex justify-between text-xs font-bold">
                  <span className="text-muted-foreground">رصيدك الحالي المتاح:</span>
                  <span className="text-primary">
                    {Number(influencerProfile.balance || 0).toLocaleString()} YER
                  </span>
                </div>
              </div>

              <div className="space-y-1">
                <label className="text-xs font-bold text-muted-foreground">المبلغ المراد سحبه (YER)</label>
                <input
                  type="number"
                  required
                  min="500"
                  max={Number(influencerProfile.balance)}
                  value={withdrawAmount}
                  onChange={(e) => setWithdrawAmount(e.target.value)}
                  placeholder="الحد الأدنى 500 ر.ي"
                  className="w-full p-3 rounded-xl border border-border focus:border-primary outline-none font-bold text-sm"
                />
              </div>

              <div className="space-y-1">
                <label className="text-xs font-bold text-muted-foreground">طريقة الاستلام المفضلة</label>
                <select
                  value={payoutMethod}
                  onChange={(e) => setPayoutMethod(e.target.value)}
                  className="w-full p-3 rounded-xl border border-border focus:border-primary outline-none bg-card font-bold text-sm"
                >
                  <option value="kuraimi">حساب الكريمي مميز</option>
                  <option value="jawal">حوالة جوال أو رقم الهاتف</option>
                  <option value="cash">نقداً من فرع المتجر</option>
                  <option value="bank">حساب بنكي آخر</option>
                </select>
              </div>

              <div className="space-y-1">
                <label className="text-xs font-bold text-muted-foreground">
                  بيانات حساب المستلم بالتفصيل
                </label>
                <textarea
                  required
                  value={payoutDetails}
                  onChange={(e) => setPayoutDetails(e.target.value)}
                  placeholder="أدخل رقم الحساب أو اسم المستلم الرباعي ورقم التحويل بوضوح لتفادي التأخير..."
                  rows={3}
                  className="w-full p-3 rounded-xl border border-border focus:border-primary outline-none text-xs font-semibold leading-relaxed"
                />
              </div>

              <div className="pt-2 flex justify-end gap-3">
                <button
                  type="button"
                  onClick={() => setIsWithdrawModalOpen(false)}
                  className="px-5 py-2.5 rounded-xl border border-border text-muted-foreground font-bold hover:bg-muted"
                >
                  إلغاء
                </button>
                <button
                  type="submit"
                  disabled={withdrawMutation.isPending}
                  className="px-6 py-2.5 text-primary-foreground font-bold bg-primary rounded-xl hover:opacity-95 shadow"
                >
                  {withdrawMutation.isPending ? "جاري الإرسال..." : "تأكيد وإرسال الطلب ✨"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
