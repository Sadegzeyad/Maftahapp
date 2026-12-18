import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  Outlet,
  Link,
  createRootRouteWithContext,
  useRouter,
  useRouterState,
  HeadContent,
  Scripts,
} from "@tanstack/react-router";
import { useEffect, type ReactNode } from "react";

import appCss from "../styles.css?url";
import { reportLovableError } from "../lib/lovable-error-reporting";
import { Toaster } from "sonner";
import { CartProvider } from "@/lib/cart";
import { CurrencyProvider } from "@/lib/currency";
import { Header } from "@/components/Header";
import { Footer } from "@/components/Footer";
import { AppNav } from "@/components/AppNav";
import { ThemeProvider } from "@/lib/theme";
import { WhatsAppButton } from "@/components/WhatsAppButton";
import { LovableBadgeGuard } from "@/components/LovableBadgeGuard";
import { AppIcons } from "@/components/AppIcons";
import { SplashScreen } from "@/components/SplashScreen";
import { MetaPixelTracker } from "@/components/MetaPixelTracker";
import { VisitorTracker } from "@/components/VisitorTracker";
import { initSilentBackgroundSync } from "@/lib/offline-catalog";
import { LovableConnectorProvider } from "@/hooks/useLovableConnector";
import { supabase } from "@/integrations/supabase/client";

function NotFoundComponent() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4">
      <div className="max-w-md text-center">
        <h1 className="text-7xl font-bold text-foreground">404</h1>
        <h2 className="mt-4 text-xl font-semibold text-foreground">الصفحة غير موجودة (404)</h2>
        <p className="mt-2 text-sm text-muted-foreground">
          عذراً، الصفحة التي تبحث عنها غير موجودة أو تم نقلها.
        </p>
        <div className="mt-6">
          <Link
            to="/"
            className="inline-flex items-center justify-center rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90"
          >
            العودة للرئيسية
          </Link>
        </div>
      </div>
    </div>
  );
}

function ErrorComponent({ error, reset }: { error: unknown; reset: () => void }) {
  console.error(error);
  const router = useRouter();
  useEffect(() => {
    reportLovableError(error, { boundary: "tanstack_root_error_component" });
  }, [error]);

  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4">
      <div className="max-w-md text-center">
        <h1 className="text-xl font-semibold tracking-tight text-foreground">تعذر تحميل الصفحة</h1>
        <p className="mt-2 text-sm text-muted-foreground">
          حدث خطأ غير متوقع أثناء معالجة طلبك، يرجى إعادة المحاولة.
        </p>
        <div className="mt-6 flex flex-wrap justify-center gap-2">
          <button
            onClick={() => {
              router.invalidate();
              reset();
            }}
            className="inline-flex items-center justify-center rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90"
          >
            إعادة المحاولة
          </button>
          <a
            href="/"
            className="inline-flex items-center justify-center rounded-md border border-input bg-background px-4 py-2 text-sm font-medium text-foreground transition-colors hover:bg-accent"
          >
            الرئيسية
          </a>
        </div>
      </div>
    </div>
  );
}

export const Route = createRootRouteWithContext<{ queryClient: QueryClient }>()({
  head: () => ({
    meta: [
      { charSet: "utf-8" },
      {
        name: "viewport",
        content: "width=device-width, initial-scale=1, viewport-fit=cover",
      },
      {
        name: "theme-color",
        content: "#1F1B18",
      },
      { name: "mobile-web-app-capable", content: "yes" },
      { name: "apple-mobile-web-app-capable", content: "yes" },
      { name: "apple-mobile-web-app-status-bar-style", content: "default" },
      { name: "apple-mobile-web-app-title", content: "مفتاح الجمال" },
      { title: "مفتاح الجمال — بوابتك الموثوقة لعالم الجمال" },
      {
        name: "description",
        content:
          "مفتاح الجمال — بوابتك الموثوقة لعالم الجمال. منتجات أصلية للعناية بالبشرة والشعر والمكياج والعطور مع توصيل سريع.",
      },
      {
        name: "google-site-verification",
        content: "xAqLHm7aZMpn_yeZx7Kjngo4Ut7C78or6ginbyUMs6A",
      },
      { property: "og:type", content: "website" },
      { property: "og:site_name", content: "مفتاح الجمال" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
    links: [
      {
        rel: "stylesheet",
        href: appCss,
      },
      { rel: "icon", href: "/favicon.png", type: "image/png" },
      { rel: "shortcut icon", href: "/favicon.png", type: "image/png" },
      { rel: "icon", href: "/favicon.ico", type: "image/x-icon" },
      { rel: "manifest", href: "/manifest.webmanifest" },
      { rel: "manifest", href: "/manifest.json" },
      { rel: "apple-touch-icon", href: "/apple-touch-icon.png" },
      { rel: "preconnect", href: "https://fonts.googleapis.com" },
      {
        rel: "preconnect",
        href: import.meta.env["VITE_SUPABASE_URL"] as string,
        crossOrigin: "anonymous",
      },
      { rel: "preconnect", href: "https://fonts.gstatic.com", crossOrigin: "anonymous" },
      {
        rel: "stylesheet",
        href: "https://fonts.googleapis.com/css2?family=Tajawal:wght@400;500;700;800&family=El+Messiri:wght@600;700&display=swap",
      },
    ],
  }),
  shellComponent: RootShell,
  component: RootComponent,
  notFoundComponent: NotFoundComponent,
  errorComponent: ErrorComponent,
});

function RootShell({ children }: { children: ReactNode }) {
  return (
    <html lang="ar" dir="rtl">
      <head>
        <HeadContent />
      </head>
      <body>
        {children}
        <Scripts />
      </body>
    </html>
  );
}

function RootComponent() {
  const { queryClient } = Route.useRouteContext();
  const router = useRouter();
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const inAdmin = pathname.startsWith("/admin");
  const isCategories = pathname === "/categories";

  useEffect(() => {
    try {
      const { data: sub } = supabase.auth.onAuthStateChange((event) => {
        if (event !== "SIGNED_IN" && event !== "SIGNED_OUT" && event !== "USER_UPDATED") return;
        void router.invalidate();
        if (event !== "SIGNED_OUT") {
          void queryClient.invalidateQueries();
        }
      });
      return () => sub.subscription.unsubscribe();
    } catch {
      return undefined;
    }
  }, [router, queryClient]);

  // التقاط كود الإحالة من أي صفحة (منتج، قسم...) عند كل تنقل
  useEffect(() => {
    try {
      const ref = new URL(window.location.href).searchParams.get("ref");
      if (ref && /^[A-Za-z0-9_-]{2,30}$/.test(ref.trim())) {
        localStorage.setItem("ehab_referred_by", ref.trim().toUpperCase());
      }
    } catch {
      /* ignore */
    }
  }, [pathname]);

  useEffect(() => {
    if (typeof window === "undefined") return;

    // تهيئة نظام المزامنة الصامتة في الخلفية بدون أي إشعارات أو مؤشرات تحميل
    // تأخير المزامنة الخلفية حتى يكتمل فتح الصفحة
    const start = () => initSilentBackgroundSync(queryClient);
    const w = window as Window & {
      requestIdleCallback?: (cb: () => void, o?: { timeout: number }) => number;
    };
    const t = window.setTimeout(
      () => (w.requestIdleCallback ? w.requestIdleCallback(start, { timeout: 5000 }) : start()),
      4000,
    );
    return () => window.clearTimeout(t);
  }, [queryClient]);

  // حماية الصور والنصوص في صفحات المتجر فقط (لا الإدارة ولا السلة ولا الطلب)
  useEffect(() => {
    const exempt = /^\/(admin|checkout|cart)(\/|$)/.test(pathname);
    document.body.classList.toggle("protect-text", !exempt);
    if (exempt) return;
    const isImg = (t: EventTarget | null) =>
      t instanceof Element && !!t.closest("img, picture, image");
    const block = (e: Event) => {
      if (isImg(e.target)) e.preventDefault();
    };
    const key = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "s") e.preventDefault();
    };
    document.addEventListener("contextmenu", block);
    document.addEventListener("dragstart", block);
    document.addEventListener("keydown", key);
    return () => {
      document.removeEventListener("contextmenu", block);
      document.removeEventListener("dragstart", block);
      document.removeEventListener("keydown", key);
    };
  }, [pathname]);

  return (
    <QueryClientProvider client={queryClient}>
      <LovableConnectorProvider>
        <ThemeProvider>
          <CurrencyProvider>
            <CartProvider>
              {inAdmin ? (
                <div className="flex min-h-[100svh] flex-col bg-background text-foreground">
                  <Outlet />
                </div>
              ) : (
                <div className="flex min-h-[100svh] flex-col overflow-x-clip">
                  <Header />
                  <main className={isCategories ? "flex-1 md:pb-8" : "flex-1 pb-24 md:pb-8"}>
                    {/* Required: nested routes render here. Removing <Outlet /> breaks all child routes. */}
                    <Outlet />
                  </main>
                  <div className={isCategories ? "hidden md:block" : undefined}>
                    <Footer />
                  </div>
                </div>
              )}
              {!inAdmin && (
                <div className={isCategories ? "hidden md:contents" : "contents"}>
                  <WhatsAppButton />
                </div>
              )}
              {!inAdmin && <AppNav />}
              <AppIcons />
              {!inAdmin && <SplashScreen />}
              {!inAdmin && <LovableBadgeGuard />}
              <MetaPixelTracker />
              <VisitorTracker />
              <Toaster position="top-center" richColors dir="rtl" />
            </CartProvider>
          </CurrencyProvider>
        </ThemeProvider>
      </LovableConnectorProvider>
    </QueryClientProvider>
  );
}
