import { uiTones } from "@/lib/ui-tones";
import { useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { PageHeader } from "@/components/admin/ui/AdminUI";
import {
  Users,
  Plus,
  Copy,
  Check,
  Edit2,
  Trash2,
  UserX,
  UserCheck,
  DollarSign,
  TrendingUp,
  Receipt,
  Eye,
  AlertCircle,
  X,
  CreditCard,
} from "lucide-react";
import {
  getAdminInfluencers,
  createInfluencer,
  updateInfluencer,
  getInfluencerEarnings,
  getAdminWithdrawals,
  processWithdrawal,
  getAllAffiliateEarnings,
} from "@/lib/influencer.functions";

export const Route = createFileRoute("/admin/influencers")({
  head: () => ({ meta: [
    { title: "إدارة المؤثرين | مفتاح الجمال" },
    { name: "description", content: "إدارة المؤثرين والعمولات والسحوبات في مفتاح الجمال." },
    { property: "og:title", content: "إدارة المؤثرين | مفتاح الجمال" },
    { property: "og:description", content: "إدارة حسابات المؤثرين وسجلاتهم المالية." },
    { property: "og:type", content: "website" },
    { name: "twitter:card", content: "summary" },
    { name: "robots", content: "noindex" },
  ] }),
  component: AdminInfluencersPage,
});

function AdminInfluencersPage() {
  const queryClient = useQueryClient();
  const [activeTab, setActiveTab] = useState<"list" | "payouts">("list");

  // Modals status
  const [isCreateOpen, setIsCreateOpen] = useState(false);
  const [editingInfluencer, setEditingInfluencer] = useState<any | null>(null);
  const [viewingEarnings, setViewingEarnings] = useState<any | null>(null);
  const [processingPayout, setProcessingPayout] = useState<any | null>(null);

  // Clipboard copies
  const [copiedCode, setCopiedCode] = useState<string | null>(null);

  // Form states
  const [formData, setFormData] = useState({
    name: "",
    phone: "",
    email: "",
    code: "",
    commissionPercent: 10,
    notes: "",
    userId: "",
  });

  const [payoutNotes, setPayoutNotes] = useState("");

  // Server functions
  const fetchInfluencers = useServerFn(getAdminInfluencers);
  const fetchWithdrawals = useServerFn(getAdminWithdrawals);
  const fetchEarnings = useServerFn(getInfluencerEarnings);

  const createFn = useServerFn(createInfluencer);
  const updateFn = useServerFn(updateInfluencer);
  const processPayoutFn = useServerFn(processWithdrawal);
  const fetchAllEarnings = useServerFn(getAllAffiliateEarnings);

  const exportStatements = async () => {
    try {
      const { csvSafe } = await import("@/lib/csv-safe");
      const earnings = await fetchAllEarnings();
      const row = (cells: unknown[]) => cells.map(csvSafe).join(",");
      const lines: string[] = ["المؤثرون", row(["الاسم", "الكود", "الهاتف", "الحالة", "النسبة", "الرصيد", "إجمالي الأرباح"])];
      for (const i of influencers as any[]) lines.push(row([i.name, i.code, i.phone, i.status, i.commission_percent, i.balance, i.total_earned]));
      lines.push("", "الأرباح", row(["المؤثر", "الكود", "رقم الطلب", "قيمة الطلب", "العمولة", "الحالة", "التاريخ"]));
      for (const e of earnings as any[]) lines.push(row([e.influencer?.name, e.influencer?.code, e.order_number, e.order_total, e.commission_amount, e.status, e.created_at]));
      lines.push("", "السحوبات", row(["المؤثر", "الكود", "المبلغ", "الطريقة", "الحالة", "التاريخ"]));
      for (const w of withdrawals as any[]) lines.push(row([w.influencer?.name, w.influencer?.code, w.amount, w.payout_method, w.status, w.created_at]));
      const blob = new Blob(["\uFEFF" + lines.join("\n")], { type: "text/csv;charset=utf-8" });
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = `influencers-statement-${new Date().toISOString().slice(0, 10)}.csv`;
      a.click();
      URL.revokeObjectURL(a.href);
      toast.success("تم تصدير كشوفات المؤثرين بنجاح");
    } catch (e: any) {
      toast.error(e?.message || "تعذر التصدير");
    }
  };

  // Queries
  const { data: influencers = [], isLoading: isLoadingInfluencers } = useQuery({
    queryKey: ["admin-influencers"],
    queryFn: () => fetchInfluencers(),
  });

  const { data: withdrawals = [], isLoading: isLoadingWithdrawals } = useQuery({
    queryKey: ["admin-withdrawals"],
    queryFn: () => fetchWithdrawals(),
  });

  const { data: earnings = [], isLoading: isLoadingEarnings } = useQuery({
    queryKey: ["influencer-earnings", viewingEarnings?.id],
    queryFn: () => fetchEarnings({ data: viewingEarnings?.id }),
    enabled: !!viewingEarnings?.id,
  });

  // Mutations
  const createMutation = useMutation({
    mutationFn: (data: any) => createFn({ data }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["admin-influencers"] });
      setIsCreateOpen(false);
      resetForm();
      toast.success("تم تسجيل المؤثر الجديد بنجاح");
    },
    onError: (err: any) => {
      toast.error(err.message || "حدث خطأ أثناء التسجيل");
    },
  });

  const updateMutation = useMutation({
    mutationFn: (data: any) => updateFn({ data }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["admin-influencers"] });
      setEditingInfluencer(null);
      toast.success("تم تحديث بيانات المؤثر بنجاح");
    },
    onError: (err: any) => {
      toast.error(err.message || "حدث خطأ أثناء التحديث");
    },
  });

  const processPayoutMutation = useMutation({
    mutationFn: (data: {
      id: string;
      status: "approved" | "rejected" | "completed";
      adminNotes: string;
    }) => processPayoutFn({ data }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["admin-withdrawals"] });
      queryClient.invalidateQueries({ queryKey: ["admin-influencers"] });
      setProcessingPayout(null);
      setPayoutNotes("");
      toast.success("تمت معالجة طلب سحب الأرباح وتحديث الرصيد بنجاح");
    },
    onError: (err: any) => {
      toast.error(err.message || "فشلت معالجة الطلب");
    },
  });

  // Helpers
  const resetForm = () => {
    setFormData({
      name: "",
      phone: "",
      email: "",
      code: "",
      commissionPercent: 10,
      notes: "",
      userId: "",
    });
  };

  const handleCopy = (code: string) => {
    const origin = typeof window !== "undefined" ? window.location.origin : "";
    const url = `${origin}/?ref=${code}`;
    navigator.clipboard.writeText(url);
    setCopiedCode(code);
    setTimeout(() => setCopiedCode(null), 2000);
  };

  const handleCreateSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    createMutation.mutate(formData);
  };

  const handleUpdateSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    updateMutation.mutate({
      id: editingInfluencer.id,
      name: editingInfluencer.name,
      phone: editingInfluencer.phone,
      email: editingInfluencer.email,
      code: editingInfluencer.code,
      commissionPercent: Number(editingInfluencer.commission_percent),
      status: editingInfluencer.status,
      notes: editingInfluencer.notes,
    });
  };

  const handlePayoutDecision = (status: "approved" | "rejected" | "completed") => {
    if (!processingPayout) return;
    processPayoutMutation.mutate({
      id: processingPayout.id,
      status,
      adminNotes: payoutNotes,
    });
  };

  // Stats calculation
  const totalInfluencers = influencers.length;
  const totalEarnedAmount = influencers.reduce(
    (sum, inf) => sum + Number(inf.total_earned || 0),
    0,
  );
  const pendingPayoutsCount = withdrawals.filter((w) => w.status === "pending").length;

  return (
    <div className="min-h-screen bg-background text-foreground p-4 md:p-8" dir="rtl">
      <div className="max-w-7xl mx-auto space-y-6">
        {/* Header Section */}
        <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4 bg-card p-6 rounded-[28px] border border-border shadow-soft">
          <PageHeader
            icon={Users}
            title="نظام المؤثرين والتسويق بالعمولة"
            subtitle="متابعة وتحليل أداء المسوقين والعمولات وصرف الأرباح"
          />
          <button
            onClick={exportStatements}
            className="px-5 py-3 rounded-2xl font-bold border border-border bg-card self-start md:self-auto"
          >
            تصدير الكشوفات CSV
          </button>
          <button
            onClick={() => {
              resetForm();
              setIsCreateOpen(true);
            }}
            className="flex items-center justify-center gap-2 px-5 py-3 rounded-2xl text-primary-foreground font-bold bg-primary hover:opacity-90 shadow-md self-start md:self-auto transition-all"
          >
            <Plus className="w-5 h-5" />
            إضافة مؤثر جديد
          </button>
        </div>

        {/* Stats Cards Row */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          {/* Total Influencers Card */}
          <div className="bg-card p-6 rounded-[24px] border border-border shadow-sm flex items-center justify-between">
            <div className="space-y-1">
              <span className="text-sm text-muted-foreground font-medium">إجمالي المؤثرين</span>
              <h3 className="text-3xl font-black text-primary">{totalInfluencers}</h3>
            </div>
            <div className="w-12 h-12 bg-secondary text-primary rounded-2xl flex items-center justify-center">
              <Users className="w-6 h-6" />
            </div>
          </div>

          {/* Total Commissions Paid */}
          <div className="bg-card p-6 rounded-[24px] border border-border shadow-sm flex items-center justify-between">
            <div className="space-y-1">
              <span className="text-sm text-muted-foreground font-medium">إجمالي العمولات المحتسبة</span>
              <h3 className="text-3xl font-black text-primary">
                {totalEarnedAmount.toLocaleString()}{" "}
                <span className="text-base font-medium">ر.ي</span>
              </h3>
            </div>
            <div className="w-12 h-12 bg-secondary text-primary rounded-2xl flex items-center justify-center">
              <TrendingUp className="w-6 h-6" />
            </div>
          </div>

          {/* Pending Withdrawals */}
          <div className="bg-card p-6 rounded-[24px] border border-border shadow-sm flex items-center justify-between">
            <div className="space-y-1">
              <span className="text-sm text-muted-foreground font-medium">طلبات سحب معلقة</span>
              <h3 className="text-3xl font-black text-warning">
                {pendingPayoutsCount} <span className="text-base font-medium">طلب</span>
              </h3>
            </div>
            <div className="w-12 h-12 bg-warning-subtle text-warning rounded-2xl flex items-center justify-center">
              <Receipt className="w-6 h-6" />
            </div>
          </div>
        </div>

        {/* Navigation Tabs */}
        <div className="flex border-b border-border gap-4">
          <button
            onClick={() => setActiveTab("list")}
            className={`pb-3 px-4 text-base font-bold transition-all relative ${
              activeTab === "list"
                ? "text-primary border-b-2 border-primary"
                : "text-muted-foreground hover:text-foreground"
            }`}
          >
            قائمة المؤثرين
          </button>
          <button
            onClick={() => setActiveTab("payouts")}
            className={`pb-3 px-4 text-base font-bold transition-all relative ${
              activeTab === "payouts"
                ? "text-primary border-b-2 border-primary"
                : "text-muted-foreground hover:text-foreground"
            }`}
          >
            إدارة طلبات السحب
            {pendingPayoutsCount > 0 && (
              <span className="mr-2 px-2 py-0.5 text-xs bg-warning-subtle0 text-primary-foreground rounded-full font-black animate-pulse">
                {pendingPayoutsCount}
              </span>
            )}
          </button>
        </div>

        {/* Tab content 1: LIST */}
        {activeTab === "list" && (
          <div className="bg-card rounded-3xl border border-border overflow-hidden shadow-sm">
            {isLoadingInfluencers ? (
              <div className="p-12 text-center text-muted-foreground">جاري تحميل المؤثرين...</div>
            ) : influencers.length === 0 ? (
              <div className="p-12 text-center text-muted-foreground space-y-4">
                <p>لا يوجد أي مؤثر مسجل حتى الآن.</p>
                <button
                  onClick={() => setIsCreateOpen(true)}
                  className="px-4 py-2 bg-secondary text-primary rounded-xl font-bold border border-border"
                >
                  اضغط لإضافة أول مؤثر
                </button>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-right border-collapse">
                  <thead>
                    <tr className="bg-background text-primary border-b border-border font-bold">
                      <th className="p-4">الاسم</th>
                      <th className="p-4">الكود التسويقي</th>
                      <th className="p-4">النسبة</th>
                      <th className="p-4">المبيعات</th>
                      <th className="p-4">الرصيد المستحق</th>
                      <th className="p-4">الحالة</th>
                      <th className="p-4 text-center">الإجراءات</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {influencers.map((inf: any) => (
                      <tr key={inf.id} className="hover:bg-background transition-colors">
                        <td className="p-4 font-bold text-foreground">
                          <div>{inf.name}</div>
                          <div className="text-xs text-muted-foreground font-normal">{inf.phone}</div>
                        </td>
                        <td className="p-4">
                          <span className="bg-secondary px-2.5 py-1 rounded-lg text-primary font-mono font-bold text-sm">
                            {inf.code}
                          </span>
                        </td>
                        <td className="p-4 font-semibold text-foreground">
                          {inf.commission_percent}%
                        </td>
                        <td className="p-4 text-foreground font-semibold">
                          {Number(inf.total_earned || 0).toLocaleString()} ر.ي
                        </td>
                        <td className="p-4 text-primary font-black">
                          {Number(inf.balance || 0).toLocaleString()} ر.ي
                        </td>
                        <td className="p-4">
                          <span
                            className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-bold ${
                              inf.status === "active"
                                ? "border " + uiTones.success
                                : "border " + uiTones.danger
                            }`}
                          >
                            {inf.status === "active" ? "نشط" : inf.status === "pending" ? "بانتظار الاعتماد" : "موقف"}
                          </span>
                        </td>
                        <td className="p-4 flex items-center justify-center gap-2">
                          <button
                            onClick={() => handleCopy(inf.code)}
                            title="نسخ الرابط التسويقي"
                            className="p-2 text-muted-foreground hover:bg-secondary hover:text-primary rounded-xl transition-all"
                          >
                            {copiedCode === inf.code ? (
                              <Check className="w-4 h-4 text-success" />
                            ) : (
                              <Copy className="w-4 h-4" />
                            )}
                          </button>
                          <button
                            onClick={() => setViewingEarnings(inf)}
                            title="سجل العمولات والمبيعات"
                            className="p-2 text-muted-foreground hover:bg-secondary hover:text-primary rounded-xl transition-all"
                          >
                            <Eye className="w-4 h-4" />
                          </button>
                          <button
                            onClick={() => setEditingInfluencer(inf)}
                            title="تعديل البيانات"
                            className="p-2 text-muted-foreground hover:bg-muted rounded-xl transition-all"
                          >
                            <Edit2 className="w-4 h-4" />
                          </button>
                          <button
                            onClick={() => {
                              const nextStatus = inf.status === "active" ? "suspended" : "active";
                              updateMutation.mutate({
                                ...inf,
                                commissionPercent: Number(inf.commission_percent),
                                status: nextStatus,
                              });
                            }}
                            title={inf.status === "active" ? "إيقاف الحساب" : "تنشيط الحساب"}
                            className={`p-2 rounded-xl transition-all ${
                              inf.status === "active"
                                ? "text-destructive hover:bg-destructive/10"
                                : "text-success hover:bg-success-subtle"
                            }`}
                          >
                            {inf.status === "active" ? (
                              <UserX className="w-4 h-4" />
                            ) : (
                              <UserCheck className="w-4 h-4" />
                            )}
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}

        {/* Tab content 2: PAYOUTS */}
        {activeTab === "payouts" && (
          <div className="bg-card rounded-3xl border border-border overflow-hidden shadow-sm">
            {isLoadingWithdrawals ? (
              <div className="p-12 text-center text-muted-foreground">جاري تحميل طلبات السحب...</div>
            ) : withdrawals.length === 0 ? (
              <div className="p-12 text-center text-muted-foreground">
                لا يوجد أي طلبات سحب أرباح حالياً.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-right border-collapse">
                  <thead>
                    <tr className="bg-background text-primary border-b border-border font-bold">
                      <th className="p-4">المؤثر</th>
                      <th className="p-4">القيمة المطلوبة</th>
                      <th className="p-4">طريقة التحويل</th>
                      <th className="p-4">بيانات المستلم</th>
                      <th className="p-4">التاريخ</th>
                      <th className="p-4">الحالة</th>
                      <th className="p-4 text-center">الإجراءات</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {withdrawals.map((w: any) => (
                      <tr key={w.id} className="hover:bg-background transition-colors">
                        <td className="p-4 font-bold text-foreground">
                          <div>{w.influencer?.name || "مؤثر غير معروف"}</div>
                          <div className="text-xs text-primary font-mono">
                            {w.influencer?.code}
                          </div>
                        </td>
                        <td className="p-4 text-primary font-black">
                          {Number(w.amount).toLocaleString()} {w.currency}
                        </td>
                        <td className="p-4 font-medium text-foreground">
                          {w.payout_method === "kuraimi"
                            ? "الكريمي"
                            : w.payout_method === "jawal"
                              ? "تحويل جوال"
                              : w.payout_method === "cash"
                                ? "نقداً"
                                : "تحويل بنكي"}
                        </td>
                        <td
                          className="p-4 text-muted-foreground text-sm max-w-[200px] truncate"
                          title={w.payout_details}
                        >
                          {w.payout_details}
                        </td>
                        <td className="p-4 text-muted-foreground text-xs">
                          {new Date(w.created_at).toLocaleDateString("ar-YE")}
                        </td>
                        <td className="p-4">
                          <span
                            className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-bold ${
                              w.status === "completed" || w.status === "approved"
                                ? "border " + uiTones.success
                                : w.status === "rejected"
                                  ? "border " + uiTones.danger
                                  : "border " + uiTones.warning
                            }`}
                          >
                            {w.status === "completed" || w.status === "approved"
                              ? "تم الدفع"
                              : w.status === "rejected"
                                ? "مرفوض"
                                : "قيد المراجعة"}
                          </span>
                        </td>
                        <td className="p-4 text-center">
                          {w.status === "pending" ? (
                            <button
                              onClick={() => setProcessingPayout(w)}
                              className="px-3 py-1.5 text-xs font-bold text-primary-foreground bg-primary rounded-xl shadow hover:opacity-90"
                            >
                              مراجعة واعتماد
                            </button>
                          ) : (
                            <span className="text-xs text-muted-foreground" title={w.admin_notes}>
                              {w.admin_notes || "مكتمل"}
                            </span>
                          )}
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

      {/* MODAL 1: ADD NEW INFLUENCER */}
      {isCreateOpen && (
        <div className="fixed inset-0 bg-foreground/40 backdrop-blur-sm flex items-center justify-center p-4 z-50">
          <div className="bg-card w-full max-w-lg rounded-[28px] border border-border overflow-hidden shadow-xl animate-scaleIn">
            <div className="p-6 bg-background border-b border-border flex items-center justify-between">
              <h3 className="text-lg font-black text-primary">إضافة مؤثر جديد في المتجر</h3>
              <button
                onClick={() => setIsCreateOpen(false)}
                className="text-muted-foreground hover:text-foreground"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleCreateSubmit} className="p-6 space-y-4">
              <div className="space-y-1">
                <label className="text-xs font-bold text-muted-foreground">
                  الاسم الثلاثي أو المستعار للمؤثر
                </label>
                <input
                  type="text"
                  required
                  value={formData.name}
                  onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                  placeholder="مثال: سارة محمد اليماني"
                  className="w-full p-3 rounded-xl border border-border focus:border-primary focus:ring-1 focus:ring-ring outline-none"
                />
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-1">
                  <label className="text-xs font-bold text-muted-foreground">
                    رقم الهاتف للتواصل والتحويل
                  </label>
                  <input
                    type="tel"
                    required
                    value={formData.phone}
                    onChange={(e) => setFormData({ ...formData, phone: e.target.value })}
                    placeholder="77xxxxxxx"
                    className="w-full p-3 rounded-xl border border-border focus:border-primary outline-none"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-bold text-muted-foreground">
                    كود الخصم / التتبع الإنجليزي
                  </label>
                  <input
                    type="text"
                    required
                    value={formData.code}
                    onChange={(e) =>
                      setFormData({
                        ...formData,
                        code: e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ""),
                      })
                    }
                    placeholder="SARA10"
                    className="w-full p-3 rounded-xl border border-border focus:border-primary outline-none font-mono font-bold"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-1">
                  <label className="text-xs font-bold text-muted-foreground">
                    نسبة العمولة (افتراضي 10%)
                  </label>
                  <input
                    type="number"
                    min="0"
                    max="100"
                    required
                    value={formData.commissionPercent}
                    onChange={(e) =>
                      setFormData({ ...formData, commissionPercent: Number(e.target.value) })
                    }
                    className="w-full p-3 rounded-xl border border-border focus:border-primary outline-none font-semibold"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-bold text-muted-foreground">
                    البريد الإلكتروني (اختياري)
                  </label>
                  <input
                    type="email"
                    value={formData.email}
                    onChange={(e) => setFormData({ ...formData, email: e.target.value })}
                    placeholder="email@example.com"
                    className="w-full p-3 rounded-xl border border-border focus:border-primary outline-none text-left"
                  />
                </div>
              </div>

              <div className="space-y-1">
                <label className="text-xs font-bold text-muted-foreground">معرّف حساب المستخدم (اختياري)</label>
                <input
                  value={formData.userId}
                  onChange={(e) => setFormData({ ...formData, userId: e.target.value.trim() })}
                  placeholder="UUID لربط المؤثر بحسابه"
                  dir="ltr"
                  className="w-full p-3 rounded-xl border border-border outline-none text-sm"
                />
              </div>
              <div className="space-y-1">
                <label className="text-xs font-bold text-muted-foreground">
                  طريقة الدفع والحساب (مثال: كريمي مميز)
                </label>
                <textarea
                  value={formData.notes}
                  onChange={(e) => setFormData({ ...formData, notes: e.target.value })}
                  placeholder="أدخل حساب الكريمي، رقم المحفظة، أو أي تفاصيل تسليم مالي تهم الإدارة..."
                  rows={3}
                  className="w-full p-3 rounded-xl border border-border focus:border-primary outline-none text-sm"
                />
              </div>

              <div className="pt-2 flex justify-end gap-3">
                <button
                  type="button"
                  onClick={() => setIsCreateOpen(false)}
                  className="px-5 py-2.5 rounded-xl border border-border text-muted-foreground hover:bg-muted font-bold"
                >
                  إلغاء
                </button>
                <button
                  type="submit"
                  disabled={createMutation.isPending}
                  className="px-6 py-2.5 rounded-xl text-primary-foreground font-bold bg-primary hover:opacity-95"
                >
                  {createMutation.isPending ? "جاري الحفظ..." : "إضافة المؤثر مفعّلاً"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL 2: EDIT INFLUENCER */}
      {editingInfluencer && (
        <div className="fixed inset-0 bg-foreground/40 backdrop-blur-sm flex items-center justify-center p-4 z-50">
          <div className="bg-card w-full max-w-lg rounded-[28px] border border-border overflow-hidden shadow-xl animate-scaleIn">
            <div className="p-6 bg-background border-b border-border flex items-center justify-between">
              <h3 className="text-lg font-black text-primary">تعديل بيانات المؤثر</h3>
              <button
                onClick={() => setEditingInfluencer(null)}
                className="text-muted-foreground hover:text-foreground"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleUpdateSubmit} className="p-6 space-y-4">
              <div className="space-y-1">
                <label className="text-xs font-bold text-muted-foreground">الاسم</label>
                <input
                  type="text"
                  required
                  value={editingInfluencer.name}
                  onChange={(e) =>
                    setEditingInfluencer({ ...editingInfluencer, name: e.target.value })
                  }
                  className="w-full p-3 rounded-xl border border-border focus:border-primary outline-none font-bold"
                />
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-1">
                  <label className="text-xs font-bold text-muted-foreground">الهاتف</label>
                  <input
                    type="tel"
                    required
                    value={editingInfluencer.phone}
                    onChange={(e) =>
                      setEditingInfluencer({ ...editingInfluencer, phone: e.target.value })
                    }
                    className="w-full p-3 rounded-xl border border-border focus:border-primary outline-none"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-bold text-muted-foreground">كود الخصم / التتبع</label>
                  <input
                    type="text"
                    required
                    value={editingInfluencer.code}
                    onChange={(e) =>
                      setEditingInfluencer({
                        ...editingInfluencer,
                        code: e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ""),
                      })
                    }
                    className="w-full p-3 rounded-xl border border-border focus:border-primary outline-none font-mono font-bold"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-1">
                  <label className="text-xs font-bold text-muted-foreground">العمولة %</label>
                  <input
                    type="number"
                    min="0"
                    max="100"
                    required
                    value={editingInfluencer.commission_percent}
                    onChange={(e) =>
                      setEditingInfluencer({
                        ...editingInfluencer,
                        commission_percent: Number(e.target.value),
                      })
                    }
                    className="w-full p-3 rounded-xl border border-border focus:border-primary outline-none font-semibold"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-bold text-muted-foreground">الحالة</label>
                  <select
                    value={editingInfluencer.status}
                    onChange={(e) =>
                      setEditingInfluencer({ ...editingInfluencer, status: e.target.value })
                    }
                    className="w-full p-3 rounded-xl border border-border focus:border-primary outline-none bg-card font-semibold"
                  >
                    <option value="active">نشط</option>
                    <option value="suspended">موقف</option>
                  </select>
                </div>
              </div>

              <div className="space-y-1">
                <label className="text-xs font-bold text-muted-foreground">
                  حسابات التوصيل والملاحظات المالية
                </label>
                <textarea
                  value={editingInfluencer.notes || ""}
                  onChange={(e) =>
                    setEditingInfluencer({ ...editingInfluencer, notes: e.target.value })
                  }
                  rows={3}
                  className="w-full p-3 rounded-xl border border-border focus:border-primary outline-none text-sm"
                />
              </div>

              <div className="pt-2 flex justify-end gap-3">
                <button
                  type="button"
                  onClick={() => setEditingInfluencer(null)}
                  className="px-5 py-2.5 rounded-xl border border-border text-muted-foreground hover:bg-muted font-bold"
                >
                  إلغاء
                </button>
                <button
                  type="submit"
                  disabled={updateMutation.isPending}
                  className="px-6 py-2.5 rounded-xl text-primary-foreground font-bold bg-primary"
                >
                  {updateMutation.isPending ? "جاري الحفظ..." : "حفظ التعديلات"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL 3: VIEW INFLUENCER EARNINGS (SALES RECORD) */}
      {viewingEarnings && (
        <div className="fixed inset-0 bg-foreground/40 backdrop-blur-sm flex items-center justify-center p-4 z-50">
          <div className="bg-card w-full max-w-2xl rounded-[28px] border border-border overflow-hidden shadow-xl animate-scaleIn">
            <div className="p-6 bg-background border-b border-border flex items-center justify-between">
              <div>
                <h3 className="text-lg font-black text-primary">سجل إحالات وعمولات المؤثر</h3>
                <p className="text-xs text-muted-foreground font-semibold mt-0.5">
                  {viewingEarnings.name} ({viewingEarnings.code})
                </p>
              </div>
              <button
                onClick={() => setViewingEarnings(null)}
                className="text-muted-foreground hover:text-foreground"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-6 max-h-[400px] overflow-y-auto space-y-4">
              {isLoadingEarnings ? (
                <div className="py-8 text-center text-muted-foreground">جاري تحميل سجل المبيعات...</div>
              ) : earnings.length === 0 ? (
                <div className="py-12 text-center text-muted-foreground">
                  لا توجد أي مبيعات مسجلة لهذا المؤثر حتى الآن.
                </div>
              ) : (
                <div className="space-y-2">
                  {earnings.map((earn: any) => (
                    <div
                      key={earn.id}
                      className="p-4 bg-background rounded-2xl border border-border flex items-center justify-between"
                    >
                      <div className="space-y-1">
                        <div className="flex items-center gap-2">
                          <span className="text-sm font-bold text-foreground">
                            طلب رقم: {earn.order_number || "—"}
                          </span>
                          <span className="text-xs text-muted-foreground">
                            ({new Date(earn.created_at).toLocaleDateString("ar-YE")})
                          </span>
                        </div>
                        <div className="text-xs text-muted-foreground">
                          قيمة سلة المنتجات الإجمالية:{" "}
                          <span className="font-bold">
                            {Number(earn.order_total).toLocaleString()} YER
                          </span>
                        </div>
                      </div>
                      <div className="text-left space-y-1">
                        <div className="text-sm text-success font-black">
                          +{Number(earn.commission_amount).toLocaleString()} YER
                        </div>
                        <div className="text-[10px] text-muted-foreground font-semibold">
                          عمولة بنسبة {earn.commission_percent}%
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
            <div className="p-4 bg-muted border-t border-border flex justify-end">
              <button
                onClick={() => setViewingEarnings(null)}
                className="px-6 py-2.5 bg-card border border-border rounded-xl font-bold text-foreground shadow-sm"
              >
                إغلاق النافذة
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL 4: PROCESS PAYOUT REQUEST */}
      {processingPayout && (
        <div className="fixed inset-0 bg-foreground/40 backdrop-blur-sm flex items-center justify-center p-4 z-50">
          <div className="bg-card w-full max-w-md rounded-[28px] border border-border overflow-hidden shadow-xl animate-scaleIn">
            <div className="p-6 bg-background border-b border-border flex items-center justify-between">
              <h3 className="text-lg font-black text-primary">مراجعة واعتماد طلب السحب</h3>
              <button
                onClick={() => setProcessingPayout(null)}
                className="text-muted-foreground hover:text-foreground"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-6 space-y-4">
              <div className="p-4 bg-secondary rounded-2xl border border-border space-y-2">
                <div className="flex justify-between text-sm">
                  <span className="text-muted-foreground font-semibold">اسم المؤثر:</span>
                  <span className="text-primary font-bold">
                    {processingPayout.influencer?.name}
                  </span>
                </div>
                <div className="flex justify-between text-sm">
                  <span className="text-muted-foreground font-semibold">المبلغ المطلوب سحبه:</span>
                  <span className="text-primary font-black text-lg">
                    {Number(processingPayout.amount).toLocaleString()} YER
                  </span>
                </div>
                <div className="flex justify-between text-sm">
                  <span className="text-muted-foreground font-semibold">رصيد المؤثر الحالي:</span>
                  <span className="font-bold text-foreground">
                    {(
                      influencers.find((i: any) => i.id === processingPayout.influencer_id)
                        ?.balance || 0
                    ).toLocaleString()}{" "}
                    YER
                  </span>
                </div>
                <div className="flex justify-between text-sm border-t border-border/40 pt-2">
                  <span className="text-muted-foreground font-semibold">طريقة الدفع والحساب:</span>
                  <span
                    className="font-bold text-foreground text-left truncate max-w-[220px]"
                    title={processingPayout.payout_details}
                  >
                    {processingPayout.payout_details}
                  </span>
                </div>
              </div>

              <div className="space-y-1">
                <label className="text-xs font-bold text-muted-foreground">
                  ملاحظات التحويل (تظهر للمؤثر)
                </label>
                <textarea
                  value={payoutNotes}
                  onChange={(e) => setPayoutNotes(e.target.value)}
                  placeholder="مثال: تم إرسال الحوالة بنجاح، رقم الحوالة: 2093847"
                  rows={3}
                  className="w-full p-3 rounded-xl border border-border focus:border-primary outline-none text-sm"
                />
              </div>

              <div className="pt-2 flex justify-between gap-3">
                <button
                  type="button"
                  onClick={() => handlePayoutDecision("rejected")}
                  disabled={processPayoutMutation.isPending}
                  className="flex-1 py-2.5 bg-destructive/10 border border-destructive text-destructive rounded-xl font-bold hover:bg-destructive/10 transition-all"
                >
                  رفض الطلب
                </button>
                <button
                  type="button"
                  onClick={() => handlePayoutDecision("completed")}
                  disabled={processPayoutMutation.isPending}
                  className="flex-1 py-2.5 text-primary-foreground bg-primary rounded-xl font-bold hover:opacity-95 shadow transition-all"
                >
                  {processPayoutMutation.isPending ? "جاري المعالجة..." : "اعتماد الصرف"}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
