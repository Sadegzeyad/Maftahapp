import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useCategories, type Category, type Product } from "@/lib/store";
import { saveOfflineBrands, getOfflineBrands } from "@/lib/offline-catalog";

export type Brand = {
  id: string;
  name: string;
  slug: string;
  image: string | null;
  description: string | null;
  is_active?: boolean;
  sort_order?: number;
};

export type ProductBrand = {
  id: string;
  name: string;
  slug: string;
  image: string | null;
  description?: string | null;
};

export async function fetchBrands(): Promise<Brand[]> {
  try {
    const { data, error } = await supabase
      .from("brands")
      .select("id, name, slug, image, description, is_active, sort_order")
      .eq("is_active", true)
      .order("sort_order", { ascending: true });
    if (error) throw error;
    const list = (data as Brand[] | null) ?? [];
    if (list.length > 0) saveOfflineBrands(list);
    return list;
  } catch (err) {
    console.warn("[Brands] fetchBrands failed, using offline cache:", err);
    const cached = getOfflineBrands();
    return cached.length > 0 ? cached : [];
  }
}

export const brandsQuery = {
  queryKey: ["brands"],
  queryFn: fetchBrands,
  staleTime: 60_000,
};

export function useBrands() {
  return useQuery(brandsQuery);
}

/** خريطة مجمعة واحدة (منتج ← أقسام الماركات) بدل استعلام لكل بطاقة. */
export function useBrandLinksMap(brandCategoryIds: string[]) {
  return useQuery({
    queryKey: ["brand-category-links", brandCategoryIds.slice().sort().join(",")],
    enabled: brandCategoryIds.length > 0,
    staleTime: 10 * 60_000,
    queryFn: async () => {
      const map = new Map<string, string[]>();
      const { data } = await supabase
        .from("product_categories")
        .select("product_id, category_id")
        .in("category_id", brandCategoryIds)
        .limit(10000);
      for (const r of (data ?? []) as { product_id: string; category_id: string }[]) {
        const list = map.get(r.product_id) ?? [];
        list.push(r.category_id);
        map.set(r.product_id, list);
      }
      return map;
    },
  });
}

/**
 * يحدد العلامة التجارية المرتبطة بالمنتج مع صورتها واسمها:
 * 1. من معرّف الماركة brand_id في جدول products (جدول brands أو categories من نوع brand)
 * 2. من جدول الربط product_categories للأقسام من نوع brand
 * 3. من قسم المنتج الأساسي إذا كان نوعه brand
 */
function sameBrand(a: { slug: string; name: string }, b: { slug: string; name: string }) {
  return a.slug === b.slug || a.name.trim().toLowerCase() === b.name.trim().toLowerCase();
}

export function useProductBrand(
  product: Product | null | undefined,
  directCategory?: Category | null,
): ProductBrand | null {
  const { data: categories = [] } = useCategories();
  const { data: brands = [] } = useBrands();
  const brandCategories = categories.filter((c) => c.kind === "brand");
  const { data: linksMap } = useBrandLinksMap(brandCategories.map((c) => c.id));
  const linkedCatIds = (product && linksMap?.get(product.id)) || [];

  if (!product) return null;

  // 1. فحص brand_id من جدول products
  if (product.brand_id) {
    // هل يطابق سجلاً في جدول brands؟
    const brandRow = brands.find((b) => b.id === product.brand_id);
    if (brandRow) {
      const matchingCat = brandCategories.find((c) => sameBrand(c, brandRow));
      return {
        id: brandRow.id,
        name: brandRow.name,
        slug: brandRow.slug,
        image: brandRow.image || matchingCat?.image || matchingCat?.cover_image || null,
        description: brandRow.description || matchingCat?.description || null,
      };
    }

    // هل يطابق قسماً من نوع brand؟
    const catBrand = brandCategories.find((c) => c.id === product.brand_id);
    if (catBrand) {
      const matchingBrand = brands.find((b) => sameBrand(b, catBrand));
      return {
        id: catBrand.id,
        name: catBrand.name,
        slug: catBrand.slug,
        image: catBrand.image || catBrand.cover_image || matchingBrand?.image || null,
        description: catBrand.description || matchingBrand?.description || null,
      };
    }
  }

  // 2. فحص جدول product_categories لأي قسم نوعه brand
  if (linkedCatIds.length > 0) {
    const linkedBrandCat = brandCategories.find((c) => linkedCatIds.includes(c.id));
    if (linkedBrandCat) {
      const matchingBrand = brands.find((b) => sameBrand(b, linkedBrandCat));
      return {
        id: linkedBrandCat.id,
        name: linkedBrandCat.name,
        slug: linkedBrandCat.slug,
        image: linkedBrandCat.image || linkedBrandCat.cover_image || matchingBrand?.image || null,
        description: linkedBrandCat.description || matchingBrand?.description || null,
      };
    }
  }

  // 3. فحص القسم المباشر للمنتج إذا كان من نوع brand
  const cat = directCategory ?? categories.find((c) => c.id === product.category_id);
  if (cat && cat.kind === "brand") {
    const matchingBrand = brands.find((b) => sameBrand(b, cat));
    return {
      id: cat.id,
      name: cat.name,
      slug: cat.slug,
      image: cat.image || cat.cover_image || matchingBrand?.image || null,
      description: cat.description || matchingBrand?.description || null,
    };
  }

  return null;
}
