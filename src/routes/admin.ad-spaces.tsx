import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { LayoutGrid, Plus, Sliders, CheckCircle2, Monitor, Smartphone, Sparkles } from "lucide-react";
import { toast } from "sonner";

export const Route = createFileRoute("/admin/ad-spaces")({
  component: AdSpacesManagerPage,
});

function AdSpacesManagerPage() {
  const [spaces, setSpaces] = useState([
    { id: "1", name: "Main Hero Desktop", key: "hero_desktop", type: "Hero Slider", page: "الرئيسية", dims: "1920 × 600 px", ratio: "16:5", active: true },
    { id: "2", name: "Main Hero Mobile", key: "hero_mobile", type: "Hero Slider", page: "الرئيسية", dims: "800 × 1000 px", ratio: "4:5", active: true },
    { id: "3", name: "Large Horizontal Banner", key: "large_horizontal", type: "Horizontal Banner", page: "الرئيسية", dims: "1200 × 300 px", ratio: "4:1", active: true },
    { id: "4", name: "Medium Horizontal Promo", key: "medium_promo", type: "Horizontal Banner", page: "الأقسام والمنتجات", dims: "1200 × 200 px", ratio: "6:1", active: true },
    { id: "5", name: "Small Promotional Grid", key: "small_promo", type: "Grid Banner", page: "جميع الصفحات", dims: "600 × 300 px", ratio: "2:1", active: true },
    { id: "6", name: "Sidebar Banner", key: "sidebar_banner", type: "Vertical Banner", page: "صفحة المنتجات", dims: "300 × 600 px", ratio: "1:2", active: true },
  ]);

  const [newSpaceName, setNewSpaceName] = useState("");

  const handleAddSpace = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newSpaceName.trim()) return;
    setSpaces([
      ...spaces,
      {
        id: String(Date.now()),
        name: newSpaceName,
        key: newSpaceName.toLowerCase().replace(/\s+/g, "_"),
        type: "Custom Banner",
        page: "الرئيسية",
        dims: "1200 × 400 px",
        ratio: "3:1",
        active: true,
      },
    ]);
    setNewSpaceName("");
    toast.success("تمت إضافة المساحة الإعلانية بنجاح");
  };

  return (
    <div className="space-y-6 pb-12">
      <div className="flex flex-col gap-2 border-b border-border pb-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-black text-foreground">إدارة المساحات الإعلانية (Advertisement Space Manager)</h1>
          <p className="text-sm text-muted-foreground">تحديد أبعاد، أنواع، وأماكن ظهور البانرات والإعلانات في المتجر بدقة.</p>
        </div>
        <div className="flex items-center gap-2">
          <a
            href="/admin/visual-placement"
            className="flex items-center gap-2 rounded-xl gradient-gold px-4 py-2 text-xs font-bold text-primary-foreground shadow-soft transition hover:opacity-90"
          >
            <Sliders className="h-4 w-4" /> المحرر المرئي للبانرات
          </a>
        </div>
      </div>

      <div className="rounded-2xl border border-border bg-card p-5 shadow-soft space-y-4">
        <form onSubmit={handleAddSpace} className="flex flex-col gap-3 sm:flex-row sm:items-center">
          <input
            type="text"
            placeholder="اسم المساحة الإعلانية الجديدة (مثال: Top Header Banner)"
            value={newSpaceName}
            onChange={(e) => setNewSpaceName(e.target.value)}
            className="flex-1 rounded-xl border border-border bg-background px-3 py-2 text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-primary"
          />
          <button
            type="submit"
            className="flex items-center justify-center gap-2 rounded-xl border border-border bg-muted px-4 py-2.5 text-xs font-bold text-foreground transition hover:bg-muted/80"
          >
            <Plus className="h-4 w-4" /> إضافة مساحة جديدة
          </button>
        </form>
      </div>

      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
        {spaces.map((space) => (
          <div key={space.id} className="rounded-2xl border border-border bg-card p-5 shadow-soft space-y-3 flex flex-col justify-between">
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <span className="inline-flex items-center gap-1.5 rounded-lg bg-primary/10 px-2.5 py-1 text-[10px] font-extrabold text-primary">
                  {space.type}
                </span>
                <span className="text-xs font-mono font-bold text-muted-foreground">{space.key}</span>
              </div>
              <h3 className="text-base font-bold text-foreground">{space.name}</h3>
              <div className="text-xs text-muted-foreground space-y-1">
                <p>📍 المكان: {space.page}</p>
                <p>📐 الأبعاد: <strong className="text-foreground">{space.dims}</strong> (نسبة {space.ratio})</p>
              </div>
            </div>

            <div className="pt-3 border-t border-border flex items-center justify-between text-xs">
              <span className="inline-flex items-center gap-1 text-emerald-600 font-bold">
                <CheckCircle2 className="h-3.5 w-3.5" /> مفعلة
              </span>
              <button
                type="button"
                onClick={() => toast.success(`تم حفظ إعدادات ${space.name}`)}
                className="font-bold text-primary hover:underline"
              >
                تعديل الأبعاد
              </button>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
