import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { ArrowUpDown, GripVertical, CheckCircle2, Pin } from "lucide-react";
import { toast } from "sonner";

export const Route = createFileRoute("/admin/product-sorting")({
  component: ProductSortingPage,
});

function ProductSortingPage() {
  const [defaultSort, setDefaultSort] = useState("bestseller");
  const [products, setProducts] = useState([
    { id: "1", name: "سيروم النياسيناميد 10% من ذا اورديناري", category: "العناية بالبشرة", pinned: true },
    { id: "2", name: "عطر ديور سوفاج أو دو بارفان للرجال", category: "العطور", pinned: true },
    { id: "3", name: "جهاز تصفيف الشعر دايسون إيربورو", category: "أجهزة التجميل", pinned: false },
    { id: "4", name: "أحمر الشفاه المخملي روج ديور - 999", category: "المكياج", pinned: false },
  ]);

  const handleSaveSorting = () => {
    toast.success("تم حفظ قواعد وترتيب المنتجات بنجاح وتطبيقها في واجهة المتجر");
  };

  return (
    <div className="space-y-6 pb-12">
      <div className="flex flex-col gap-2 border-b border-border pb-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-black text-foreground">إدارة وترتيب المنتجات (Product Sorting & Merchandising)</h1>
          <p className="text-sm text-muted-foreground">تثبيت المنتجات المميزة، التحكم بطريقة العرض التلقائي، وترتيب الأقسام والماركات.</p>
        </div>
        <button
          type="button"
          onClick={handleSaveSorting}
          className="flex items-center gap-2 rounded-xl gradient-gold px-4 py-2 text-xs font-bold text-primary-foreground shadow-soft transition hover:opacity-90"
        >
          <CheckCircle2 className="h-4 w-4" /> حفظ الترتيب
        </button>
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="lg:col-span-1 space-y-4">
          <div className="rounded-2xl border border-border bg-card p-5 shadow-soft space-y-3">
            <h2 className="text-base font-bold text-foreground">الترتيب الافتراضي للمتجر</h2>
            <div className="space-y-2">
              <label className="text-xs font-bold text-muted-foreground">طريقة الفرز العامة</label>
              <select
                value={defaultSort}
                onChange={(e) => setDefaultSort(e.target.value)}
                className="w-full rounded-xl border border-border bg-background px-3 py-2 text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-primary"
              >
                <option value="bestseller">الأكثر مبيعاً والأعلى طلباً</option>
                <option value="newest">الوصول حديثاً (الأحدث أولاً)</option>
                <option value="price_low">السعر: من الأقل للأعلى</option>
                <option value="price_high">السعر: من الأعلى للأقل</option>
                <option value="rating">الأعلى تقييماً</option>
              </select>
            </div>
          </div>
        </div>

        <div className="lg:col-span-2 space-y-4">
          <div className="rounded-2xl border border-border bg-card p-5 shadow-soft space-y-4">
            <h2 className="text-base font-bold text-foreground">تثبيت المنتجات في واجهة المتجر (Featured Pinning)</h2>
            <p className="text-xs text-muted-foreground">المنتجات المثبتة تظهر دائماً في صدارة الأقسام والصفحة الرئيسية.</p>

            <div className="space-y-2">
              {products.map((p, idx) => (
                <div key={p.id} className="flex items-center justify-between rounded-xl border border-border bg-background p-3">
                  <div className="flex items-center gap-3">
                    <GripVertical className="h-4 w-4 text-muted-foreground cursor-grab" />
                    <div>
                      <h4 className="text-xs font-bold text-foreground">{p.name}</h4>
                      <span className="text-[10px] text-muted-foreground">{p.category}</span>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      const updated = [...products];
                      updated[idx].pinned = !updated[idx].pinned;
                      setProducts(updated);
                      toast.success(updated[idx].pinned ? "تم تثبيت المنتج في الصدارة" : "تم إلغاء التثبيت");
                    }}
                    className={`flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-bold transition ${
                      p.pinned ? "bg-primary/10 text-primary" : "bg-muted text-muted-foreground hover:text-foreground"
                    }`}
                  >
                    <Pin className="h-3.5 w-3.5" /> {p.pinned ? "مثبت" : "تثبيت"}
                  </button>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
