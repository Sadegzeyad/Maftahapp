import type { Banner } from "@/lib/banners";

/**
 * The 3 official attached hero promotional banners for مفتاح الجمال.
 * Displayed across both MobileHeroBanner and desktop HeroAds with clean
 * full-bleed artwork (their Arabic promo copy is already baked into the images).
 */
export const DEFAULT_HERO_BANNERS: readonly (Banner & { artworkOnly: true })[] = [
  {
    id: "hero-banner-perfumes",
    title: "ختامها مسك وعروض ضخمة تصل إلى 95%",
    subtitle: null,
    badge: null,
    image: "/assets/aistudio/68554787_1796878291_b206e79855281640867bc840331b618d_552e0864.jpeg",
    cta_label: null,
    cta_url: "/products?category=offers",
    placement: "hero",
    category_id: null,
    sort_order: 0,
    is_active: true,
    created_at: "",
    artworkOnly: true,
  },
  {
    id: "hero-banner-makeup",
    title: "جمالك يستاهل خصومات تصل إلى 95%",
    subtitle: null,
    badge: null,
    image: "/assets/aistudio/3701689_1796878105_e05e9d8f78dce2fc23b0dcf88ae58baa_737dd0c4.jpeg",
    cta_label: null,
    cta_url: "/products?category=offers",
    placement: "hero",
    category_id: null,
    sort_order: 1,
    is_active: true,
    created_at: "",
    artworkOnly: true,
  },
  {
    id: "hero-banner-devices",
    title: "أجهزة تجمّلك وعروض ضخمة تناسبك",
    subtitle: null,
    badge: null,
    image: "/assets/aistudio/67729841_1796878372_bea1ff53fb91323490c7b5dd1b8f8eb7_bbb415fa.jpeg",
    cta_label: null,
    cta_url: "/products",
    placement: "hero",
    category_id: null,
    sort_order: 2,
    is_active: true,
    created_at: "",
    artworkOnly: true,
  },
];
