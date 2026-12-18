import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";

export type Supplier = {
  id: string;
  name: string;
  company_name?: string | undefined;
  phone: string;
  whatsapp?: string | undefined;
  email?: string | undefined;
  city?: string | undefined;
  address?: string | undefined;
  balance: number; // المبلغ المستحق له (أو لنا إن كان سالباً)
  payment_terms?: string | undefined; // مثلاً: نقداً، أجل 30 يوم، تحويل بنكي
  notes?: string | undefined;
  supplied_categories?: string[] | undefined;
  status: "active" | "inactive";
  created_at: string;
  updated_at?: string | undefined;
};

export type ProductCost = {
  product_id: string;
  cost_price: number; // سعر التكلفة
  supplier_id?: string | undefined;
  supplier_name?: string | undefined;
  updated_at?: string | undefined;
};

const PRODUCT_COSTS_SETTING_KEY = "admin_product_costs_map";


type SupplierRow = {
  id: string; name: string; company_name: string | null; phone: string; alt_phone: string | null;
  email: string | null; city: string | null; address: string | null; notes: string | null;
  balance: number; payment_terms: string | null; supplied_categories: string[]; status: string;
  created_at: string; updated_at: string;
};

function fromRow(r: SupplierRow): Supplier {
  return {
    id: r.id, name: r.name, company_name: r.company_name ?? undefined, phone: r.phone,
    whatsapp: r.alt_phone ?? undefined, email: r.email ?? undefined, city: r.city ?? undefined,
    address: r.address ?? undefined, notes: r.notes ?? undefined, balance: Number(r.balance) || 0,
    payment_terms: r.payment_terms ?? undefined, supplied_categories: r.supplied_categories ?? [],
    status: r.status === "inactive" ? "inactive" : "active", created_at: r.created_at, updated_at: r.updated_at,
  };
}

function toRow(s: Supplier) {
  return {
    id: s.id, name: s.name || "مورد", company_name: s.company_name ?? null, phone: s.phone ?? "",
    alt_phone: s.whatsapp ?? null, email: s.email ?? null, city: s.city ?? null, address: s.address ?? null,
    notes: s.notes ?? null, balance: Number(s.balance) || 0, payment_terms: s.payment_terms ?? null,
    supplied_categories: s.supplied_categories ?? [], status: s.status ?? "active",
    created_at: s.created_at || new Date().toISOString(),
  };
}

export async function fetchSuppliers(): Promise<Supplier[]> {
  const { data, error } = await supabase.from("suppliers").select("*").order("created_at", { ascending: false });
  if (error) throw error;
  return ((data ?? []) as SupplierRow[]).map(fromRow);
}

/** يزامن القائمة الكاملة مع جدول الموردين (إضافة/تعديل/حذف). */
export async function saveSuppliers(suppliers: Supplier[]): Promise<void> {
  const { data: existing, error: e1 } = await supabase.from("suppliers").select("id");
  if (e1) throw e1;
  if (suppliers.length) {
    const { error } = await supabase.from("suppliers").upsert(suppliers.map(toRow));
    if (error) throw error;
  }
  const keep = new Set(suppliers.map((s) => s.id));
  const removed = (existing ?? []).map((r) => r.id).filter((id) => !keep.has(id));
  if (removed.length) {
    const { error } = await supabase.from("suppliers").delete().in("id", removed);
    if (error) throw error;
  }
}

export async function fetchProductCosts(): Promise<Record<string, ProductCost>> {
  try {
    const { getProductCostsServer } = await import("@/lib/suppliers-costs.functions");
    return (await getProductCostsServer()) as Record<string, ProductCost>;
  } catch {
    return {};
  }
}

export async function saveProductCosts(costs: Record<string, ProductCost>): Promise<void> {
  if (typeof window !== "undefined") {
    try {
      localStorage.removeItem(PRODUCT_COSTS_SETTING_KEY);
    } catch {
      /* ignore */
    }
  }

  const { saveProductCostsServer } = await import("@/lib/suppliers-costs.functions");
  await saveProductCostsServer({ data: costs });
}

export function useSuppliers() {
  const qc = useQueryClient();
  const query = useQuery({
    queryKey: ["admin", "suppliers"],
    queryFn: fetchSuppliers,
  });

  const mutation = useMutation({
    mutationFn: saveSuppliers,
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["admin", "suppliers"] });
    },
  });

  return {
    ...query,
    suppliers: query.data ?? [],
    saveSuppliers: mutation.mutateAsync,
    isSaving: mutation.isPending,
  };
}

export function useProductCosts() {
  const qc = useQueryClient();
  const query = useQuery({
    queryKey: ["admin", "product-costs"],
    queryFn: fetchProductCosts,
  });

  const mutation = useMutation({
    mutationFn: saveProductCosts,
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["admin", "product-costs"] });
      qc.invalidateQueries({ queryKey: ["admin", "profits"] });
    },
  });

  return {
    ...query,
    costs: query.data ?? {},
    saveProductCosts: mutation.mutateAsync,
    isSaving: mutation.isPending,
  };
}
