import { useEffect, useState } from "react";
import { createFileRoute, useNavigate, useRouter, Link } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { LogIn, MailCheck, ShieldCheck, Sparkles, ArrowRight, Lock, Mail, Phone, User } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { signInWithPhone } from "@/lib/account.functions";
import { processSignupReferral } from "@/lib/loyalty.functions";
import { WELCOME_KEY, useSessionUser } from "@/lib/account";
import { StoreLogo } from "@/components/StoreLogo";
import { PhoneCountryInput } from "@/components/PhoneCountryInput";
import { validateYemenSaudiPhone } from "@/lib/phone-country";

const title = "تسجيل الدخول | مفتاح الجمال";
const description =
  "سجّل الدخول إلى حسابك الفاخر في مفتاح الجمال لمتابعة طلباتك، نقاط الولاء، وعناوينك الخاصة.";

export const Route = createFileRoute("/auth")({
  ssr: false,
  validateSearch: (s: Record<string, unknown>): { next?: string } => {
    const raw = s["next"];
    return typeof raw === "string" && /^\/(?![/\lays])[^\\]*$/.test(raw) ? { next: raw } : {};
  },
  head: () => ({
    meta: [
      { title },
      { name: "description", content: description },
      { name: "robots", content: "noindex" },
      { property: "og:title", content: title },
      { property: "og:description", content: description },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: AuthPage,
});

function AuthPage() {
  const navigate = useNavigate();
  const router = useRouter();
  const { next } = Route.useSearch();
  const { loading: sessionLoading, userId } = useSessionUser();
  const phoneLogin = useServerFn(signInWithPhone);
  const claimReferral = useServerFn(processSignupReferral);

  const [mode, setMode] = useState<"login" | "signup" | "reset">("login");
  const [method, setMethod] = useState<"email" | "phone">("email");
  const [identifier, setIdentifier] = useState("");
  const [fullName, setFullName] = useState("");
  const [phone, setPhone] = useState("");
  const [password, setPassword] = useState("");
  const [referralCode, setReferralCode] = useState(() => {
    if (typeof window !== "undefined") {
      return localStorage.getItem("ehab_referred_by") ?? "";
    }
    return "";
  });
  const [busy, setBusy] = useState(false);
  const [confirmEmailSent, setConfirmEmailSent] = useState<string | null>(null);

  const afterLogin = () => {
    try {
      sessionStorage.removeItem(WELCOME_KEY);
    } catch {
      /* ignore */
    }
    if (next) {
      void router.navigate({ href: next, replace: true });
      return;
    }
    void navigate({ to: "/", replace: true });
  };

  useEffect(() => {
    if (!sessionLoading && userId) {
      if (next) {
        void router.navigate({ href: next, replace: true });
      } else {
        void navigate({ to: "/account", replace: true });
      }
    }
  }, [sessionLoading, userId, next, navigate, router]);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      if (mode === "reset") {
        const { error } = await supabase.auth.resetPasswordForEmail(identifier.trim(), {
          redirectTo: `${window.location.origin}/reset-password`,
        });
        if (error) throw error;
        toast.success("أرسلنا رابط إعادة تعيين كلمة المرور إلى بريدك الإلكتروني");
      } else if (mode === "login") {
        if (method === "phone") {
          const checked = validateYemenSaudiPhone(identifier);
          if (!checked.ok) {
            toast.error(checked.error);
            setBusy(false);
            return;
          }
          const res = await phoneLogin({ data: { phone: checked.e164, password } });
          const { error } = await supabase.auth.setSession({
            access_token: res.access_token,
            refresh_token: res.refresh_token,
          });
          if (error) throw error;
        } else {
          const { error } = await supabase.auth.signInWithPassword({
            email: identifier.trim(),
            password,
          });
          if (error) throw error;
        }
        toast.success("مرحباً بك مجدداً في مفتاح الجمال");
        afterLogin();
      } else {
        const checkedPhone = validateYemenSaudiPhone(phone);
        if (!checkedPhone.ok) {
          toast.error(checkedPhone.error);
          setBusy(false);
          return;
        }
        const { data, error } = await supabase.auth.signUp({
          email: identifier.trim(),
          password,
          options: {
            emailRedirectTo: `${window.location.origin}${next || "/account"}`,
            data: { full_name: fullName.trim(), phone: checkedPhone.e164 },
          },
        });
        if (error) throw error;
        if (data.session && data.user) {
          const finalRef = referralCode.trim() || null;
          await supabase.from("profiles").upsert({
            id: data.user.id,
            full_name: fullName.trim(),
            phone: checkedPhone.e164,
            ...(finalRef ? { referred_by: finalRef } : {}),
          } as never);

          if (finalRef) {
            try {
              await claimReferral({ data: { referralCode: finalRef } });
              try {
                localStorage.removeItem("ehab_referred_by");
              } catch {
                /* ignore */
              }
            } catch (refErr) {
              console.warn("Referral processing error:", refErr);
            }
          }
        }
        if (!data.session) {
          setConfirmEmailSent(identifier.trim());
          toast.success("تم إنشاء حسابك بنجاح — تحقق من بريدك الإلكتروني لتأكيده");
        } else {
          toast.success("أهلاً بك في عالم الجمال، تم إنشاء حسابك بنجاح");
          afterLogin();
        }
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "حدث خطأ غير متوقع");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="relative min-h-[calc(100vh-4rem)] flex items-center justify-center overflow-hidden bg-gradient-to-br from-background via-card to-background px-4 py-12">
      {/* Background ambient glow circles */}
      <div className="absolute -top-40 -start-40 h-96 w-96 rounded-full bg-primary/10 blur-3xl pointer-events-none" />
      <div className="absolute -bottom-40 -end-40 h-96 w-96 rounded-full bg-primary/15 blur-3xl pointer-events-none" />

      <div className="relative z-10 w-full max-w-md">
        {/* Back to Home Link */}
        <div className="mb-6">
          <Link
            to="/"
            className="inline-flex items-center gap-2 text-xs font-bold text-muted-foreground transition hover:text-primary"
          >
            <ArrowRight className="h-4 w-4" /> العودة إلى المتجر الرئيسي
          </Link>
        </div>

        {/* Main Card */}
        <div className="rounded-3xl border border-border/80 bg-card/90 p-8 shadow-lift backdrop-blur-xl">
          {/* Brand Header */}
          <div className="flex flex-col items-center text-center">
            <div className="flex h-16 w-16 items-center justify-center rounded-2xl gradient-gold text-primary-foreground shadow-soft transition-transform duration-300 hover:scale-105">
              <StoreLogo className="h-9 w-9" />
            </div>
            <h1 className="mt-4 font-display text-2xl font-black text-foreground">
              {mode === "signup" ? "انضم إلى عالم الجمال" : mode === "reset" ? "استعادة كلمة المرور" : "تسجيل الدخول"}
            </h1>
            <p className="mt-1.5 text-xs text-muted-foreground max-w-xs leading-relaxed">
              {mode === "reset"
                ? "أدخل بريدك الإلكتروني المسجل لنرسل لك تعليمات إعادة التعيين بأمان."
                : mode === "signup"
                ? "أنشئ حسابك الفاخر واستمتع بتجربة تسوق فريدة وعروض حصرية."
                : "أهلاً بك مجدداً. أدخل بياناتك لمتابعة طلباتك ونقاط الولاء."}
            </p>
          </div>

          <form onSubmit={submit} className="mt-8 space-y-4">
            {confirmEmailSent && (
              <div className="flex items-start gap-3 rounded-2xl border border-primary/30 bg-primary/10 p-4 text-xs">
                <MailCheck className="mt-0.5 h-5 w-5 shrink-0 text-primary" />
                <div className="space-y-1">
                  <p className="font-bold text-foreground">تحقق من بريدك الإلكتروني</p>
                  <p className="text-muted-foreground leading-relaxed">
                    أرسلنا رابط تفعيل الحساب إلى <span dir="ltr" className="font-bold text-foreground">{confirmEmailSent}</span>. يرجى فتح البريد لإكمال التسجيل.
                  </p>
                </div>
              </div>
            )}

            {mode === "login" && (
              <div className="grid grid-cols-2 gap-1.5 rounded-2xl bg-secondary/60 p-1.5 border border-border/50">
                {(["email", "phone"] as const).map((m) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => {
                      setMethod(m);
                      setIdentifier("");
                    }}
                    className={`rounded-xl py-2 text-xs font-bold transition-all duration-200 ${
                      method === m
                        ? "gradient-gold text-primary-foreground shadow-soft"
                        : "text-muted-foreground hover:text-foreground"
                    }`}
                  >
                    {m === "email" ? "البريد الإلكتروني" : "رقم الجوال"}
                  </button>
                ))}
              </div>
            )}

            {mode === "signup" && (
              <div className="space-y-1.5">
                <label className="block text-xs font-bold text-foreground">الاسم الكامل</label>
                <div className="relative">
                  <User className="absolute start-3 top-3 h-4 w-4 text-muted-foreground" />
                  <input
                    required
                    placeholder="أدخل اسمك الكريم"
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    className="w-full rounded-xl border border-border bg-background ps-9 pe-3 py-2.5 text-xs text-foreground placeholder:text-muted-foreground/60 focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20"
                  />
                </div>
                <div className="pt-2">
                  <PhoneCountryInput
                    label="رقم الجوال (واتساب)"
                    required
                    compact
                    value={phone}
                    onChange={(nextVal) => setPhone(nextVal)}
                  />
                </div>
              </div>
            )}

            {mode === "login" && method === "phone" ? (
              <div className="space-y-1.5">
                <label className="block text-xs font-bold text-foreground">رقم الجوال</label>
                <PhoneCountryInput
                  required
                  compact
                  value={identifier}
                  onChange={(nextVal) => setIdentifier(nextVal)}
                />
              </div>
            ) : (
              <div className="space-y-1.5">
                <label className="block text-xs font-bold text-foreground">البريد الإلكتروني</label>
                <div className="relative">
                  <Mail className="absolute start-3 top-3 h-4 w-4 text-muted-foreground" />
                  <input
                    dir="ltr"
                    type="email"
                    required
                    placeholder="name@example.com"
                    value={identifier}
                    onChange={(e) => setIdentifier(e.target.value)}
                    className="w-full rounded-xl border border-border bg-background ps-9 pe-3 py-2.5 text-xs text-foreground placeholder:text-muted-foreground/60 focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20 text-right"
                  />
                </div>
              </div>
            )}

            {mode !== "reset" && (
              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <label className="block text-xs font-bold text-foreground">كلمة المرور</label>
                  {mode === "login" && (
                    <button
                      type="button"
                      onClick={() => setMode("reset")}
                      className="text-[11px] font-bold text-primary hover:underline"
                    >
                      نسيت كلمة المرور؟
                    </button>
                  )}
                </div>
                <div className="relative">
                  <Lock className="absolute start-3 top-3 h-4 w-4 text-muted-foreground" />
                  <input
                    dir="ltr"
                    type="password"
                    required
                    minLength={6}
                    placeholder="••••••••"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    className="w-full rounded-xl border border-border bg-background ps-9 pe-3 py-2.5 text-xs text-foreground placeholder:text-muted-foreground/60 focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20 text-right"
                  />
                </div>
              </div>
            )}

            {mode === "signup" && (
              <div className="space-y-1.5">
                <label className="block text-xs font-bold text-foreground">كود الإحالة (اختياري)</label>
                <input
                  dir="ltr"
                  type="text"
                  placeholder="مثال: EH-XXXX"
                  value={referralCode}
                  onChange={(e) => setReferralCode(e.target.value.toUpperCase())}
                  className="w-full rounded-xl border border-border bg-background px-3 py-2.5 text-xs text-foreground uppercase placeholder:text-muted-foreground/60 focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20 text-right"
                />
                <p className="text-[10px] text-muted-foreground">احصل على نقاط ترحيبية فورية عند التسجيل برمز دعوة صديق.</p>
              </div>
            )}

            <button
              type="submit"
              disabled={busy}
              className="mt-4 flex w-full items-center justify-center gap-2 rounded-xl gradient-gold py-3 text-xs font-extrabold text-primary-foreground shadow-soft transition-all duration-200 hover:opacity-90 active:scale-[0.98] disabled:opacity-50"
            >
              <LogIn className="h-4 w-4" />
              {mode === "login" ? "تسجيل الدخول" : mode === "signup" ? "إنشاء الحساب الآن" : "إرسال رابط الاستعادة"}
            </button>

            <div className="pt-2 text-center">
              <button
                type="button"
                onClick={() => setMode(mode === "signup" ? "login" : mode === "reset" ? "login" : "signup")}
                className="text-xs font-bold text-muted-foreground transition hover:text-primary"
              >
                {mode === "signup"
                  ? "لديك حساب بالفعل؟ سجل دخولك الآن"
                  : mode === "reset"
                  ? "تذكرت كلمة المرور؟ العودة لتسجيل الدخول"
                  : "ليس لديك حساب في مفتاح الجمال؟ أنشئ حساباً جديداً"}
              </button>
            </div>
          </form>

          {/* Security trust badge */}
          <div className="mt-8 flex items-center justify-center gap-2 border-t border-border/60 pt-4 text-[11px] font-medium text-muted-foreground">
            <ShieldCheck className="h-4 w-4 text-primary" />
            <span>اتصال مشفر وآمن 100% لحماية بياناتك الشخصية</span>
          </div>
        </div>
      </div>
    </div>
  );
}
