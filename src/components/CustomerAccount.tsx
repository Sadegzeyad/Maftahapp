import { useEffect, useRef, useState } from "react";
import { Link } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import {
  AlertCircle,
  ArrowLeft,
  Camera,
  Loader2,
  MapPin,
  Plus,
  Save,
  ShieldCheck,
  ShoppingBag,
  Trash2,
  Truck,
  UserRound,
} from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { SmartImage } from "@/components/SmartImage";
import { fallbackFor } from "@/lib/images";
import { YEMEN_GOVERNORATES, districtsFor } from "@/lib/yemen";
import { myOrders, uploadAvatar } from "@/lib/account.functions";
import { compressToDataUrl } from "@/lib/image-compress";
import { LocationPicker } from "@/components/LocationPicker";
import { useCustomerProfile, useSessionUser, type SavedAddress } from "@/lib/account";
import { ReferralCard } from "@/components/ReferralCard";
import { ChangeEmailCard } from "@/components/ChangeEmailCard";
import { PhoneCountryInput } from "@/components/PhoneCountryInput";
import {
  areSamePhone,
  detectPhoneCountry,
  validateYemenSaudiPhone,
  type PhoneCountryCode,
} from "@/lib/phone-country";
import { getOrderStatusMeta } from "@/lib/order-status";

const inputCls =
  "mt-1.5 w-full rounded-2xl border border-border bg-background px-3.5 py-2.5 text-sm font-medium text-foreground outline-none transition-colors focus:border-primary focus-visible:ring-2 focus-visible:ring-primary/20";

type AccountTab = "profile" | "addresses" | "orders" | "security";

/** لوحة إدارة حساب العميل المبوبة: الملف الشخصي، العناوين المحفوظة، الطلبات، والإحالة والأمان. */
export function CustomerAccount({ email }: { email?: string | null | undefined }) {
  const qc = useQueryClient();
  const { userId, loading } = useSessionUser();
  const { data: profile } = useCustomerProfile(userId);
  const fetchOrders = useServerFn(myOrders);
  const sendAvatar = useServerFn(uploadAvatar);
  const fileRef = useRef<HTMLInputElement>(null);

  const [activeTab, setActiveTab] = useState<AccountTab>("profile");
  const [busy, setBusy] = useState(false);
  const [uploadingAvatar, setUploadingAvatar] = useState(false);
  const [phoneCountry, setPhoneCountry] = useState<PhoneCountryCode>("YE");
  const [phoneError, setPhoneError] = useState<string | undefined>(undefined);

  const [form, setForm] = useState({
    full_name: "",
    phone: "",
    governorate: "",
    district: "",
    address: "",
    avatar_url: "",
  });
  const [coords, setCoords] = useState<{ latitude: number | null; longitude: number | null }>({
    latitude: null,
    longitude: null,
  });
  const [addresses, setAddresses] = useState<SavedAddress[]>([]);

  useEffect(() => {
    if (!profile) return;
    const savedPhone = profile.phone ?? "";
    if (savedPhone) setPhoneCountry(detectPhoneCountry(savedPhone, "YE"));
    setForm({
      full_name: profile.full_name ?? "",
      phone: savedPhone,
      governorate: profile.governorate ?? "",
      district: profile.district ?? "",
      address: profile.address ?? "",
      avatar_url: profile.avatar_url ?? "",
    });
    setAddresses(profile.addresses ?? []);
    setCoords({ latitude: profile.latitude ?? null, longitude: profile.longitude ?? null });
  }, [profile]);

  const { data: orders = [], isLoading: ordersLoading } = useQuery({
    queryKey: ["my-orders", userId],
    enabled: !!userId,
    queryFn: () => fetchOrders({ data: {} as never }),
  });

  if (loading || !userId) return null;

  const phoneChanged =
    Boolean(profile?.phone?.trim()) &&
    Boolean(form.phone.trim()) &&
    !areSamePhone(profile?.phone, form.phone);

  const saveProfile = async (nextAddresses?: SavedAddress[]) => {
    setPhoneError(undefined);

    let normalizedPhone = form.phone.trim();
    if (normalizedPhone) {
      const checked = validateYemenSaudiPhone(normalizedPhone, phoneCountry);
      if (!checked.ok) {
        setPhoneError(checked.error);
        setActiveTab("profile");
        toast.error(checked.error);
        return;
      }
      normalizedPhone = checked.e164;
    }

    setBusy(true);
    const { error } = await supabase.from("profiles").upsert({
      id: userId,
      ...form,
      phone: normalizedPhone,
      addresses: nextAddresses ?? addresses,
      latitude: coords.latitude,
      longitude: coords.longitude,
    } as never);
    setBusy(false);

    if (error) {
      toast.error(error.message);
      return;
    }

    setForm((prev) => ({ ...prev, phone: normalizedPhone }));
    toast.success("تم حفظ بيانات حسابك بنجاح");
    await qc.invalidateQueries({ queryKey: ["profile", userId] });
    await qc.invalidateQueries({ queryKey: ["loyalty-points"] });
  };

  const pickAvatar = async (file: File) => {
    setUploadingAvatar(true);
    try {
      const dataUrl = await compressToDataUrl(file, { maxSize: 512, quality: 0.8 });
      const res = await sendAvatar({ data: { dataUrl } });
      setForm((f) => ({ ...f, avatar_url: res.path }));
      const { error } = await supabase
        .from("profiles")
        .upsert({ id: userId, avatar_url: res.path } as never);
      if (error) throw error;
      toast.success("تم تحديث الصورة الشخصية");
      await qc.invalidateQueries({ queryKey: ["profile", userId] });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "تعذّر رفع الصورة");
    } finally {
      setUploadingAvatar(false);
    }
  };

  const addAddress = () => {
    setAddresses((list) => [
      ...list,
      {
        id: crypto.randomUUID(),
        label: list.length === 0 ? "المنزل" : "عنوان جديد",
        city: form.governorate || "أمانة العاصمة (صنعاء)",
        district: form.district,
        address: form.address,
        is_default: list.length === 0,
      },
    ]);
  };

  const patchAddress = (id: string, patch: Partial<SavedAddress>) =>
    setAddresses((list) => list.map((a) => (a.id === id ? { ...a, ...patch } : a)));

  const tabs: { id: AccountTab; label: string; icon: typeof UserRound; count?: number }[] = [
    { id: "profile", label: "البيانات الشخصية", icon: UserRound },
    { id: "addresses", label: "العناوين المحفوظة", icon: MapPin, count: addresses.length },
    { id: "orders", label: "طلباتي الأخيرة", icon: ShoppingBag, count: orders.length },
    { id: "security", label: "الإحالة والأمان", icon: ShieldCheck },
  ];

  return (
    <section className="rounded-3xl border border-border/90 bg-card shadow-soft">
      {/* شريط التبويبات */}
      <div
        role="tablist"
        aria-label="أقسام إدارة الحساب"
        className="flex gap-1.5 overflow-x-auto border-b border-border/75 p-3 sm:p-4"
      >
        {tabs.map((tab) => {
          const active = activeTab === tab.id;
          const Icon = tab.icon;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setActiveTab(tab.id)}
              className={`inline-flex shrink-0 items-center gap-2 rounded-2xl px-3.5 py-2.5 text-xs font-extrabold transition-colors sm:px-4 ${
                active
                  ? "bg-primary/10 text-primary ring-1 ring-primary/25"
                  : "text-muted-foreground hover:bg-secondary/60 hover:text-foreground"
              }`}
            >
              <Icon className="h-4 w-4" />
              <span>{tab.label}</span>
              {typeof tab.count === "number" && tab.count > 0 && (
                <span className="tabular-nums opacity-75">({tab.count})</span>
              )}
            </button>
          );
        })}
      </div>

      <div className="p-5 sm:p-6">
        {/* التبويب 1: البيانات الشخصية */}
        {activeTab === "profile" && (
          <div className="space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-border/75 bg-secondary/30 p-3.5">
              <div className="flex items-center gap-3">
                {form.avatar_url ? (
                  <SmartImage
                    paths={[form.avatar_url]}
                    fallback={fallbackFor("avatar")}
                    alt="صورة الحساب"
                    className="h-12 w-12 rounded-xl object-cover"
                  />
                ) : (
                  <span className="flex h-12 w-12 items-center justify-center rounded-xl bg-secondary text-primary">
                    <UserRound className="h-6 w-6" />
                  </span>
                )}
                <div>
                  <p className="text-xs font-extrabold text-foreground">الصورة الشخصية</p>
                  <p className="text-[11px] text-muted-foreground">
                    تظهر في حسابك ويمكن تغييرها في أي وقت
                  </p>
                </div>
              </div>

              <div>
                <button
                  type="button"
                  disabled={uploadingAvatar}
                  onClick={() => fileRef.current?.click()}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-border bg-card px-3.5 py-2 text-xs font-bold text-foreground transition-colors hover:border-primary/50 hover:text-primary disabled:opacity-50"
                >
                  {uploadingAvatar ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Camera className="h-3.5 w-3.5 text-primary" />
                  )}
                  <span>{uploadingAvatar ? "جارٍ الرفع..." : "تغيير الصورة"}</span>
                </button>
                <input
                  ref={fileRef}
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) void pickAvatar(f);
                  }}
                />
              </div>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <label className="block text-xs font-bold text-foreground">
                الاسم الكامل
                <input
                  value={form.full_name}
                  placeholder="أدخل اسمك الكامل"
                  onChange={(e) => setForm({ ...form, full_name: e.target.value })}
                  className={inputCls}
                />
              </label>

              <PhoneCountryInput
                label="رقم الجوال (اليمن أو السعودية)"
                value={form.phone}
                defaultCountry={phoneCountry}
                error={phoneError}
                onChange={(nextVal, nextCountry) => {
                  setPhoneCountry(nextCountry);
                  setForm((prev) => ({ ...prev, phone: nextVal }));
                  if (phoneError) setPhoneError(undefined);
                }}
              />

              <label className="block text-xs font-bold text-foreground">
                المحافظة الافتراضية
                <select
                  value={form.governorate}
                  onChange={(e) => setForm({ ...form, governorate: e.target.value, district: "" })}
                  className={inputCls}
                >
                  <option value="">اختر المحافظة</option>
                  {YEMEN_GOVERNORATES.map((g) => (
                    <option key={g} value={g}>
                      {g}
                    </option>
                  ))}
                </select>
              </label>

              <label className="block text-xs font-bold text-foreground">
                المديرية / المنطقة
                <input
                  list="acc-districts"
                  value={form.district}
                  placeholder="اختر أو اكتب المديرية"
                  onChange={(e) => setForm({ ...form, district: e.target.value })}
                  className={inputCls}
                />
                <datalist id="acc-districts">
                  {districtsFor(form.governorate).map((d) => (
                    <option key={d} value={d} />
                  ))}
                </datalist>
              </label>

              <label className="block text-xs font-bold text-foreground sm:col-span-2">
                العنوان التفصيلي (الحي، الشارع، أقرب معلم)
                <input
                  value={form.address}
                  placeholder="مثال: شارع الستين - حي الزهور"
                  onChange={(e) => setForm({ ...form, address: e.target.value })}
                  className={inputCls}
                />
              </label>
            </div>

            <div>
              <p className="mb-1.5 text-xs font-bold text-foreground">
                موقعك على الخريطة (اختياري)
              </p>
              <LocationPicker
                latitude={coords.latitude}
                longitude={coords.longitude}
                governorate={form.governorate}
                onPick={(loc) => {
                  setCoords({ latitude: loc.latitude, longitude: loc.longitude });
                  setForm((f) => ({
                    ...f,
                    governorate: loc.city || f.governorate,
                    district: loc.district || f.district,
                    address: loc.address || f.address,
                  }));
                }}
              />
            </div>

            {phoneChanged && (
              <div
                role="alert"
                className="flex items-start gap-2.5 rounded-2xl border border-amber-500/30 bg-amber-500/10 px-3.5 py-2.5 text-xs text-amber-900 dark:text-amber-200"
              >
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                <p className="font-bold">
                  تنبيه: نقاط الولاء مرتبطة برقم الجوال. تغيير الرقم إلى رقم مختلف يبدأ رصيد نقاط
                  جديداً ولا ينقل النقاط تلقائياً.
                </p>
              </div>
            )}

            <button
              type="button"
              onClick={() => void saveProfile()}
              disabled={busy}
              className="inline-flex items-center gap-2 rounded-2xl gradient-gold px-6 py-3 text-xs font-extrabold text-primary-foreground shadow-soft transition-all hover:opacity-95 active:scale-[0.98] disabled:opacity-60 sm:text-sm"
            >
              {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
              <span>{busy ? "جارٍ الحفظ..." : "حفظ البيانات"}</span>
            </button>
          </div>
        )}

        {/* التبويب 2: العناوين المحفوظة */}
        {activeTab === "addresses" && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-sm font-extrabold text-foreground">العناوين المحفوظة</h2>
                <p className="text-xs text-muted-foreground">
                  تظهر تلقائياً في صفحة إتمام الطلب للاختيار السريع بضغطة واحدة
                </p>
              </div>
              <button
                type="button"
                onClick={addAddress}
                className="inline-flex items-center gap-1.5 rounded-xl bg-secondary px-3.5 py-2 text-xs font-extrabold text-primary transition-colors hover:bg-secondary/80"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>إضافة عنوان</span>
              </button>
            </div>

            {addresses.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-border bg-background/50 p-8 text-center">
                <MapPin className="mx-auto h-7 w-7 text-primary/45" />
                <p className="mt-2 text-sm font-bold text-foreground">لا توجد عناوين محفوظة بعد</p>
                <p className="mt-1 text-xs text-muted-foreground">
                  أضف عنوان المنزل أو العمل لتسريع عملية إتمام الطلب مستقبلاً.
                </p>
              </div>
            ) : (
              <div className="space-y-3">
                {addresses.map((a) => (
                  <div
                    key={a.id}
                    className={`rounded-2xl border p-4 ${
                      a.is_default ? "border-primary/45 bg-primary/[0.03]" : "border-border bg-background/40"
                    }`}
                  >
                    <div className="grid gap-2.5 sm:grid-cols-2">
                      <input
                        value={a.label}
                        onChange={(e) => patchAddress(a.id, { label: e.target.value })}
                        placeholder="اسم العنوان (المنزل / العمل)"
                        className={inputCls}
                      />
                      <select
                        value={a.city}
                        onChange={(e) => patchAddress(a.id, { city: e.target.value, district: "" })}
                        className={inputCls}
                      >
                        <option value="">المحافظة</option>
                        {YEMEN_GOVERNORATES.map((g) => (
                          <option key={g} value={g}>
                            {g}
                          </option>
                        ))}
                      </select>
                      <input
                        value={a.district}
                        onChange={(e) => patchAddress(a.id, { district: e.target.value })}
                        placeholder="المديرية"
                        className={inputCls}
                      />
                      <input
                        value={a.address}
                        onChange={(e) => patchAddress(a.id, { address: e.target.value })}
                        placeholder="الحي، الشارع، أقرب معلم"
                        className={inputCls}
                      />
                    </div>
                    <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-border/60 pt-3">
                      <label className="flex cursor-pointer items-center gap-2 text-xs font-bold text-foreground">
                        <input
                          type="radio"
                          name="default-address"
                          checked={a.is_default}
                          className="accent-primary"
                          onChange={() =>
                            setAddresses((list) =>
                              list.map((x) => ({ ...x, is_default: x.id === a.id })),
                            )
                          }
                        />
                        <span>العنوان الافتراضي</span>
                      </label>
                      <button
                        type="button"
                        onClick={() => setAddresses((list) => list.filter((x) => x.id !== a.id))}
                        className="inline-flex items-center gap-1 rounded-xl px-3 py-1.5 text-xs font-bold text-destructive transition-colors hover:bg-destructive/10"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        <span>حذف</span>
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}

            <div className="pt-1">
              <button
                type="button"
                onClick={() => void saveProfile(addresses)}
                disabled={busy}
                className="inline-flex items-center gap-2 rounded-2xl gradient-gold px-5 py-3 text-xs font-extrabold text-primary-foreground shadow-soft transition-all hover:opacity-95 disabled:opacity-60"
              >
                {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
                <span>{busy ? "جارٍ الحفظ..." : "حفظ العناوين"}</span>
              </button>
            </div>
          </div>
        )}

        {/* التبويب 3: طلباتي الأخيرة */}
        {activeTab === "orders" && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-sm font-extrabold text-foreground">أحدث الطلبات في حسابك</h2>
              <Link
                to="/orders"
                className="inline-flex items-center gap-1 text-xs font-bold text-primary hover:underline"
              >
                <span>فتح صفحة تتبع الطلبات الكاملة</span>
                <ArrowLeft className="h-3.5 w-3.5" />
              </Link>
            </div>

            {ordersLoading ? (
              <div className="flex justify-center py-10">
                <Loader2 className="h-6 w-6 animate-spin text-primary" />
              </div>
            ) : orders.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-border bg-background/50 p-8 text-center">
                <ShoppingBag className="mx-auto h-7 w-7 text-primary/45" />
                <p className="mt-2 text-sm font-bold text-foreground">
                  لا توجد طلبات مسجلة في حسابك بعد
                </p>
                <p className="mt-1 text-xs text-muted-foreground">
                  بمجرد إتمام أول طلب سيظهر هنا مع رابط تتبع فوري لكل مرحلة.
                </p>
                <Link
                  to="/products"
                  className="mt-4 inline-flex items-center gap-1.5 rounded-xl gradient-gold px-4 py-2 text-xs font-extrabold text-primary-foreground"
                >
                  <span>تصفح المنتجات</span>
                  <ArrowLeft className="h-3.5 w-3.5" />
                </Link>
              </div>
            ) : (
              <ul className="space-y-3">
                {orders.slice(0, 8).map((o) => {
                  const statusMeta = getOrderStatusMeta(o.status);
                  return (
                    <li
                      key={o.id}
                      className="rounded-2xl border border-border/85 bg-background/40 p-4 text-xs transition-colors hover:border-primary/40"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <span className="font-display text-sm font-extrabold tabular-nums text-foreground">
                            طلب #{o.order_number}
                          </span>
                          <span className="text-[11px] text-muted-foreground">
                            · {new Date(o.created_at).toLocaleDateString("ar-EG")}
                          </span>
                        </div>
                        <span
                          className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[11px] font-extrabold ${statusMeta.badgeClass}`}
                        >
                          <span className={`h-1.5 w-1.5 rounded-full ${statusMeta.dotClass}`} />
                          {statusMeta.customerLabel}
                        </span>
                      </div>

                      <p className="mt-2 line-clamp-1 text-muted-foreground">
                        {o.items.map((i) => `${i.product_name} ×${i.quantity}`).join("، ")}
                      </p>

                      <div className="mt-3 flex items-center justify-between border-t border-border/60 pt-2.5">
                        <span className="font-display text-sm font-extrabold tabular-nums text-primary">
                          {Number(o.total).toLocaleString("ar-EG")} {o.currency_label}
                        </span>
                        <Link
                          to="/orders"
                          search={{
                            order: String(o.order_number),
                            phone: profile?.phone ?? undefined,
                            t: o.public_token ?? undefined,
                          }}
                          className="inline-flex items-center gap-1.5 rounded-xl border border-primary/30 bg-primary/8 px-3 py-1.5 text-[11px] font-extrabold text-primary transition-colors hover:bg-primary/15"
                        >
                          <Truck className="h-3.5 w-3.5" />
                          <span>تتبع مسار الطلب</span>
                        </Link>
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        )}

        {/* التبويب 4: الإحالة والأمان */}
        {activeTab === "security" && (
          <div className="space-y-5">
            <ReferralCard />
            <ChangeEmailCard currentEmail={email ?? null} />
          </div>
        )}
      </div>
    </section>
  );
}
