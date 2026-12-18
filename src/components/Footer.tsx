import {
  Facebook,
  Instagram,
  Mail,
  MessageCircle,
  Music2,
  Phone,
  Send,
  ShoppingBag,
  Store,
  Twitter,
  Youtube,
} from "lucide-react";
import { Link } from "@tanstack/react-router";
import { BrandMark } from "@/components/BrandMark";
import { InstallApp } from "@/components/InstallApp";
import { useAdmin } from "@/hooks/useAdmin";
import { useSettings } from "@/lib/store";

const quickStoreLinks = [
  { to: "/", label: "الرئيسية" },
  { to: "/products", label: "جميع المنتجات" },
  { to: "/categories", label: "الأقسام" },
  { to: "/favorites", label: "المفضلة" },
  { to: "/orders", label: "تتبع طلباتك" },
] as const;

const customerCareLinks = [
  { to: "/account", label: "حسابي ونقاط الولاء" },
  { to: "/compare", label: "مقارنة المنتجات" },
  { to: "/influencer", label: "برنامج المؤثرين" },
  { to: "/about", label: "عن المتجر" },
  { to: "/policy", label: "سياسة الإلغاء والإرجاع" },
] as const;

export function Footer() {
  const { data: settings } = useSettings();
  const { isAdmin } = useAdmin();

  const socials = [
    {
      href: settings?.whatsapp_number
        ? `https://wa.me/${settings.whatsapp_number.replace(/\D/g, "")}`
        : null,
      label: "واتساب",
      icon: MessageCircle,
    },
    { href: settings?.instagram, label: "إنستغرام", icon: Instagram },
    { href: settings?.facebook, label: "فيسبوك", icon: Facebook },
    { href: settings?.tiktok, label: "تيك توك", icon: Music2 },
    { href: settings?.snapchat, label: "سناب شات", icon: Send },
    { href: settings?.twitter, label: "إكس (تويتر)", icon: Twitter },
    { href: settings?.youtube, label: "يوتيوب", icon: Youtube },
    { href: settings?.meta_shop_url, label: "متجر فيسبوك", icon: ShoppingBag },
    { href: settings?.instagram_shop_url, label: "متجر إنستغرام", icon: Store },
  ].filter((s) => Boolean(s.href));

  const whatsapp = settings?.whatsapp_number;

  return (
    <footer className="mt-8 border-t border-border/80 bg-card/85 pb-24 md:mt-16 md:pb-0">
      <div className="mx-auto hidden max-w-6xl gap-8 px-4 py-10 sm:grid-cols-2 md:grid lg:grid-cols-12 lg:gap-10 lg:py-12">
        {/* Column 1: Brand & Socials */}
        <div className="space-y-4 lg:col-span-4">
          <BrandMark size="md" showSubtitle />
          <p className="max-w-sm text-sm leading-7 text-muted-foreground">
            {settings?.footer_text ??
              settings?.about ??
              "مفتاح الجمال — بوابتك الموثوقة لعالم الجمال. منتجات أصلية للعناية بالبشرة والشعر والمكياج والعطور بجودة مضمونة."}
          </p>
          {socials.length > 0 && (
            <div className="flex flex-wrap gap-2 pt-1">
              {socials.map((s) => (
                <a
                  key={s.label}
                  href={s.href as string}
                  target="_blank"
                  rel="noreferrer"
                  aria-label={s.label}
                  title={s.label}
                  className="flex h-9 w-9 items-center justify-center rounded-xl border border-border/75 bg-background/70 text-foreground/75 transition-colors hover:border-primary/45 hover:text-primary"
                >
                  <s.icon strokeWidth={1.75} className="h-4 w-4" />
                </a>
              ))}
            </div>
          )}
        </div>

        {/* Column 2: Quick Store Links */}
        <div className="lg:col-span-2">
          <h3 className="font-display text-sm font-bold text-foreground">روابط المتجر</h3>
          <ul className="mt-3.5 space-y-2.5 text-sm text-muted-foreground">
            {quickStoreLinks.map((item) => (
              <li key={item.to}>
                <Link to={item.to} className="font-medium transition-colors hover:text-primary">
                  {item.label}
                </Link>
              </li>
            ))}
          </ul>
        </div>

        {/* Column 3: Customer Care & Policies */}
        <div className="lg:col-span-3">
          <h3 className="font-display text-sm font-bold text-foreground">خدمة العملاء</h3>
          <ul className="mt-3.5 space-y-2.5 text-sm text-muted-foreground">
            {customerCareLinks.map((item) => (
              <li key={item.to}>
                <Link to={item.to} className="font-medium transition-colors hover:text-primary">
                  {item.label}
                </Link>
              </li>
            ))}
          </ul>
        </div>

        {/* Column 4: Direct Contact & App Install */}
        <div className="lg:col-span-3">
          <h3 className="font-display text-sm font-bold text-foreground">تواصل معنا</h3>
          <ul className="mt-3.5 space-y-2.5 text-sm text-muted-foreground">
            {whatsapp && (
              <li>
                <a
                  href={`https://wa.me/${whatsapp}`}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-2 font-medium transition-colors hover:text-primary"
                >
                  <MessageCircle strokeWidth={1.75} className="h-4 w-4 shrink-0 text-primary/80" />
                  <span>الطلب المباشر عبر واتساب</span>
                </a>
              </li>
            )}
            <li className="flex items-center gap-2">
              <Phone strokeWidth={1.75} className="h-4 w-4 shrink-0 text-primary/80" />
              <span dir="ltr" className="font-medium tabular-nums">
                {settings?.phone ?? "+967773828658"}
              </span>
            </li>
            {settings?.email && (
              <li className="flex items-center gap-2">
                <Mail strokeWidth={1.75} className="h-4 w-4 shrink-0 text-primary/80" />
                <span dir="ltr" className="truncate font-medium">
                  {settings.email}
                </span>
              </li>
            )}
          </ul>
          <InstallApp className="mt-5 border-t border-border/60 pt-4" />
        </div>
      </div>

      <div className="bg-background/35 py-4 text-center text-xs text-muted-foreground md:border-t md:border-border/70">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-center gap-x-2 gap-y-1 px-4">
          <span>
            © {new Date().getFullYear()}{" "}
            {settings?.copyright_url && settings?.copyright_name ? (
              <a
                href={settings.copyright_url}
                target="_blank"
                rel="noreferrer"
                className="font-bold text-foreground transition-colors hover:text-primary"
              >
                {settings.copyright_name}
              </a>
            ) : (
              (settings?.copyright_name ?? settings?.store_name ?? "مفتاح الجمال")
            )}{" "}
            — جميع الحقوق محفوظة
          </span>
          {isAdmin && (
            <>
              <span aria-hidden="true">·</span>
              <Link to="/admin" className="font-bold text-primary/90 hover:text-primary">
                لوحة التحكم
              </Link>
            </>
          )}
        </div>
      </div>
    </footer>
  );
}
