import { useRef, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  Info,
  KeyRound,
  Loader2,
  Lock,
  ShieldCheck,
  Upload,
  Users,
} from "lucide-react";
import { toast } from "sonner";
import { useAdmin } from "@/hooks/useAdmin";
import {
  AUTH_USERS_BACKUP_COLUMNS,
  formatAuthUsersCsv,
  parseAuthUsersBackupFile,
  type AuthUserBackupRow,
  type ParsedAuthUsersBackup,
} from "@/lib/auth-users-backup";
import {
  createCustomerRecoveryLink,
  exportAuthUsersBackup,
  importAuthUsersBackup,
  setCustomerPasswordDirectly,
  type AuthUsersImportResult,
} from "@/lib/customers-export.functions";

function download(name: string, content: string, type: string) {
  const blob = new Blob([content], { type: `${type};charset=utf-8` });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  link.click();
  URL.revokeObjectURL(url);
}

/** تصدير واستيراد حسابات المستخدمين (auth.users) وإدارة كلمات المرور. */
export function CustomersExportCard() {
  const { isSuperAdmin } = useAdmin();

  const runExport = useServerFn(exportAuthUsersBackup);
  const runImport = useServerFn(importAuthUsersBackup);

  const [busy, setBusy] = useState(false);
  const [rows, setRows] = useState<AuthUserBackupRow[] | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const [pendingFileName, setPendingFileName] = useState("");
  const [pendingImport, setPendingImport] = useState<ParsedAuthUsersBackup | null>(null);
  const [overwriteExisting, setOverwriteExisting] = useState(false);
  const [importBusy, setImportBusy] = useState(false);
  const [importResult, setImportResult] = useState<AuthUsersImportResult | null>(null);

  const makeRecovery = useServerFn(createCustomerRecoveryLink);
  const [email, setEmail] = useState("");
  const [link, setLink] = useState("");
  const [linkBusy, setLinkBusy] = useState(false);

  const setDirectPwd = useServerFn(setCustomerPasswordDirectly);
  const [targetEmail, setTargetEmail] = useState("");
  const [directPassword, setDirectPassword] = useState("");
  const [pwdBusy, setPwdBusy] = useState(false);

  const loadUsers = async () => {
    setBusy(true);
    try {
      const data = await runExport();
      setRows(data);
      toast.success(`تم تجهيز ${data.length} حساباً مطابقاً لجدول auth.users`);
      return data;
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "تعذّر جلب حسابات المستخدمين");
      return null;
    } finally {
      setBusy(false);
    }
  };

  const handleExportCsv = async () => {
    const data = rows ?? (await loadUsers());
    if (!data) return;
    const csv = formatAuthUsersCsv(data);
    download(`auth-users-${new Date().toISOString().slice(0, 10)}.csv`, `\uFEFF${csv}`, "text/csv");
  };

  const handleExportJson = async () => {
    const data = rows ?? (await loadUsers());
    if (!data) return;
    download(
      `auth-users-${new Date().toISOString().slice(0, 10)}.json`,
      JSON.stringify(data, null, 2),
      "application/json",
    );
  };

  const handleSelectImportFile = async (file: File) => {
    try {
      const text = await file.text();
      const parsed = parseAuthUsersBackupFile(text);
      setPendingFileName(file.name);
      setPendingImport(parsed);
      setImportResult(null);
      if (parsed.rows.length === 0) {
        toast.error(parsed.errors[0] ?? "لم يتم العثور على صفوف صالحة في الملف");
      } else {
        toast.success(`تم تحليل ${parsed.rows.length} حساباً جاهزاً للاستيراد`);
      }
    } catch {
      toast.error("تعذّر قراءة الملف المحدد");
    }
  };

  const handleConfirmImport = async () => {
    if (!pendingImport || pendingImport.rows.length === 0) return;
    setImportBusy(true);
    try {
      const res = await runImport({
        data: {
          rows: pendingImport.rows,
          overwriteExisting,
        },
      });
      setImportResult(res);
      setPendingImport(null);
      setPendingFileName("");
      setRows(null);
      toast.success(
        `اكتمل الاستيراد: أُضيف ${res.inserted}، حُدّث ${res.updated}، تخطّى ${res.skipped}`,
      );
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "تعذّر استيراد حسابات المستخدمين");
    } finally {
      setImportBusy(false);
    }
  };

  const handleSetDirectPassword = async () => {
    if (!targetEmail.trim() || !directPassword.trim()) {
      toast.error("يرجى إدخال البريد الإلكتروني وكلمة المرور الجديدة");
      return;
    }
    setPwdBusy(true);
    try {
      const res = await setDirectPwd({
        data: { email: targetEmail, newPassword: directPassword },
      });
      toast.success(res.message);
      setDirectPassword("");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "تعذر تعيين كلمة المرور");
    } finally {
      setPwdBusy(false);
    }
  };

  const makeLink = async () => {
    setLinkBusy(true);
    setLink("");
    try {
      const out = await makeRecovery({
        data: { email, redirectTo: `${window.location.origin}/reset-password` },
      });
      setLink(out.link);
      toast.success("تم إنشاء رابط تعيين كلمة مرور جديدة");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "تعذّر إنشاء الرابط");
    } finally {
      setLinkBusy(false);
    }
  };

  return (
    <div className="mt-5 rounded-3xl border border-border bg-card p-5 shadow-soft">
      <h2 className="flex items-center gap-2 text-sm font-extrabold">
        <Users className="h-4 w-4 text-primary" /> تصدير واستيراد حسابات المستخدمين (auth.users)
      </h2>

      {/* توضيح البنية المطابقة لجدول auth.users */}
      <div className="mt-3 flex items-start gap-2.5 rounded-2xl border border-primary/20 bg-primary/5 p-3 text-[11px] leading-relaxed text-foreground">
        <Info className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
        <div className="min-w-0 flex-1">
          <span className="font-bold">بنية النسخة الاحتياطية المطابقة لـ Supabase Auth:</span>
          <p className="mt-0.5 text-muted-foreground">
            يطابق التصدير والاستيراد الأعمدة الثمانية الأصلية في{" "}
            <code className="rounded bg-secondary px-1 py-0.5 font-mono text-[10px]" dir="ltr">
              auth.users
            </code>{" "}
            مع الحفاظ على المعرّفات وتجزئات bcrypt والهويات وإعادة ربط الطلبات المؤرشفة تلقائياً:
          </p>
          <p
            className="mt-1.5 overflow-x-auto rounded-lg bg-secondary/70 px-2.5 py-1.5 font-mono text-[10px] font-bold text-foreground"
            dir="ltr"
          >
            {AUTH_USERS_BACKUP_COLUMNS.join(", ")}
          </p>
        </div>
      </div>

      {!isSuperAdmin ? (
        <div className="mt-4 flex items-center gap-2 rounded-2xl border border-amber-500/30 bg-amber-500/10 p-3 text-xs font-bold text-amber-700 dark:text-amber-300">
          <ShieldCheck className="h-4 w-4 shrink-0" />
          <span>
            تصدير واستيراد حسابات auth.users بتجزئات كلمات المرور مخصص للمدير الأعلى (super_admin)
            فقط.
          </span>
        </div>
      ) : (
        <>
          {/* أزرار التصدير والاستيراد */}
          <div className="mt-4 flex flex-wrap gap-2 text-xs font-bold">
            <button
              type="button"
              onClick={() => void handleExportCsv()}
              disabled={busy || importBusy}
              className="flex items-center gap-2 rounded-xl bg-primary px-4 py-2 text-primary-foreground disabled:opacity-50"
            >
              {busy ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Download className="h-4 w-4" />
              )}
              تصدير CSV مطابق
            </button>
            <button
              type="button"
              onClick={() => void handleExportJson()}
              disabled={busy || importBusy}
              className="flex items-center gap-2 rounded-xl border border-border px-4 py-2 disabled:opacity-50"
            >
              <Download className="h-4 w-4" /> تصدير JSON مطابق
            </button>
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              disabled={busy || importBusy}
              className="flex items-center gap-2 rounded-xl border border-primary/40 bg-primary/10 px-4 py-2 text-primary disabled:opacity-50"
            >
              <Upload className="h-4 w-4" /> استيراد CSV / JSON
            </button>
            <button
              type="button"
              onClick={() => void loadUsers()}
              disabled={busy || importBusy}
              className="rounded-xl bg-secondary px-4 py-2 text-primary disabled:opacity-50"
            >
              معاينة العدد
            </button>
            <input
              ref={fileInputRef}
              type="file"
              accept=".csv,.json,text/csv,application/json"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                e.target.value = "";
                if (file) void handleSelectImportFile(file);
              }}
            />
          </div>

          <label className="mt-3 flex cursor-pointer items-center gap-2 text-[11px] font-bold text-muted-foreground">
            <input
              type="checkbox"
              checked={overwriteExisting}
              onChange={(e) => setOverwriteExisting(e.target.checked)}
              className="h-4 w-4 rounded border-border accent-primary"
            />
            <span>تحديث بيانات وتجزئة الحسابات الموجودة مسبقاً بنفس المعرّف (Overwrite)</span>
          </label>

          {rows && (
            <p className="mt-2 text-[11px] font-bold text-muted-foreground">
              عدد الحسابات في auth.users: {rows.length}
            </p>
          )}

          {/* معاينة ملف الاستيراد قبل التنفيذ */}
          {pendingImport && (
            <div className="mt-4 rounded-2xl border border-primary/30 bg-secondary/40 p-3.5 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 font-extrabold text-foreground">
                  <FileSpreadsheet className="h-4 w-4 text-primary" />
                  <span>معاينة الاستيراد: {pendingFileName}</span>
                </div>
                <span className="rounded-lg bg-primary/10 px-2 py-0.5 font-mono text-[10px] font-bold text-primary">
                  {pendingImport.format.toUpperCase()}
                </span>
              </div>

              <div className="mt-2 flex flex-wrap gap-3 text-[11px] font-bold">
                <span className="text-emerald-600 dark:text-emerald-400">
                  صفوف صالحة: {pendingImport.rows.length}
                </span>
                <span className="text-muted-foreground">
                  إجمالي المقروء: {pendingImport.totalRead}
                </span>
                {pendingImport.errors.length > 0 && (
                  <span className="text-amber-600 dark:text-amber-400">
                    صفوف متخطاة: {pendingImport.errors.length}
                  </span>
                )}
              </div>

              {pendingImport.rows.length > 0 && (
                <div className="mt-2 space-y-1 rounded-xl border border-border bg-card p-2.5 text-[10px]">
                  <p className="font-bold text-muted-foreground">عينة من الحسابات الجاهزة:</p>
                  {pendingImport.rows.slice(0, 3).map((u) => (
                    <div
                      key={u.id}
                      className="flex flex-wrap items-center justify-between gap-2 font-mono"
                      dir="ltr"
                    >
                      <span className="truncate font-bold text-foreground">
                        {u.email ?? u.phone}
                      </span>
                      <span className="text-muted-foreground">{u.id.slice(0, 8)}…</span>
                    </div>
                  ))}
                </div>
              )}

              {pendingImport.errors.length > 0 && (
                <div className="mt-2 rounded-xl border border-amber-500/30 bg-amber-500/10 p-2.5 text-[10px] text-amber-700 dark:text-amber-300">
                  <p className="flex items-center gap-1 font-bold">
                    <AlertTriangle className="h-3.5 w-3.5" /> ملاحظات التحليل:
                  </p>
                  <ul className="mt-1 list-disc space-y-0.5 ps-4">
                    {pendingImport.errors.slice(0, 5).map((err, i) => (
                      <li key={i}>{err}</li>
                    ))}
                  </ul>
                </div>
              )}

              <div className="mt-3 flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={importBusy || pendingImport.rows.length === 0}
                  onClick={() => void handleConfirmImport()}
                  className="flex items-center gap-2 rounded-xl bg-primary px-4 py-2 text-xs font-bold text-primary-foreground disabled:opacity-50"
                >
                  {importBusy ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <CheckCircle2 className="h-3.5 w-3.5" />
                  )}
                  {importBusy
                    ? "جاري استيراد الحسابات…"
                    : `تأكيد استيراد ${pendingImport.rows.length} حساباً`}
                </button>
                <button
                  type="button"
                  disabled={importBusy}
                  onClick={() => {
                    setPendingImport(null);
                    setPendingFileName("");
                  }}
                  className="rounded-xl border border-border px-4 py-2 text-xs font-bold"
                >
                  إلغاء
                </button>
              </div>
            </div>
          )}

          {/* نتيجة آخر عملية استيراد */}
          {importResult && (
            <div className="mt-4 rounded-2xl border border-emerald-500/30 bg-emerald-500/10 p-3.5 text-xs">
              <p className="flex items-center gap-1.5 font-extrabold text-emerald-700 dark:text-emerald-300">
                <CheckCircle2 className="h-4 w-4" /> نتيجة استيراد auth.users
              </p>
              <div className="mt-2 grid grid-cols-2 gap-2 text-[11px] font-bold sm:grid-cols-3">
                <div>الإجمالي: {importResult.total}</div>
                <div>أُضيف جديد: {importResult.inserted}</div>
                <div>حُدّث: {importResult.updated}</div>
                <div>تُخطّي (موجود): {importResult.skipped}</div>
                <div>تعارضات: {importResult.conflicts}</div>
                <div>طلبات أُعيد ربطها: {importResult.relinked_orders}</div>
              </div>
              {importResult.errors.length > 0 && (
                <ul className="mt-2 list-disc space-y-0.5 ps-4 text-[10px] text-amber-700 dark:text-amber-300">
                  {importResult.errors.slice(0, 6).map((err, i) => (
                    <li key={i}>{err}</li>
                  ))}
                </ul>
              )}
            </div>
          )}
        </>
      )}

      {/* تعيين كلمة مرور محددة لحساب عميل */}
      <div className="mt-5 border-t border-border pt-4">
        <p className="flex items-center gap-2 text-xs font-extrabold text-foreground">
          <Lock className="h-4 w-4 text-primary" /> تعيين كلمة مرور محددة لعميل
        </p>
        <p className="mt-1 text-[11px] leading-relaxed text-muted-foreground">
          أدخل بريد العميل وكلمة المرور الجديدة المراد تعيينها مباشرة (بدون تشفير من قبلك)، وسيتم
          تحديثها فوراً في حسابه.
        </p>
        <div className="mt-2 flex flex-wrap gap-2">
          <input
            type="email"
            dir="ltr"
            value={targetEmail}
            onChange={(e) => setTargetEmail(e.target.value)}
            placeholder="customer@email.com"
            className="min-w-[180px] flex-1 rounded-xl border border-border bg-background px-3 py-2 text-xs outline-none focus:border-primary"
          />
          <input
            type="text"
            dir="ltr"
            value={directPassword}
            onChange={(e) => setDirectPassword(e.target.value)}
            placeholder="كلمة المرور الجديدة (مثال: 123456)"
            className="min-w-[160px] flex-1 rounded-xl border border-border bg-background px-3 py-2 text-xs outline-none focus:border-primary"
          />
          <button
            type="button"
            onClick={() => void handleSetDirectPassword()}
            disabled={pwdBusy || !targetEmail.trim() || !directPassword.trim()}
            className="rounded-xl bg-primary px-4 py-2 text-xs font-bold text-primary-foreground disabled:opacity-50"
          >
            {pwdBusy ? "جاري التعيين…" : "تعيين كلمة المرور فوراً"}
          </button>
        </div>
      </div>

      {/* رابط استعادة كلمة المرور */}
      <div className="mt-5 border-t border-border pt-4">
        <p className="flex items-center gap-2 text-xs font-extrabold">
          <KeyRound className="h-4 w-4 text-primary" /> إنشاء رابط استعادة كلمة مرور
        </p>
        <p className="mt-1 text-[11px] leading-relaxed text-muted-foreground">
          أدخل بريد العميل لإنشاء رابط خاص يفتح له صفحة تعيين كلمة مرور جديدة، وأرسله له عبر
          واتساب أو البريد.
        </p>
        <div className="mt-2 flex flex-wrap gap-2">
          <input
            type="email"
            dir="ltr"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="customer@email.com"
            className="min-w-[200px] flex-1 rounded-xl border border-border bg-background px-3 py-2 text-xs outline-none focus:border-primary"
          />
          <button
            type="button"
            onClick={() => void makeLink()}
            disabled={linkBusy || !email.trim()}
            className="rounded-xl bg-primary px-4 py-2 text-xs font-bold text-primary-foreground disabled:opacity-50"
          >
            {linkBusy ? "جاري الإنشاء…" : "إنشاء رابط"}
          </button>
        </div>
        {link && (
          <div className="mt-2 rounded-xl border border-border bg-secondary/40 p-2">
            <p dir="ltr" className="break-all text-[10px]">
              {link}
            </p>
            <button
              type="button"
              onClick={() =>
                void navigator.clipboard.writeText(link).then(() => toast.success("تم نسخ الرابط"))
              }
              className="mt-2 rounded-lg bg-card px-3 py-1.5 text-[11px] font-bold text-primary"
            >
              نسخ الرابط
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
