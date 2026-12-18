import { useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import {
  ArrowLeft,
  Award,
  Coins,
  Heart,
  LogIn,
  LogOut,
  MapPin,
  Megaphone,
  MessageCircle,
  PackageSearch,
  Phone,
  ShoppingBag,
  UserRound,
} from "lucide-react";
import { useAdmin } from "@/hooks/useAdmin";
import { useCart } from "@/lib/cart";
import { useFavorites } from "@/lib/favorites";
import { useCurrency } from "@/lib/currency";
import { useSettings } from "@/lib/store";
import { BrandMark } from "@/components/BrandMark";
import { CustomerAccount } from "@/components/CustomerAccount";
import { SmartImage } from "@/components/SmartImage";
import { fallbackFor } from "@/lib/images";
import { useCustomerProfile, useSessionUser } from "@/lib/account";
import { getLoyaltyOverview } from "@/lib/loyalty.functions";
import { formatPhoneDisplay } from "@/lib/phone-country";
import { supabase } from "@/integrations/supabase/client";

const title = "حسابي | مفتاح الجمال";
const description = "صفحة حسابك في مفتاح الجمال: بياناتك، طلباتك، عناوينك المحفوظة، المفضلة، ونقاط الولاء.";

export const Route = createFileRoute("/account")({
  ssr: false,
  head: () => ({
    meta: [
      { title },
      { name: "description", content: description },
      { property: "og:title", content: title },
      { property: "og:description", content: description },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
    links: [{ rel: "canonical", href: "https://ehabstore.com/account" }],
  }),
  component: AccountPage,
});

function AccountPage() {
  const qc = useQueryClient();
  const { data: settings } = useSettings();
  const { email } = useAdmin();
  const { ids } = useFavorites();
  const { count, total } = useCart();
  const { code, setCode, currencies, format } = useCurrency();
  const { userId, loading: sessionLoading } = useSessionUser();
  const { data: profile } = useCustomerProfile(userId);
  const loyalty = useServerFn(getLoyaltyOverview);
  const [signingOut, setSigningOut] = useState(false);

  const phone = profile?.phone?.trim() ?? "";
  const { data: loyaltyInfo } = useQuery({
    queryKey: ["loyalty-points", phone],
    enabled: !!userId && phone.length > 5,
    staleTime: 60_000,
    queryFn: async () => await loyalty({ data: { phone } }),
  });

  const handleSignOut = async () => {
    setSigningOut(true);
    try {
      await supabase.auth.signOut();
      qc.removeQueries({ queryKey: ["profile"] });
      qc.removeQueries({ queryKey: ["my-orders"] });
      qc.removeQueries({ queryKey: ["loyalty-points"] });
      toast.success("تم تسجيل الخروج بنجاح");
    } catch {
      toast.error("تعذّر تسجيل الخروج حالياً");
    } finally {
      setSigningOut(false);
    }
  };

  const formattedPhone = formatPhoneDisplay(profile?.phone);
  const pointsCount = loyaltyInfo?.points ?? 0;

  return (
    <div className="mx-auto max-w-5xl space-y-6 px-4 py-8 md:py-10">
      {/* بطاقة التعريف الموحدة للحساب */}
      <section className="rounded-3xl border border-border/90 bg-card p-5 shadow-soft sm:p-6">
        <div className="flex flex-col gap-5 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-4">
            {profile?.avatar_url ? (
              <SmartImage
                paths={[profile.avatar_url]}
                fallback={fallbackFor("avatar")}
                alt={profile.full_name ?? "صورة الحساب"}
                className="h-16 w-16 shrink-0 rounded-2xl border border-border/70 object-cover"
                eager
              />
            ) : (
              <span className="flex h-16 w-16 shrink-0 items-center justify-center rounded-2xl gradient-gold text-primary-foreground shadow-2xs">
                <UserRound className="h-8 w-8" />
              </span>
            )}

            <div className="min-w-0">
              <h1 className="truncate font-display text-xl font-extrabold text-foreground sm:text-2xl">
                {userId ? profile?.full_name?.trim() || "عميلتنا العزيزة" : "حسابي"}
              </h1>
              {userId ? (
                <div className="mt-1 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-muted-foreground">
                  {formattedPhone && (
                    <span dir="ltr" className="font-bold tabular-nums text-foreground">
                      {formattedPhone}
                    </span>
                  )}
                  {formattedPhone && email && (
                    <span aria-hidden="true" className="text-border">
                      ·
                    </span>
                  )}
                  {email && (
                    <span dir="ltr" className="truncate font-medium">
                      {email}
                    </span>
                  )}
                </div>
              ) : (
                <p className="mt-1 text-xs leading-relaxed text-muted-foreground sm:text-sm">
                  سجّل الدخول لحفظ عناوينك ومتابعة طلباتك وكسب نقاط الولاء في كل عملية شراء.
                </p>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 sm:shrink-0">
            {userId ? (
              <>
                <Link
                  to="/loyalty"
                  className="inline-flex items-center gap-2.5 rounded-2xl border border-primary/25 bg-primary/6 px-4 py-2.5 transition-colors hover:border-primary/50 hover:bg-primary/10"
                >
                  <Award className="h-4.5 w-4.5 text-primary" />
                  <div className="text-start">
                    <span className="block font-display text-sm font-black leading-none tabular-nums text-primary">
                      {pointsCount.toLocaleString("ar-EG")} نقطة
                    </span>
                    <span className="mt-0.5 block text-[10px] font-bold text-muted-foreground">
                      {loyaltyInfo?.pendingPoints
                        ? `+${loyaltyInfo.pendingPoints} معلّقة`
                        : "رصيد الولاء"}
                    </span>
                  </div>
                </Link>

                <button
                  type="button"
                  disabled={signingOut}
                  onClick={() => void handleSignOut()}
                  className="inline-flex items-center gap-1.5 rounded-2xl border border-border bg-background px-3.5 py-2.5 text-xs font-bold text-muted-foreground transition-colors hover:border-destructive/40 hover:text-destructive disabled:opacity-50"
                >
                  <LogOut className="h-4 w-4" />
                  <span>{signingOut ? "جارٍ الخروج..." : "تسجيل الخروج"}</span>
                </button>
              </>
            ) : (
              !sessionLoading && (
                <Link
                  to="/auth"
                  className="inline-flex items-center justify-center gap-2 rounded-2xl gradient-gold px-5 py-3 text-xs font-extrabold text-primary-foreground shadow-soft transition-all hover:opacity-95 active:scale-[0.98] sm:text-sm"
                >
                  <LogIn className="h-4 w-4" />
                  <span>تسجيل الدخول / إنشاء حساب</span>
                </Link>
              )
            )}
          </div>
        </div>
      </section>

      {/* شريط الوصول السريع الموحّد (4 بطاقات متوازنة) */}
      <section aria-label="الوصول السريع" className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Link
          to="/orders"
          className="group rounded-3xl border border-border/85 bg-card p-4 transition-colors hover:border-primary/50 sm:p-5"
        >
          <span className="flex h-10 w-10 items-center justify-center rounded-2xl bg-secondary text-primary">
            <PackageSearch className="h-5 w-5" />
          </span>
          <p className="mt-3 font-display text-sm font-extrabold text-foreground transition-colors group-hover:text-primary">
            طلباتي والشحن
          </p>
          <p className="mt-0.5 text-xs text-muted-foreground">متابعة مسار الطلبات</p>
        </Link>

        <Link
          to="/cart"
          className="group rounded-3xl border border-border/85 bg-card p-4 transition-colors hover:border-primary/50 sm:p-5"
        >
          <span className="flex h-10 w-10 items-center justify-center rounded-2xl bg-secondary text-primary">
            <ShoppingBag className="h-5 w-5" />
          </span>
          <p className="mt-3 font-display text-sm font-extrabold text-foreground transition-colors group-hover:text-primary">
            سلة المشتريات
          </p>
          <p className="mt-0.5 text-xs tabular-nums text-muted-foreground">
            {count > 0 ? `${count} منتج · ${format(total)}` : "السلة فارغة"}
          </p>
        </Link>

        <Link
          to="/favorites"
          className="group rounded-3xl border border-border/85 bg-card p-4 transition-colors hover:border-primary/50 sm:p-5"
        >
          <span className="flex h-10 w-10 items-center justify-center rounded-2xl bg-secondary text-rose">
            <Heart className="h-5 w-5" />
          </span>
          <p className="mt-3 font-display text-sm font-extrabold text-foreground transition-colors group-hover:text-primary">
            المفضلة
          </p>
          <p className="mt-0.5 text-xs tabular-nums text-muted-foreground">
            {ids.length} {ids.length === 1 ? "منتج محفوظ" : "منتجات محفوظة"}
          </p>
        </Link>

        <Link
          to="/loyalty"
          className="group rounded-3xl border border-border/85 bg-card p-4 transition-colors hover:border-primary/50 sm:p-5"
        >
          <span className="flex h-10 w-10 items-center justify-center rounded-2xl bg-secondary text-primary">
            <Award className="h-5 w-5" />
          </span>
          <p className="mt-3 font-display text-sm font-extrabold text-foreground transition-colors group-hover:text-primary">
            نادي الولاء
          </p>
          <p className="mt-0.5 text-xs tabular-nums text-muted-foreground">
            {userId ? `${pointsCount} نقطة متاحة` : "مكافآت وكوبونات خصم"}
          </p>
        </Link>
      </section>

      {/* مساحة إدارة الحساب المبوبة للعميل المسجّل */}
      <CustomerAccount email={email} />

      {/* الإعدادات والبرامج والتواصل مع المتجر */}
      <section className="grid gap-4 md:grid-cols-2">
        <div className="flex flex-col justify-between gap-4 rounded-3xl border border-border/85 bg-card p-5 shadow-2xs">
          <div className="space-y-4">
            {currencies.length > 1 && (
              <div>
                <label
                  htmlFor="account-currency-select"
                  className="flex items-center gap-2 text-xs font-extrabold text-foreground"
                >
                  <Coins className="h-4 w-4 text-primary" />
                  <span>العملة المفضلة للتسوق</span>
                </label>
                <select
                  id="account-currency-select"
                  value={code}
                  onChange={(e) => setCode(e.target.value)}
                  className="mt-2 w-full rounded-2xl border border-border bg-background px-3.5 py-2.5 text-sm font-bold text-foreground outline-none focus:border-primary"
                >
                  {currencies.map((c) => (
                    <option key={c.code} value={c.code}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </div>
            )}

            <Link
              to="/influencer"
              className="flex items-center justify-between gap-3 rounded-2xl border border-border/80 bg-secondary/35 p-4 transition-colors hover:border-primary/50 hover:bg-secondary/60"
            >
              <div className="flex items-center gap-3">
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-card text-primary">
                  <Megaphone className="h-5 w-5" />
                </span>
                <div>
                  <p className="text-sm font-extrabold text-foreground">برنامج المؤثرين</p>
                  <p className="text-xs text-muted-foreground">
                    رابطك التسويقي، العمولات وطلبات سحب الأرباح
                  </p>
                </div>
              </div>
              <ArrowLeft className="h-4 w-4 shrink-0 text-primary" />
            </Link>
          </div>
        </div>

        <div className="rounded-3xl border border-border/85 bg-card p-5 shadow-2xs">
          <BrandMark size="sm" asLink={false} />
          <ul className="mt-4 space-y-2.5 text-xs font-medium text-muted-foreground sm:text-sm">
            {settings?.whatsapp_number && (
              <li className="flex items-center gap-2.5">
                <MessageCircle className="h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
                <a
                  href={`https://wa.me/${settings.whatsapp_number}`}
                  target="_blank"
                  rel="noreferrer"
                  className="font-bold text-foreground transition-colors hover:text-primary"
                >
                  تواصل مباشر عبر واتساب
                </a>
              </li>
            )}
            <li className="flex items-center gap-2.5">
              <Phone className="h-4 w-4 shrink-0 text-primary" />
              <span dir="ltr" className="font-bold tabular-nums text-foreground">
                {formatPhoneDisplay(settings?.phone ?? "+967773828658")}
              </span>
            </li>
            {settings?.address && (
              <li className="flex items-center gap-2.5">
                <MapPin className="h-4 w-4 shrink-0 text-primary" />
                <span>{settings.address}</span>
              </li>
            )}
          </ul>
          <div className="mt-4 flex flex-wrap gap-2 border-t border-border/65 pt-4 text-xs font-bold">
            <Link
              to="/about"
              className="rounded-xl border border-border bg-background px-4 py-2 text-foreground transition-colors hover:border-primary hover:text-primary"
            >
              من نحن
            </Link>
            <Link
              to="/contact"
              className="rounded-xl border border-border bg-background px-4 py-2 text-foreground transition-colors hover:border-primary hover:text-primary"
            >
              تواصل معنا
            </Link>
          </div>
        </div>
      </section>
    </div>
  );
}
