import { useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { useSettings } from "@/lib/store";
import { normalizeWatermark, type WatermarkConfig } from "@/lib/watermark";
import { WatermarkLayer } from "@/components/Watermark";
import { Button } from "@/components/ui/button";
import { SmartImage } from "@/components/SmartImage";
import { validateWatermarkPng } from "@/lib/watermark-upload";
import { Save, Upload, X } from "lucide-react";

export function WatermarkSettings() {
  const { data } = useSettings();
  const qc = useQueryClient();
  const s = data;
  const { data: preview } = useQuery({
    queryKey: ["watermark-preview-product"],
    queryFn: async () => {
      const { data, error } = await supabase.from("products").select("name,images").eq("status", true).limit(1).maybeSingle();
      if (error) throw error;
      return data;
    },
    staleTime: 600_000,
  });
  const [c, setC] = useState<WatermarkConfig>(normalizeWatermark(s?.watermark));
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  useEffect(() => setC(normalizeWatermark(s?.watermark)), [s?.watermark]);

  const set = <K extends keyof WatermarkConfig>(k: K, v: WatermarkConfig[K]) => setC((p) => ({ ...p, [k]: v }));

  const upload = async (file: File) => {
    if (uploading) return;
    setUploading(true);
    try {
      validateWatermarkPng(new Uint8Array(await file.arrayBuffer()));
      const bitmap = await createImageBitmap(file);
      bitmap.close();
      const dataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result));
        reader.onerror = () => reject(new Error("تعذر قراءة ملف الشعار"));
        reader.readAsDataURL(file);
      });
      const { uploadStoreMedia } = await import("@/lib/media-upload.functions");
      const res = await uploadStoreMedia({ data: { folder: "watermarks", dataUrl } });
      set("logo", res.path);
      toast.success("تم رفع الشعار في المخزنين العام والاحتياطي؛ احفظ الإعدادات لاعتماده");
    } catch (e) { toast.error(e instanceof Error ? e.message : "تعذر رفع الشعار"); }
    finally { setUploading(false); }
  };

  const save = async () => {
    if (!s?.id || saving) return;
    setSaving(true);
    try {
      const normalized = normalizeWatermark(c);
      const { data: saved, error } = await supabase.from("store_settings")
        .update({ watermark: normalized }).eq("id", s.id).select("watermark").single();
      if (error || !saved) throw error ?? new Error("No settings saved");
      qc.setQueryData(["settings"], { ...s, watermark: saved.watermark });
      await qc.invalidateQueries({ queryKey: ["settings"] });
      toast.success("تم حفظ العلامة المائية");
    } catch {
      toast.error("تعذر حفظ العلامة المائية، حاول مجدداً");
    } finally {
      setSaving(false);
    }
  };

  return (
    <section className="border-t border-border py-5" aria-label="إعدادات العلامة المائية">
      <h2 className="text-lg font-extrabold">العلامة المائية على الصور</h2>
      <div className="mt-4 grid gap-5 md:grid-cols-2">
        <div className="space-y-4">
          <label className="flex items-center justify-between gap-3 text-sm font-bold">
            تفعيل العلامة المائية
            <input type="checkbox" className="h-5 w-5" checked={c.enabled} onChange={(e) => set("enabled", e.target.checked)} />
          </label>
          <div>
            <p className="mb-1.5 text-xs font-bold text-muted-foreground">نوع العلامة</p>
            <div className="flex gap-2">
              <Button type="button" size="sm" variant={c.type === "text" ? "default" : "outline"} aria-pressed={c.type === "text"} onClick={() => set("type", "text")}>نص</Button>
              <Button type="button" size="sm" variant={c.type === "logo" ? "default" : "outline"} aria-pressed={c.type === "logo"} onClick={() => set("type", "logo")}>شعار</Button>
              <Button type="button" size="sm" variant={c.type === "both" ? "default" : "outline"} aria-pressed={c.type === "both"} onClick={() => set("type", "both")}>نص وشعار</Button>
            </div>
            {c.type !== "logo" && (
              <input aria-label="نص العلامة المائية" value={c.text} maxLength={40} onChange={(e) => set("text", e.target.value)}
                className="mt-2 w-full rounded-2xl border border-border bg-background px-4 py-2.5 text-sm outline-none focus:border-primary" />
            )}
          </div>
          <div>
            <p className="mb-1.5 text-xs font-bold text-muted-foreground">الشفافية: {c.opacity}%</p>
            <input aria-label="شفافية العلامة المائية" type="range" min={10} max={70} value={c.opacity} onChange={(e) => set("opacity", Number(e.target.value))} className="w-full" />
          </div>
          <label className="block text-xs font-bold">الحجم: {c.size}%
            <input aria-label="حجم العلامة المائية" type="range" min={10} max={100} value={c.size} onChange={(e) => set("size", Number(e.target.value))} className="mt-2 w-full" />
          </label>
          {c.type === "both" && <label className="block text-xs font-bold">ترتيب النص والشعار
            <select aria-label="ترتيب العلامة" value={c.layout} onChange={(e) => set("layout", e.target.value as WatermarkConfig["layout"])} className="mt-2 w-full rounded-lg border border-border bg-background p-2">
              <option value="logo-top">الشعار في الوسط والنص أسفله</option><option value="text-top">النص فوق الشعار</option><option value="side">بجانب بعضهما</option>
            </select>
          </label>}
          {c.type !== "text" && <div className="space-y-2">
            <label className="flex items-center gap-2 text-xs font-bold"><Upload className="h-4 w-4" />شعار PNG مخصص
              <input aria-label="رفع شعار PNG" type="file" accept="image/png" disabled={uploading || saving} onChange={(e) => { const file = e.target.files?.[0]; if (file) void upload(file); e.target.value = ""; }} className="min-w-0 flex-1 text-xs" />
            </label>
            {uploading && <p className="text-xs text-muted-foreground">جارٍ رفع الشعار...</p>}
            {c.logo && <Button type="button" variant="outline" size="sm" onClick={() => set("logo", "")}><X />إزالة الشعار المخصص</Button>}
          </div>}
          {c.type !== "logo" && <fieldset><legend className="mb-2 text-xs font-bold">لون النص</legend><div className="flex gap-2">
            {(["light", "dark", "primary", "gold"] as const).map((color) => <Button key={color} type="button" size="icon" variant={c.color === color ? "default" : "outline"} aria-label={`لون النص ${color}`} title={({ light: "أبيض", dark: "أسود", primary: "لون المتجر", gold: "ذهبي" })[color]} aria-pressed={c.color === color} onClick={() => set("color", color)}><span className={`h-5 w-5 rounded-full border border-border watermark-swatch-${color}`} /></Button>)}
          </div></fieldset>}
          <label className="flex items-center justify-between gap-3 text-sm font-bold">نمط قطري متكرر<input type="checkbox" aria-label="نمط قطري متكرر" checked={c.pattern} onChange={(e) => set("pattern", e.target.checked)} /></label>
          <div>
            <p className="mb-1.5 text-xs font-bold text-muted-foreground">الموضع</p>
            <div className="flex flex-wrap gap-2">
              <Button type="button" size="sm" variant={c.position === "bottom-right" ? "default" : "outline"} aria-pressed={c.position === "bottom-right"} onClick={() => set("position", "bottom-right")}>أسفل اليمين</Button>
              <Button type="button" size="sm" variant={c.position === "bottom-left" ? "default" : "outline"} aria-pressed={c.position === "bottom-left"} onClick={() => set("position", "bottom-left")}>أسفل اليسار</Button>
              <Button type="button" size="sm" variant={c.position === "center" ? "default" : "outline"} aria-pressed={c.position === "center"} onClick={() => set("position", "center")}>المنتصف</Button>
            </div>
          </div>
          <div>
            <p className="mb-1.5 text-xs font-bold text-muted-foreground">مكان الظهور</p>
            <div className="flex flex-wrap gap-2">
              <Button type="button" size="sm" variant={c.scope === "product" ? "default" : "outline"} aria-pressed={c.scope === "product"} onClick={() => set("scope", "product")}>صفحة المنتج فقط</Button>
              <Button type="button" size="sm" variant={c.scope === "all" ? "default" : "outline"} aria-pressed={c.scope === "all"} onClick={() => set("scope", "all")}>صفحة المنتج والبطاقات</Button>
            </div>
          </div>
          <Button type="button" disabled={saving || uploading || !s?.id} onClick={() => void save()} className="w-full">
            <Save />{saving ? "جارٍ الحفظ..." : "حفظ العلامة المائية"}
          </Button>
        </div>
        <div>
          <p className="mb-1.5 text-xs font-bold text-muted-foreground">معاينة فورية</p>
          <div className="relative aspect-[4/5] overflow-hidden rounded-lg bg-muted" data-watermark-preview>
            <SmartImage paths={preview?.images ?? []} alt={preview?.name ?? "معاينة صورة المنتج"} size="detail" className="h-full w-full object-cover" />
            {c.enabled && <WatermarkLayer config={c} />}
          </div>
        </div>
      </div>
    </section>
  );
}
