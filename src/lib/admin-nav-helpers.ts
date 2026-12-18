import type { AdminNavigationConfig } from "@/lib/admin-navigation.functions";
import type { NavGroup } from "@/components/admin/AdminSidebar";

export type AdminRouteMeta = {
  title: string;
  section: string;
};

export const ADMIN_ROUTE_META: Record<string, AdminRouteMeta> = {
  "/admin": { title: "ملخص المتجر والمبيعات", section: "الرئيسية" },
  "/admin/orders": { title: "إدارة الطلبات", section: "المبيعات" },
  "/admin/profits": { title: "الأرباح والمحاسبة", section: "المبيعات" },
  "/admin/invoices": { title: "الفواتير وسندات القبض", section: "المبيعات" },
  "/admin/abandoned-carts": { title: "السلات المتروكة", section: "المبيعات" },
  "/admin/customers": { title: "سجل العملاء", section: "المبيعات" },
  "/admin/products": { title: "إدارة المنتجات", section: "الكتالوج" },
  "/admin/product-import": { title: "مركز استيراد المنتجات", section: "الكتالوج" },
  "/admin/product-sorting": { title: "ترتيب وتثبيت المنتجات", section: "الكتالوج" },
  "/admin/categories": { title: "التصنيفات والماركات", section: "الكتالوج" },
  "/admin/colors": { title: "الألوان والدرجات", section: "الكتالوج" },
  "/admin/inventory": { title: "إدارة المخزون", section: "الكتالوج" },
  "/admin/bulk-editor": { title: "التعديل الجماعي", section: "الكتالوج" },
  "/admin/suppliers": { title: "الموردون والتكاليف", section: "الكتالوج" },
  "/admin/ai-copy": { title: "كاتب الوصف الذكي", section: "الكتالوج" },
  "/admin/meta": { title: "Meta Pixel & CAPI", section: "التسويق" },
  "/admin/ads": { title: "الحملات الإعلانية", section: "التسويق" },
  "/admin/ad-products": { title: "منتجات الإعلانات", section: "التسويق" },
  "/admin/coupons": { title: "كوبونات الخصم", section: "التسويق" },
  "/admin/banners": { title: "العروض والبانرات", section: "التسويق" },
  "/admin/ad-spaces": { title: "إدارة المساحات الإعلانية", section: "التسويق" },
  "/admin/visual-placement": { title: "المحرر المرئي للبانرات", section: "التسويق" },
  "/admin/loyalty": { title: "برنامج الولاء", section: "التسويق" },
  "/admin/influencers": { title: "إدارة المؤثرين", section: "التسويق" },
  "/admin/content": { title: "الآراء والمحتوى", section: "التسويق" },
  "/admin/reviews": { title: "إدارة المراجعات", section: "التسويق" },
  "/admin/notifications": { title: "إشعارات الويب", section: "التسويق" },
  "/admin/site-settings": { title: "إعدادات المتجر", section: "الإعدادات" },
  "/admin/appearance": { title: "المظهر والواجهة", section: "الإعدادات" },
  "/admin/payments": { title: "طرق الدفع", section: "الإعدادات" },
  "/admin/delivery": { title: "مناطق التوصيل", section: "الإعدادات" },
  "/admin/currencies": { title: "العملات والصرف", section: "الإعدادات" },
  "/admin/data": { title: "النسخ والاستيراد", section: "النظام" },
  "/admin/google-drive": { title: "مزامنة Google Drive", section: "النظام" },
  "/admin/users": { title: "المستخدمون والصلاحيات", section: "النظام" },
  "/admin/audit": { title: "سجل العمليات الإدارية", section: "النظام" },
  "/admin/media-audit": { title: "صحة الصور والتخزين", section: "النظام" },
  "/admin/internal-settings": { title: "إعدادات القوائم والصلاحيات", section: "النظام" },
  "/admin/change-password": { title: "تغيير كلمة المرور", section: "الحساب" },
};

export function getAdminRouteMeta(pathname: string): AdminRouteMeta {
  return (
    ADMIN_ROUTE_META[pathname] ?? {
      title: "لوحة التحكم",
      section: "لوحة التحكم",
    }
  );
}

export function filterVisibleNavGroups(
  groups: NavGroup[],
  config: AdminNavigationConfig,
): NavGroup[] {
  return groups
    .map((group) => ({
      ...group,
      items: group.items.filter((item) => !config[item.to]?.hidden),
    }))
    .filter((group) => group.items.length > 0);
}

export type AdminSearchLink = {
  path: string;
  title: string;
  group: string;
};

export function buildAdminSearchLinks(
  groups: NavGroup[],
  config: AdminNavigationConfig,
): AdminSearchLink[] {
  const seen = new Set<string>();
  const links: AdminSearchLink[] = [];

  for (const group of groups) {
    for (const item of group.items) {
      if (config[item.to]?.hidden || config[item.to]?.disabled || seen.has(item.to)) continue;
      seen.add(item.to);
      links.push({
        path: item.to,
        title: ADMIN_ROUTE_META[item.to]?.title ?? item.label,
        group: group.title,
      });
    }
  }

  if (
    !seen.has("/admin/change-password") &&
    !config["/admin/change-password"]?.hidden &&
    !config["/admin/change-password"]?.disabled
  ) {
    links.push({
      path: "/admin/change-password",
      title: ADMIN_ROUTE_META["/admin/change-password"]?.title ?? "تغيير كلمة المرور",
      group: "الحساب",
    });
  }

  return links;
}

export function filterAdminSearchLinks(
  links: AdminSearchLink[],
  query: string,
): AdminSearchLink[] {
  const q = query.trim().toLowerCase();
  if (!q) return links;
  return links.filter(
    (item) => item.title.toLowerCase().includes(q) || item.group.toLowerCase().includes(q),
  );
}

export function isGroupActive(group: NavGroup, pathname: string): boolean {
  return group.items.some((item) =>
    item.exact ? pathname === item.to : pathname.startsWith(item.to),
  );
}
