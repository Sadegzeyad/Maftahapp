import { SmartImage } from "@/components/SmartImage";
import { useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Search, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { createMetaWebsiteAd, searchMetaInterests } from "@/lib/meta/cloud.functions";
import { generateAdCopy } from "@/lib/meta/ads-tools.functions";
import { useProducts } from "@/lib/store";
import { resolvePublicMediaUrl } from "@/lib/media-url";
import { listAdDrafts, saveAdDraft, deleteAdDraft } from "@/lib/meta/ad-drafts";
import { showConfirm } from "@/components/admin/ConfirmModal";

const fieldClass =
  "w-full rounded-xl border border-input bg-background px-3 py-2 text-sm text-foreground outline-none transition focus:border-primary";

const empty = {
  id: undefined as string | undefined,
  name: "",
  product_id: null as string | null,
  daily_budget: 5,
  link_url: "https://ehabstore.com",
  image_url: "",
  message: "",
  headline: "",
};

const COUNTRY_OPTIONS = [
  { code: "YE", label: "اليمن" },
  { code: "SA", label: "السعودية" },
  { code: "AE", label: "الإمارات" },
  { code: "KW", label: "الكويت" },
] as const;

const toMetaImageUrl = (raw?: string | null) => (raw ? resolvePublicMediaUrl(raw) ?? raw : "");

export function MetaAdCreator() {
  const create = useServerFn(createMetaWebsiteAd);
  const gen = useServerFn(generateAdCopy);
  const searchInterestsFn = useServerFn(searchMetaInterests);
  const qc = useQueryClient();

  const { data: products = [] } = useProducts();
  const drafts = useQuery({ queryKey: ["ad-drafts"], queryFn: listAdDrafts });

  const [v, setV] = useState(empty);
  const [extra, setExtra] = useState<string[]>([]);
  const [destinationType, setDestinationType] = useState<"website" | "whatsapp">("website");
  const [whatsappNumber, setWhatsappNumber] = useState("");
  const [countries, setCountries] = useState<string[]>(["YE"]);
  const [interestQuery, setInterestQuery] = useState("");
  const [interestResults, setInterestResults] = useState<
    Array<{ id: string; name: string; audienceMax: number | null }>
  >([]);
  const [selectedInterests, setSelectedInterests] = useState<Array<{ id: string; name: string }>>(
    [],
  );

  const cardProducts = v.product_id
    ? [v.product_id, ...extra.filter((x) => x !== v.product_id)]
        .slice(0, 5)
        .map((id) => products.find((p) => p.id === id))
        .filter((p): p is NonNullable<typeof p> => Boolean(p?.images?.[0]))
    : [];

  const refresh = () => void qc.invalidateQueries({ queryKey: ["ad-drafts"] });
  const payload = (extraFields = {}) => ({
    ...v,
    image_url: v.image_url || null,
    link_url: v.link_url || null,
    status: "draft",
    ...extraFields,
  });

  const save = useMutation({
    mutationFn: () => saveAdDraft(payload()),
    onSuccess: (id) => {
      setV({ ...v, id });
      toast.success("حُفظت المسودة في الموقع");
      refresh();
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const interestSearch = useMutation({
    mutationFn: (q: string) => searchInterestsFn({ data: { query: q } }),
    onSuccess: (res) => setInterestResults(res),
    onError: (e: Error) => toast.error(e.message),
  });

  const meta = useMutation({
    mutationFn: async () => {
      const r = await create({
        data: {
          name: v.name,
          dailyBudget: v.daily_budget,
          link: v.link_url,
          imageUrl: toMetaImageUrl(v.image_url),
          message: v.message,
          headline: v.headline,
          confirmed: true,
          destinationType,
          ...(destinationType === "whatsapp" && whatsappNumber.trim()
            ? { whatsappNumber: whatsappNumber.trim() }
            : {}),
          countries: countries.length ? countries : ["YE"],
          ...(selectedInterests.length ? { interestIds: selectedInterests } : {}),
          ...(destinationType === "website" && cardProducts.length >= 2
            ? {
                cards: cardProducts.map((p) => ({
                  link: `https://ehabstore.com/product/${p.slug}`,
                  imageUrl: toMetaImageUrl(p.images![0]!),
                  name: p.name.slice(0, 40),
                  price: `${p.price}`,
                })),
              }
            : {}),
        },
      });
      const id = await saveAdDraft(
        payload({ status: "meta_paused", meta_campaign_id: r.campaignId, meta_ad_id: r.adId }),
      );
      setV({ ...v, id });
      return r;
    },
    onSuccess: () => {
      toast.success("أُنشئت الحملة في Meta بحالة متوقفة وحُفظت نسخة محلية");
      refresh();
      void qc.invalidateQueries({ queryKey: ["meta-cloud-status"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const copy = useMutation({
    mutationFn: () => gen({ data: { productId: v.product_id! } }),
    onSuccess: (c) =>
      setV((s) => ({ ...s, headline: c.headline.slice(0, 40), message: c.text.slice(0, 125) })),
    onError: (e: Error) => toast.error(e.message),
  });

  const del = useMutation({
    mutationFn: deleteAdDraft,
    onSuccess: () => {
      toast.success("حُذفت المسودة");
      refresh();
    },
  });

  const pick = (id: string) => {
    const p = products.find((x) => x.id === id);
    if (!p) return setV({ ...v, product_id: null });
    setV({
      ...v,
      product_id: p.id,
      name: v.name || `إعلان ${p.name}`.slice(0, 80),
      headline: p.name.slice(0, 40),
      link_url: `https://ehabstore.com/product/${p.slug}`,
      image_url: toMetaImageUrl(p.images?.[0]),
    });
  };

  const set =
    (k: "name" | "link_url" | "image_url" | "message" | "headline") =>
    (e: React.ChangeEvent<HTMLInputElement>) =>
      setV({ ...v, [k]: e.target.value });

  const busy = save.isPending || meta.isPending;

  return (
    <div className="mt-5 space-y-3 rounded-xl border border-border bg-muted/20 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-sm font-bold text-foreground">منشئ الإعلانات السريع (Meta PAUSED)</h3>
        <div className="flex rounded-lg border border-border bg-background p-0.5 text-xs">
          <button
            type="button"
            onClick={() => setDestinationType("website")}
            className={`rounded-md px-2.5 py-1 font-semibold transition ${
              destinationType === "website"
                ? "bg-primary text-primary-foreground"
                : "text-muted-foreground hover:text-foreground"
            }`}
          >
            مبيعات المتجر
          </button>
          <button
            type="button"
            onClick={() => setDestinationType("whatsapp")}
            className={`rounded-md px-2.5 py-1 font-semibold transition ${
              destinationType === "whatsapp"
                ? "bg-primary text-primary-foreground"
                : "text-muted-foreground hover:text-foreground"
            }`}
          >
            محادثة واتساب
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
        <select className={fieldClass} value={v.product_id ?? ""} onChange={(e) => pick(e.target.value)}>
          <option value="">اختر منتجاً لملء البيانات تلقائياً</option>
          {products.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </select>

        <input className={fieldClass} placeholder="اسم الحملة" value={v.name} onChange={set("name")} />
      </div>

      {destinationType === "whatsapp" && (
        <input
          className={fieldClass}
          dir="ltr"
          placeholder="رقم واتساب الأعمال (اختياري، مثال: 967770000000)"
          value={whatsappNumber}
          onChange={(e) => setWhatsappNumber(e.target.value)}
        />
      )}

      {destinationType === "website" && v.product_id && (
        <label className="block space-y-1 text-xs font-medium text-foreground">
          <span>كاروسيل: أضف حتى 4 منتجات أخرى (اختياري)</span>
          <select
            multiple
            className={`${fieldClass} h-24`}
            value={extra}
            onChange={(e) =>
              setExtra(Array.from(e.target.selectedOptions, (o) => o.value).slice(0, 4))
            }
          >
            {products
              .filter((p) => p.id !== v.product_id && p.images?.[0])
              .map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
          </select>
          <span className="text-[11px] text-muted-foreground">
            {cardProducts.length >= 2
              ? `إعلان كاروسيل بـ ${cardProducts.length} بطاقات`
              : "إعلان صورة واحدة"}
          </span>
        </label>
      )}

      <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
        <label className="block space-y-1 text-xs font-medium text-foreground">
          <span>الميزانية اليومية (1–10)</span>
          <input
            className={`${fieldClass} tabular-nums`}
            type="number"
            min={1}
            max={10}
            step={1}
            value={v.daily_budget}
            onChange={(e) =>
              setV({
                ...v,
                daily_budget: Math.min(10, Math.max(1, Math.round(Number(e.target.value) || 1))),
              })
            }
          />
        </label>

        <div className="space-y-1">
          <span className="block text-xs font-medium text-foreground">الدول المستهدفة</span>
          <div className="flex flex-wrap gap-1.5">
            {COUNTRY_OPTIONS.map((c) => {
              const active = countries.includes(c.code);
              return (
                <button
                  key={c.code}
                  type="button"
                  onClick={() =>
                    setCountries((prev) =>
                      active
                        ? prev.length > 1
                          ? prev.filter((x) => x !== c.code)
                          : prev
                        : [...prev, c.code],
                    )
                  }
                  className={`rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition ${
                    active
                      ? "border-primary bg-primary text-primary-foreground"
                      : "border-border bg-background text-foreground hover:bg-muted"
                  }`}
                >
                  {c.label}
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Live Meta Interest Search */}
      <div className="space-y-2">
        <span className="block text-xs font-medium text-foreground">
          اهتمامات Meta الحقيقية (اختياري — يُربط بمعرّفات Graph API)
        </span>
        <div className="flex gap-2">
          <input
            className={fieldClass}
            placeholder="ابحث في اهتمامات Meta (مثال: Cosmetics أو عناية بالبشرة)"
            value={interestQuery}
            onChange={(e) => setInterestQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && interestQuery.trim().length >= 2) {
                e.preventDefault();
                interestSearch.mutate(interestQuery.trim());
              }
            }}
          />
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={interestSearch.isPending || interestQuery.trim().length < 2}
            onClick={() => interestSearch.mutate(interestQuery.trim())}
          >
            <Search className="h-3.5 w-3.5" />
            بحث
          </Button>
        </div>

        {interestResults.length > 0 && (
          <div className="flex max-h-28 flex-wrap gap-1.5 overflow-y-auto rounded-lg border border-border bg-background p-2">
            {interestResults.map((item) => {
              const picked = selectedInterests.some((s) => s.id === item.id);
              return (
                <button
                  key={item.id}
                  type="button"
                  disabled={picked}
                  onClick={() =>
                    setSelectedInterests((prev) =>
                      prev.some((x) => x.id === item.id)
                        ? prev
                        : [...prev, { id: item.id, name: item.name }],
                    )
                  }
                  className="rounded-md border border-border bg-muted/40 px-2 py-1 text-[11px] font-medium text-foreground hover:border-primary disabled:opacity-40"
                >
                  + {item.name}
                </button>
              );
            })}
          </div>
        )}

        {selectedInterests.length > 0 && (
          <div className="flex flex-wrap gap-1.5">
            {selectedInterests.map((item) => (
              <span
                key={item.id}
                className="inline-flex items-center gap-1 rounded-md bg-primary/10 px-2 py-0.5 text-xs font-medium text-primary"
              >
                {item.name}
                <button
                  type="button"
                  aria-label={`إزالة ${item.name}`}
                  onClick={() =>
                    setSelectedInterests((prev) => prev.filter((x) => x.id !== item.id))
                  }
                >
                  <X className="h-3 w-3" />
                </button>
              </span>
            ))}
          </div>
        )}
      </div>

      <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
        <input
          className={fieldClass}
          dir="ltr"
          placeholder="رابط الصفحة https://"
          value={v.link_url}
          onChange={set("link_url")}
        />
        <input
          className={fieldClass}
          dir="ltr"
          placeholder="رابط الصورة https://"
          value={v.image_url}
          onChange={set("image_url")}
        />
      </div>

      {v.image_url && (
        <div className="h-20 w-20 overflow-hidden rounded-xl border border-border">
          {v.image_url.startsWith("https://") ? (
            <img src={v.image_url} alt="" className="h-full w-full object-cover" />
          ) : (
            <SmartImage paths={[v.image_url]} size="card" alt="صورة الإعلان" />
          )}
        </div>
      )}

      <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
        <input
          className={fieldClass}
          maxLength={40}
          placeholder="العنوان (حتى 40 حرفاً)"
          value={v.headline}
          onChange={set("headline")}
        />
        <input
          className={fieldClass}
          maxLength={125}
          placeholder="النص الأساسي (حتى 125 حرفاً)"
          value={v.message}
          onChange={set("message")}
        />
      </div>

      <div className="flex flex-wrap gap-2">
        <Button
          size="sm"
          variant="outline"
          disabled={!v.product_id || copy.isPending}
          onClick={() => copy.mutate()}
        >
          {copy.isPending ? "جارٍ التوليد…" : "توليد النص بالذكاء الاصطناعي"}
        </Button>
        <Button size="sm" variant="secondary" disabled={busy} onClick={() => save.mutate()}>
          حفظ كمسودة
        </Button>
        <Button
          size="sm"
          disabled={busy}
          onClick={async () => {
            const ok = await showConfirm({
              title: "إنشاء حملة في Meta",
              message: `إنشاء «${v.name}» في Meta بميزانية ${v.daily_budget} يومياً؟ ستُنشأ متوقفة (PAUSED) مع تنظيف تلقائي عند أي خطأ.`,
              confirmText: "إنشاء",
            });
            if (ok) meta.mutate();
          }}
        >
          {meta.isPending ? "جارٍ الإنشاء…" : "إنشاء في Meta (متوقف)"}
        </Button>
        {v.id && (
          <Button size="sm" variant="ghost" onClick={() => setV(empty)}>
            مسودة جديدة
          </Button>
        )}
      </div>

      {meta.data && (
        <div className="flex flex-wrap gap-4 text-xs">
          <a
            className="text-primary underline"
            href={meta.data.managerUrl}
            target="_blank"
            rel="noreferrer"
          >
            فتح الحملة في مدير الإعلانات
          </a>
          {meta.data.previewUrl && (
            <a
              className="text-primary underline"
              href={meta.data.previewUrl}
              target="_blank"
              rel="noreferrer"
            >
              معاينة الإعلان
            </a>
          )}
        </div>
      )}

      <div className="border-t border-border pt-3">
        <h4 className="mb-2 text-xs font-bold text-foreground">المسودات المحفوظة</h4>
        {drafts.error && <p className="text-xs text-destructive">{(drafts.error as Error).message}</p>}
        {drafts.data?.length === 0 && (
          <p className="text-xs text-muted-foreground">لا توجد مسودات بعد.</p>
        )}
        <ul className="space-y-1.5">
          {drafts.data?.map((d) => (
            <li
              key={d.id}
              className="flex items-center justify-between gap-2 rounded-lg border border-border bg-background px-3 py-2 text-xs"
            >
              <button
                type="button"
                className="flex-1 text-start font-medium text-foreground hover:text-primary"
                onClick={() =>
                  setV({
                    id: d.id,
                    name: d.name,
                    product_id: d.product_id,
                    daily_budget: d.daily_budget,
                    link_url: d.link_url ?? "",
                    image_url: d.image_url ?? "",
                    message: d.message,
                    headline: d.headline,
                  })
                }
              >
                {d.name} · <span className="tabular-nums">{d.daily_budget}$</span> ·{" "}
                <span className="text-muted-foreground">
                  {d.status === "meta_paused" ? "في Meta (متوقف)" : "مسودة"}
                </span>
              </button>
              <Button
                size="sm"
                variant="ghost"
                onClick={async () => {
                  const ok = await showConfirm({
                    title: "حذف المسودة",
                    message: "هل أنت متأكد من حذف هذه المسودة؟",
                    confirmText: "حذف",
                    isDanger: true,
                  });
                  if (ok) del.mutate(d.id);
                }}
              >
                حذف
              </Button>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
