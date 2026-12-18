import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { compressImage } from "@/lib/image-compress";
import { MASTER_IMAGE_OPTIONS } from "@/lib/image-pipeline";
import { currenciesQuery } from "@/lib/currency";
import { getPageRange } from "@/lib/admin/pagination";
import {
  BUCKET,
  useSettings,
  type Category,
  type Product,
  type StoreSettingsFull,
} from "@/lib/store";

import {
  ORDER_STATUS_META,
  PAYMENT_STATUS_META,
  type UnifiedOrderStatus,
} from "@/lib/order-status";

export type OrderStatus = UnifiedOrderStatus;

export const statusLabels: Record<OrderStatus, string> = {
  new: ORDER_STATUS_META.new.label,
  reviewing: ORDER_STATUS_META.reviewing.label,
  confirmed: ORDER_STATUS_META.confirmed.label,
  processing: ORDER_STATUS_META.processing.label,
  ready: ORDER_STATUS_META.ready.label,
  shipped: ORDER_STATUS_META.shipped.label,
  delivered: ORDER_STATUS_META.delivered.label,
  completed: ORDER_STATUS_META.completed.label,
  cancelled: ORDER_STATUS_META.cancelled.label,
  returned: ORDER_STATUS_META.returned.label,
  no_contact: ORDER_STATUS_META.no_contact.label,
  on_hold: ORDER_STATUS_META.on_hold.label,
};

export const statusOrder: OrderStatus[] = [
  "new",
  "reviewing",
  "confirmed",
  "processing",
  "ready",
  "shipped",
  "delivered",
  "completed",
  "cancelled",
  "returned",
  "no_contact",
  "on_hold",
];

export const statusColor: Record<OrderStatus, string> = {
  new: ORDER_STATUS_META.new.badgeClass,
  reviewing: ORDER_STATUS_META.reviewing.badgeClass,
  confirmed: ORDER_STATUS_META.confirmed.badgeClass,
  processing: ORDER_STATUS_META.processing.badgeClass,
  ready: ORDER_STATUS_META.ready.badgeClass,
  shipped: ORDER_STATUS_META.shipped.badgeClass,
  delivered: ORDER_STATUS_META.delivered.badgeClass,
  completed: ORDER_STATUS_META.completed.badgeClass,
  cancelled: ORDER_STATUS_META.cancelled.badgeClass,
  returned: ORDER_STATUS_META.returned.badgeClass,
  no_contact: ORDER_STATUS_META.no_contact.badgeClass,
  on_hold: ORDER_STATUS_META.on_hold.badgeClass,
};

export type Order = {
  id: string;
  order_number: number;
  customer_name: string;
  phone: string;
  city: string;
  district: string | null;
  address: string;
  notes: string | null;
  total: number;
  delivery_fee: number | null;
  currency: string;
  currency_label: string | null;
  currency_rate: number | null;
  status: OrderStatus;
  payment_method: string | null;
  payment_status: string | null;
  receipt_url: string | null;
  last_contact_at: string | null;
  created_at: string;
  public_token?: string | null;
};

export type Invoice = {
  id: string;
  invoice_number: number;
  order_id: string;
  phone: string;
  customer_name: string;
  subtotal: number;
  discount: number;
  delivery_fee: number;
  total: number;
  currency_label: string;
  payment_method: string | null;
  payment_status: string;
  points_awarded: number;
  issued_at: string;
};

export const paymentStatusLabels: Record<string, string> = {
  unpaid: PAYMENT_STATUS_META["unpaid"]!.label,
  pending: PAYMENT_STATUS_META["pending"]!.label,
  paid: PAYMENT_STATUS_META["paid"]!.label,
  refunded: PAYMENT_STATUS_META["refunded"]!.label,
  failed: PAYMENT_STATUS_META["failed"]!.label,
};

export type OrderItem = {
  id: string;
  order_id: string;
  product_id: string | null;
  product_name: string;
  quantity: number;
  price: number;
  color_name?: string | null;
  size_name?: string | null;
  image?: string | null;
};

export type AdminTestimonial = {
  id: string;
  customer_name: string;
  content: string;
  rating: number;
  is_visible: boolean;
  created_at: string;
};

/** All products including hidden ones (admin only, enforced by RLS). */
export function useAllProducts() {
  return useQuery({
    queryKey: ["admin", "products"],
    queryFn: async (): Promise<Product[]> => {
      const products: Product[] = [];
      const batchSize = 500;
      for (let from = 0; ; from += batchSize) {
        const { data, error } = await supabase.from("products").select("*")
          .order("created_at", { ascending: false }).order("id")
          .range(from, from + batchSize - 1);
        if (error) throw error;
        const batch = (data as unknown as Product[]) ?? [];
        products.push(...batch);
        if (batch.length < batchSize) return products;
      }
    },
  });
}

export function useAdminCategories() {
  return useQuery({
    queryKey: ["admin", "categories"],
    queryFn: async (): Promise<Category[]> => {
      const { data, error } = await supabase.from("categories").select("*").order("sort_order");
      if (error) throw error;
      return (data as unknown as Category[]) ?? [];
    },
  });
}

export function useOrders({
  page,
  pageSize = 50,
  status = "all",
  includeArchived = false,
}: {
  page?: number;
  pageSize?: number;
  status?: OrderStatus | "all";
  includeArchived?: boolean;
} = {}) {
  return useQuery({
    queryKey: ["admin", "orders", { page, pageSize, status, includeArchived }],
    queryFn: async (): Promise<Order[]> => {
      const { isMissingColumnError } = await import("@/lib/order-lookup");

      const runQuery = (filterArchived: boolean) => {
        let query = supabase
          .from("orders")
          .select("*")
          .order("created_at", { ascending: false });
        if (filterArchived && !includeArchived) {
          query = query.is("archived_at" as never, null);
        }
        if (status !== "all") query = query.eq("status", status);
        if (page !== undefined) {
          const { from, to } = getPageRange(page, pageSize);
          query = query.range(from, to);
        }
        return query;
      };

      let { data, error } = await runQuery(true);
      if (error && isMissingColumnError(error, "archived_at")) {
        const fallback = await runQuery(false);
        data = fallback.data;
        error = fallback.error;
      }
      if (error) throw error;
      return (data as unknown as Order[]) ?? [];
    },
  });
}

export function useOrderItems(orderIds: string[] = []) {
  const ids = [...new Set(orderIds)].sort();
  return useQuery({
    queryKey: ["admin", "order-items", ids],
    enabled: ids.length > 0,
    queryFn: async (): Promise<OrderItem[]> => {
      const { data, error } = await supabase
        .from("order_items")
        .select(
          "id,order_id,product_id,product_name,quantity,price,color_name,size_name,image,created_at",
        )
        .in("order_id", ids)
        .order("created_at", { ascending: false });
      if (error) throw error;
      return (data as unknown as OrderItem[]) ?? [];
    },
  });
}

export function useAdminTestimonials() {
  return useQuery({
    queryKey: ["admin", "testimonials"],
    queryFn: async (): Promise<AdminTestimonial[]> => {
      const { data, error } = await supabase
        .from("testimonials")
        .select("*")
        .order("created_at", { ascending: false });
      if (error) throw error;
      return (data as unknown as AdminTestimonial[]) ?? [];
    },
  });
}

export function useAdminSettings() {
  return useQuery({
    queryKey: ["admin", "settings"],
    queryFn: async (): Promise<StoreSettingsFull | null> => {
      const { data, error } = await supabase
        .from("store_settings")
        .select("*")
        .order("updated_at", { ascending: false })
        .limit(1)
        .maybeSingle();
      if (error) throw error;
      return (data as unknown as StoreSettingsFull | null) ?? null;
    },
  });
}

function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error("تعذر قراءة ملف الصورة"));
    reader.readAsDataURL(blob);
  });
}

/**
 * يرفع الصورة عبر دالة الخادم الموحّدة (`uploadStoreMedia`) إلى `store-media` و`store-images`
 * دون فشل صامت. يُضغط الملف أولاً في المتصفح إلى WebP بأقصى بُعد 1000px وجودة 82%.
 */
export async function uploadImage(file: File, folder = "products"): Promise<string> {
  const { isAllowedPublicFolder } = await import("@/lib/media-url");
  if (!isAllowedPublicFolder(folder)) {
    throw new Error(`مجلد التخزين غير معتمد: ${folder}`);
  }
  const optimized = await compressImage(file, MASTER_IMAGE_OPTIONS);
  const dataUrl = await blobToDataUrl(optimized);
  const { uploadStoreMedia } = await import("@/lib/media-upload.functions");
  const res = await uploadStoreMedia({ data: { folder, dataUrl } });
  return res.path;
}

export async function removeImage(path: string) {
  if (!path || path.startsWith("http")) return;
  const { normalizeMediaPath } = await import("@/lib/media-url");
  const normalized = normalizeMediaPath(path);
  if (!normalized) return;
  const { deleteStoreMedia } = await import("@/lib/media-upload.functions");
  await deleteStoreMedia({ data: { path: normalized } });
}

/**
 * العملة المفضّلة (الافتراضية) للمتجر — مصدر واحد لكل شاشات لوحة التحكم.
 * تعتمد على جدول العملات (is_default) وتعود لإعدادات المتجر عند غيابها.
 */
export function useAdminCurrency() {
  const { data: settings } = useSettings();
  const { data: currencies = [] } = useQuery(currenciesQuery);
  const def = currencies.find((c) => c.is_default) ?? currencies[0] ?? null;
  return {
    label: def?.symbol ?? settings?.currency_label ?? "ر.ي",
    code: def?.code ?? settings?.currency ?? "YER",
  };
}

export function useInvoices() {
  return useQuery({
    queryKey: ["admin", "invoices"],
    queryFn: async (): Promise<Invoice[]> => {
      const { data, error } = await supabase
        .from("invoices")
        .select("*")
        .order("invoice_number", { ascending: false });
      if (error) throw error;
      return (data as unknown as Invoice[]) ?? [];
    },
  });
}

export type WaMessage = {
  id: string;
  order_id: string | null;
  phone: string;
  template: string | null;
  body: string;
  created_at: string;
};

export function useWhatsappMessages() {
  return useQuery({
    queryKey: ["admin", "wa-messages"],
    queryFn: async (): Promise<WaMessage[]> => {
      const { data, error } = await supabase
        .from("whatsapp_messages")
        .select("*")
        .order("created_at", { ascending: false })
        .limit(500);
      if (error) throw error;
      return (data as unknown as WaMessage[]) ?? [];
    },
  });
}
