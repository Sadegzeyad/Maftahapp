import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";

export type AbandonedCartItem = {
  id: string;
  name: string;
  price: number;
  quantity: number;
  image?: string | null;
  sku?: string | null;
};

export type AbandonedCart = {
  id: string;
  customer_name: string;
  phone: string;
  city?: string | undefined;
  items: AbandonedCartItem[];
  total: number;
  created_at: string;
  last_updated: string;
  status: "pending" | "contacted" | "recovered" | "ignored";
  notes?: string | undefined;
  contacted_at?: string | undefined;
};

type CartRow = {
  id: string; customer_name: string; phone: string; city: string | null; items: unknown;
  total: number; status: string; notes: string | null; contacted_at: string | null;
  created_at: string; last_updated: string;
};

const STATUSES = ["pending", "contacted", "recovered", "ignored"] as const;

export async function fetchAbandonedCarts(): Promise<AbandonedCart[]> {
  const { data, error } = await supabase
    .from("abandoned_carts")
    .select("*")
    .order("last_updated", { ascending: false });
  if (error) throw error;
  return ((data ?? []) as CartRow[]).map((r) => ({
    id: r.id, customer_name: r.customer_name, phone: r.phone, city: r.city ?? undefined,
    items: Array.isArray(r.items) ? (r.items as AbandonedCartItem[]) : [],
    total: Number(r.total) || 0, created_at: r.created_at, last_updated: r.last_updated,
    status: (STATUSES as readonly string[]).includes(r.status) ? (r.status as AbandonedCart["status"]) : "pending",
    notes: r.notes ?? undefined, contacted_at: r.contacted_at ?? undefined,
  }));
}

/** يزامن القائمة مع جدول السلات المتروكة (إضافة/تعديل/حذف). */
export async function saveAbandonedCarts(carts: AbandonedCart[]): Promise<void> {
  const { data: existing, error: e1 } = await supabase.from("abandoned_carts").select("id");
  if (e1) throw e1;
  if (carts.length) {
    const { error } = await supabase.from("abandoned_carts").upsert(
      carts.map((c) => ({
        id: c.id, customer_name: c.customer_name ?? "", phone: c.phone ?? "", city: c.city ?? null,
        items: c.items as unknown as never, total: Number(c.total) || 0, status: c.status,
        notes: c.notes ?? null, contacted_at: c.contacted_at ?? null,
        created_at: c.created_at, last_updated: c.last_updated || new Date().toISOString(),
      })),
    );
    if (error) throw error;
  }
  const keep = new Set(carts.map((c) => c.id));
  const removed = (existing ?? []).map((r) => r.id).filter((id) => !keep.has(id));
  if (removed.length) {
    const { error } = await supabase.from("abandoned_carts").delete().in("id", removed);
    if (error) throw error;
  }
}

export function useAbandonedCarts() {
  const qc = useQueryClient();
  const query = useQuery({
    queryKey: ["admin", "abandoned-carts"],
    queryFn: fetchAbandonedCarts,
  });

  const mutation = useMutation({
    mutationFn: saveAbandonedCarts,
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["admin", "abandoned-carts"] });
    },
  });

  return {
    ...query,
    carts: query.data ?? [],
    saveCarts: mutation.mutateAsync,
    isSaving: mutation.isPending,
  };
}
