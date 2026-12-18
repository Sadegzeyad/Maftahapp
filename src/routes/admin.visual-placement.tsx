import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { Sliders, Monitor, Smartphone, Upload, Eye, CheckCircle2, Move } from "lucide-react";
import { toast } from "sonner";

export const Route = createFileRoute("/admin/visual-placement")({
  component: VisualPlacementEditorPage,
});

function VisualPlacementEditorPage() {
  const [activeTab, setActiveTab] = useState<"desktop" | "mobile">("desktop");
  const [selectedSpace, setSelectedSpace] = useState<string>("hero_desktop");

  const spaces = [
    { id: "hero_desktop", name: "Main Hero Desktop (1920×600)", currentBanner: "عروض عيد الأم والجمال - خصم 30%", image: "https://images.unsplash.com/photo-1522337360788-8b13dee7a37e?auto=format&fit=crop&w=1200&q=80" },
    { id: "large_horizontal", name: "Large Horizontal Banner (1200×300)", currentBanner: "تشكيلة العطور الفرنسية الفاخرة", image: "https://images.unsplash.com/photo-1523293182086-7651a899d37f?auto=format&fit=crop&w=1200&q=80" },
    { id: "medium_promo", name: "Medium Horizontal Promo (1200×200)", currentBanner: "أجهزة تصفيف الشعر دايسون الأصلية", image: "https://images.unsplash.com/photo-1535585209827-a15fcdbc4c2d?auto=format&fit=crop&w=1200&q=80" },
  ];

  const current = spaces.find((s) => s.id === selectedSpace) ?? spaces[0];

  const handleUploadNewBanner = () => {
    toast.success(`تم رفع وتحديث البانر لـ ${current.name} بنجاح`);
  };

  return (
    <div className="space-y-6 pb-12">
      <div className="flex flex-col gap-2 border-b border-border pb-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-black text-foreground">المحرر المرئي للبانرات (Visual Banner Placement Editor)</h1>
          <p className="text-sm text-muted-foreground">معاينة وإدارة أماكن الإعلانات والبانرات بشكل مرئي تفاعلي مع إمكانية السحب والإفلات.</p>
        </div>
        <div className="flex items-center gap-2">
          <div className="flex rounded-xl border border-border bg-card p-1">
            <button
              type="button"
              onClick={() => setActiveTab("desktop")}
              className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold transition ${
                activeTab === "desktop" ? "gradient-gold text-primary-foreground shadow-soft" : "text-muted-foreground hover:text-foreground"
              }`}
            >
              <Monitor className="h-3.5 w-3.5" /> سطح المكتب
            </button>
            <button
              type="button"
              onClick={() => setActiveTab("mobile")}
              className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold transition ${
                activeTab === "mobile" ? "gradient-gold text-primary-foreground shadow-soft" : "text-muted-foreground hover:text-foreground"
              }`}
            >
              <Smartphone className="h-3.5 w-3.5" /> الجوال
            </button>
          </div>
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="lg:col-span-1 space-y-4">
          <div className="rounded-2xl border border-border bg-card p-5 shadow-soft space-y-3">
            <h2 className="text-base font-bold text-foreground">المساحات الإعلانية المتاحة</h2>
            <div className="space-y-2">
              {spaces.map((s) => (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => setSelectedSpace(s.id)}
                  className={`w-full text-right rounded-xl p-3 text-xs font-bold transition flex items-center justify-between border ${
                    selectedSpace === s.id
                      ? "border-primary bg-primary/10 text-primary"
                      : "border-border bg-background text-foreground hover:bg-muted/50"
                  }`}
                >
                  <span>{s.name}</span>
                  <Move className="h-3.5 w-3.5 opacity-60" />
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="lg:col-span-2 space-y-4">
          <div className="rounded-2xl border border-border bg-card p-5 shadow-soft space-y-4">
            <div className="flex items-center justify-between border-b border-border pb-3">
              <div>
                <h2 className="text-base font-bold text-foreground">معاينة المساحة: {current.name}</h2>
                <p className="text-xs text-muted-foreground">العرض الحالي: {current.currentBanner}</p>
              </div>
              <span className="inline-flex items-center gap-1 rounded-xl bg-emerald-500/10 px-3 py-1 text-xs font-bold text-emerald-600">
                <CheckCircle2 className="h-4 w-4" /> نشط في المتجر
              </span>
            </div>

            <div className="relative aspect-[16/6] overflow-hidden rounded-xl border border-border bg-muted">
              <img src={current.image} alt={current.currentBanner} className="h-full w-full object-cover" />
              <div className="absolute inset-0 bg-black/30 flex items-center justify-center">
                <span className="rounded-xl bg-card/90 px-4 py-2 text-xs font-extrabold text-foreground shadow-lg backdrop-blur-xs">
                  {current.currentBanner}
                </span>
              </div>
            </div>

            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between pt-2">
              <button
                type="button"
                onClick={handleUploadNewBanner}
                className="flex items-center justify-center gap-2 rounded-xl gradient-gold px-4 py-2.5 text-xs font-bold text-primary-foreground shadow-soft transition hover:opacity-90"
              >
                <Upload className="h-4 w-4" /> رفع واستبدال بانر جديد
              </button>
              <button
                type="button"
                onClick={() => toast.success("تم تحديث ترتيب المساحات بنجاح")}
                className="flex items-center justify-center gap-2 rounded-xl border border-border bg-muted px-4 py-2.5 text-xs font-bold text-foreground transition hover:bg-muted/80"
              >
                حفظ ترتيب العرض
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
