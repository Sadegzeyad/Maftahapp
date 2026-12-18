import { useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { toast } from "sonner";
import { ShieldCheck } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { BrandMark } from "@/components/BrandMark";

export const Route = createFileRoute("/admin/login")({
  head: () => ({
    meta: [
      { title: "دخول الإدارة | مفتاح الجمال" },
      { name: "description", content: "تسجيل دخول المديرين المعتمدين إلى لوحة تحكم مفتاح الجمال." },
      { name: "robots", content: "noindex" },
      { property: "og:title", content: "دخول الإدارة | مفتاح الجمال" },
      { property: "og:description", content: "تسجيل دخول المديرين المعتمدين إلى لوحة تحكم مفتاح الجمال." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: AdminLogin,
});

function AdminLogin() {
  const [busy, setBusy] = useState(false);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");

  const signIn = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email || !password) return;
    setBusy(true);
    const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
    setBusy(false);
    if (error) {
      toast.error("بيانات الدخول غير صحيحة");
      return;
    }
    window.location.assign("/admin");
  };

  return (
    <div className="flex min-h-[100svh] items-center justify-center gradient-soft px-4 py-12">
      <form
        onSubmit={(e) => void signIn(e)}
        className="w-full max-w-md rounded-3xl border border-border/90 bg-card p-6 sm:p-8 shadow-lift space-y-5"
      >
        <div className="flex flex-col items-center text-center gap-3 border-b border-border/70 pb-5">
          <BrandMark size="md" asLink={false} />
          <div className="flex items-center gap-2 text-primary">
            <ShieldCheck strokeWidth={1.75} className="h-5 w-5" />
            <h1 className="font-display text-xl font-bold text-foreground">دخول لوحة التحكم</h1>
          </div>
          <p className="text-xs leading-relaxed text-muted-foreground">
            هذه الصفحة مخصصة للمديرين المعتمدين فقط. لا يمكن تفعيل صلاحية المدير ذاتيًا.
          </p>
        </div>

        <div className="space-y-3.5">
          <div>
            <label
              htmlFor="admin-login-email"
              className="mb-1.5 block text-xs font-bold text-foreground"
            >
              البريد الإلكتروني
            </label>
            <input
              id="admin-login-email"
              dir="ltr"
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="admin@miftahbeauty.com"
              className="w-full rounded-xl border border-border bg-background px-3.5 py-2.5 text-sm outline-none transition-all focus:border-primary focus-visible:ring-2 focus-visible:ring-primary/20"
            />
          </div>
          <div>
            <label
              htmlFor="admin-login-password"
              className="mb-1.5 block text-xs font-bold text-foreground"
            >
              كلمة المرور
            </label>
            <input
              id="admin-login-password"
              dir="ltr"
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="••••••••"
              className="w-full rounded-xl border border-border bg-background px-3.5 py-2.5 text-sm outline-none transition-all focus:border-primary focus-visible:ring-2 focus-visible:ring-primary/20"
            />
          </div>
          <button
            type="submit"
            disabled={busy || !email || !password}
            className="mt-1 w-full rounded-xl gradient-gold px-4 py-3 text-sm font-bold text-primary-foreground shadow-soft transition-all hover:opacity-95 active:scale-[0.99] disabled:opacity-60"
          >
            {busy ? "جاري التنفيذ…" : "تسجيل الدخول"}
          </button>
        </div>
      </form>
    </div>
  );
}
