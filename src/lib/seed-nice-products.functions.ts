import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

export const seedNiceBeautyProducts = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { assertAdminContext } = await import("@/lib/admin-guard.server");
    await assertAdminContext(context as never, "غير مصرح");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    // 1. Get or create categories
    const categoriesData = [
      { name: "العناية بالبشرة", slug: "skincare", dam_code: "sk" },
      { name: "المكياج", slug: "makeup", dam_code: "mk" },
      { name: "العطور", slug: "perfumes", dam_code: "pf" },
      { name: "العناية بالشعر", slug: "haircare", dam_code: "hr" },
      { name: "العناية بالجسم", slug: "bodycare", dam_code: "bd" },
      { name: "أجهزة التجميل", slug: "beauty-devices", dam_code: "dv" },
    ];

    const categoryMap = new Map<string, string>();
    for (const cat of categoriesData) {
      const { data: existing } = await supabaseAdmin
        .from("categories")
        .select("id")
        .eq("slug", cat.slug)
        .maybeSingle();

      if (existing) {
        categoryMap.set(cat.slug, existing.id);
      } else {
        const { data: inserted, error } = await supabaseAdmin
          .from("categories")
          .insert({ name: cat.name, slug: cat.slug, sort_order: 0, is_active: true })
          .select("id")
          .single();
        if (inserted) {
          categoryMap.set(cat.slug, inserted.id);
        } else if (error) {
          console.error(`Error inserting category ${cat.name}:`, error.message);
        }
      }
    }

    // 2. Get or create brands
    const brandsData = [
      { name: "ديور", slug: "dior" },
      { name: "شانيل", slug: "chanel" },
      { name: "ذا اورديناري", slug: "the-ordinary" },
      { name: "ماك", slug: "mac" },
      { name: "توم فورد", slug: "tom-ford" },
      { name: "دايسون", slug: "dyson" },
      { name: "فينتي بيوتي", slug: "fenty-beauty" },
      { name: "شارلوت تيلبوري", slug: "charlotte-tilbury" },
    ];

    const brandMap = new Map<string, string>();
    for (const b of brandsData) {
      const { data: existing } = await supabaseAdmin
        .from("brands" as never)
        .select("id")
        .eq("slug", b.slug)
        .maybeSingle();

      if (existing) {
        brandMap.set(b.slug, (existing as any).id);
      } else {
        const { data: inserted, error } = await supabaseAdmin
          .from("brands" as never)
          .insert({ name: b.name, slug: b.slug, is_active: true } as never)
          .select("id")
          .single();
        if (inserted) {
          brandMap.set(b.slug, (inserted as any).id);
        } else if (error) {
          console.error(`Error inserting brand ${b.name}:`, error.message);
        }
      }
    }

    // Fallbacks if map is empty
    const firstCatId = Array.from(categoryMap.values())[0] ?? null;
    const firstBrandId = Array.from(brandMap.values())[0] ?? null;

    // 3. Define 40 professional beauty products (Priced in SAR, inspired by Nice One catalog)
    const sampleProducts = [
      // Skincare (1-8)
      { name: "سيروم النياسيناميد 10% والزنك 1% من ذا اورديناري - 30مل", slug: "the-ordinary-niacinamide-10-zinc-1", price: 48, cost_price: 22, category: "skincare", brand: "the-ordinary", sku: "PR-1001", image: "https://images.unsplash.com/photo-1620916566398-39f1143ab7be?auto=format&fit=crop&w=800&q=80" },
      { name: "سيروم الهيالورونيك اسيد 2% وفيتامين ب5 من ذا اورديناري", slug: "the-ordinary-hyaluronic-acid-2-b5", price: 54, cost_price: 25, category: "skincare", brand: "the-ordinary", sku: "PR-1002", image: "https://images.unsplash.com/photo-1608248597359-f53856111166?auto=format&fit=crop&w=800&q=80" },
      { name: "كريم المرطب سيرافي للبشرة الجافة إلى الجافة جداً - 450جم", slug: "cerave-moisturizing-cream-450g", price: 89, cost_price: 42, category: "skincare", brand: "the-ordinary", sku: "PR-1003", image: "https://images.unsplash.com/photo-1556228720-195a672e8a03?auto=format&fit=crop&w=800&q=80" },
      { name: "غسول رغوي لطيف للبشرة العادية إلى الدهنية من سيرافي - 473مل", slug: "cerave-foaming-cleanser-473ml", price: 85, cost_price: 39, category: "skincare", brand: "the-ordinary", sku: "PR-1004", image: "https://images.unsplash.com/photo-1556228720-195a672e8a03?auto=format&fit=crop&w=800&q=80" },
      { name: "مقشر الاحماض المقشر الاحمر بي اتش ايه من ذا اورديناري", slug: "the-ordinary-aha-bha-peeling-solution", price: 62, cost_price: 28, category: "skincare", brand: "the-ordinary", sku: "PR-1005", image: "https://images.unsplash.com/photo-1620916566398-39f1143ab7be?auto=format&fit=crop&w=800&q=80" },
      { name: "كريم واقي الشمس الفلتر الحريري من لاروش بوزيه SPF 50+", slug: "laroche-posay-anthelios-spf50", price: 115, cost_price: 55, category: "skincare", brand: "the-ordinary", sku: "PR-1006", image: "https://images.unsplash.com/photo-1598440947619-2c35fc9aa908?auto=format&fit=crop&w=800&q=80" },
      { name: "تونر الجليكوليك اسيد 7% للتقشير النقي من ذا اورديناري", slug: "the-ordinary-glycolic-acid-7-toner", price: 78, cost_price: 35, category: "skincare", brand: "the-ordinary", sku: "PR-1007", image: "https://images.unsplash.com/photo-1608248597359-f53856111166?auto=format&fit=crop&w=800&q=80" },
      { name: "سيروم فيتامين سي 15% المضاد للأكسدة من سيليمارين", slug: "ce-ferulic-vitamin-c-serum", price: 145, cost_price: 70, category: "skincare", brand: "the-ordinary", sku: "PR-1008", image: "https://images.unsplash.com/photo-1620916566398-39f1143ab7be?auto=format&fit=crop&w=800&q=80" },

      // Makeup (9-16)
      { name: "كريم أساس ديور فور ايفر مات يدوم طويلاً SPF 20", slug: "dior-forever-matte-foundation", price: 245, cost_price: 120, category: "makeup", brand: "dior", sku: "PR-1009", image: "https://images.unsplash.com/photo-1512496015851-a90fb38ba796?auto=format&fit=crop&w=800&q=80" },
      { name: "أحمر الشفاه المخملي روج ديور - لون 999 الأيقوني", slug: "dior-rouge-999-lipstick", price: 185, cost_price: 85, category: "makeup", brand: "dior", sku: "PR-1010", image: "https://images.unsplash.com/photo-1586495777744-4413f21062fa?auto=format&fit=crop&w=800&q=80" },
      { name: "ملمع الشفاه ديور أديكت ليب ماكسيمايزر الممتلئ", slug: "dior-addict-lip-maximizer", price: 195, cost_price: 90, category: "makeup", brand: "dior", sku: "PR-1011", image: "https://images.unsplash.com/photo-1586495777744-4413f21062fa?auto=format&fit=crop&w=800&q=80" },
      { name: "مسكارة ديور شو الأيقونية لتكثيف الرموش السوداء", slug: "dior-diorshow-mascara", price: 175, cost_price: 80, category: "makeup", brand: "dior", sku: "PR-1012", image: "https://images.unsplash.com/photo-1512496015851-a90fb38ba796?auto=format&fit=crop&w=800&q=80" },
      { name: "بودرة الوجه المضيئة من شانيل بوي - ناتشورال", slug: "chanel-natural-finish-powder", price: 230, cost_price: 110, category: "makeup", brand: "chanel", sku: "PR-1013", image: "https://images.unsplash.com/photo-1522337360788-8b13dee7a37e?auto=format&fit=crop&w=800&q=80" },
      { name: "باليت ظلال العيون نوي دي شانيل الفاخرة", slug: "chanel-eyeshadow-palette", price: 310, cost_price: 150, category: "makeup", brand: "chanel", sku: "PR-1014", image: "https://images.unsplash.com/photo-1512496015851-a90fb38ba796?auto=format&fit=crop&w=800&q=80" },
      { name: "أحمر خدود سائل دائري لامع من فينتي بيوتي - روز", slug: "fenty-beauty-liquid-blush", price: 135, cost_price: 60, category: "makeup", brand: "fenty-beauty", sku: "PR-1015", image: "https://images.unsplash.com/photo-1522337360788-8b13dee7a37e?auto=format&fit=crop&w=800&q=80" },
      { name: "ملمع الشفاه اللامع غلوس بمب من فينتي بيوتي", slug: "fenty-beauty-gloss-bomb", price: 110, cost_price: 50, category: "makeup", brand: "fenty-beauty", sku: "PR-1016", image: "https://images.unsplash.com/photo-1586495777744-4413f21062fa?auto=format&fit=crop&w=800&q=80" },

      // Perfumes (17-24)
      { name: "عطر ديور سوفاج أو دو بارفان للرجال - 100مل", slug: "dior-sauvage-edp-100ml", price: 540, cost_price: 280, category: "perfumes", brand: "dior", sku: "PR-1017", image: "https://images.unsplash.com/photo-1523293182086-7651a899d37f?auto=format&fit=crop&w=800&q=80" },
      { name: "عطر شانيل جابرييل أو دو بارفان للنساء - 100مل", slug: "chanel-gabrielle-edp-100ml", price: 620, cost_price: 320, category: "perfumes", brand: "chanel", sku: "PR-1018", image: "https://images.unsplash.com/photo-1594035910387-fea47794261f?auto=format&fit=crop&w=800&q=80" },
      { name: "عطر توم فورد أود وود الفاخر للجنسين - 100مل", slug: "tom-ford-oud-wood-edp", price: 980, cost_price: 520, category: "perfumes", brand: "tom-ford", sku: "PR-1019", image: "https://images.unsplash.com/photo-1523293182086-7651a899d37f?auto=format&fit=crop&w=800&q=80" },
      { name: "عطر توم فورد بلاك أوركيد الغامض - 100مل", slug: "tom-ford-black-orchid-edp", price: 790, cost_price: 410, category: "perfumes", brand: "tom-ford", sku: "PR-1020", image: "https://images.unsplash.com/photo-1594035910387-fea47794261f?auto=format&fit=crop&w=800&q=80" },
      { name: "عطر شانيل كوكو مادمازيل أو دو بارفان - 100مل", slug: "chanel-coco-mademoiselle-edp", price: 590, cost_price: 300, category: "perfumes", brand: "chanel", sku: "PR-1021", image: "https://images.unsplash.com/photo-1523293182086-7651a899d37f?auto=format&fit=crop&w=800&q=80" },
      { name: "عطر ديور جادور الزهري الأيقوني للنساء - 100مل", slug: "dior-jador-edp-100ml", price: 580, cost_price: 295, category: "perfumes", brand: "dior", sku: "PR-1022", image: "https://images.unsplash.com/photo-1594035910387-fea47794261f?auto=format&fit=crop&w=800&q=80" },
      { name: "عطر توم فورد توباكوس فانيلا الدافئ الفاخر - 100مل", slug: "tom-ford-tobacco-vanille", price: 950, cost_price: 500, category: "perfumes", brand: "tom-ford", sku: "PR-1023", image: "https://images.unsplash.com/photo-1523293182086-7651a899d37f?auto=format&fit=crop&w=800&q=80" },
      { name: "عطر بلو دو شانيل أو دو بارفان للرجال - 100مل", slug: "bleu-de-chanel-edp-100ml", price: 610, cost_price: 310, category: "perfumes", brand: "chanel", sku: "PR-1024", image: "https://images.unsplash.com/photo-1594035910387-fea47794261f?auto=format&fit=crop&w=800&q=80" },

      // Haircare (25-32)
      { name: "جهاز تصفيف الشعر المتعدد دايسون إيربورو إكسكلوسيف", slug: "dyson-airwrap-multistyler", price: 2399, cost_price: 1500, category: "haircare", brand: "dyson", sku: "PR-1025", image: "https://images.unsplash.com/photo-1522337360788-8b13dee7a37e?auto=format&fit=crop&w=800&q=80" },
      { name: "استشوار الشعر السريع دايسون سوبورسونيك", slug: "dyson-supersonic-hair-dryer", price: 1899, cost_price: 1200, category: "haircare", brand: "dyson", sku: "PR-1026", image: "https://images.unsplash.com/photo-1522337360788-8b13dee7a37e?auto=format&fit=crop&w=800&q=80" },
      { name: "شامبو اولابلكس رقم 4 المعالج والمصلح للشعر التالف - 250مل", slug: "olaplex-no-4-bond-maintenance-shampoo", price: 145, cost_price: 68, category: "haircare", brand: "the-ordinary", sku: "PR-1027", image: "https://images.unsplash.com/photo-1535585209827-a15fcdbc4c2d?auto=format&fit=crop&w=800&q=80" },
      { name: "بلسم اولابلكس رقم 5 المرطب والمقوي للشعر - 250مل", slug: "olaplex-no-5-bond-maintenance-conditioner", price: 145, cost_price: 68, category: "haircare", brand: "the-ordinary", sku: "PR-1028", image: "https://images.unsplash.com/photo-1535585209827-a15fcdbc4c2d?auto=format&fit=crop&w=800&q=80" },
      { name: "معالج الشعر المنزلي المكثف اولابلكس رقم 3 - 100مل", slug: "olaplex-no-3-hair-perfector", price: 135, cost_price: 60, category: "haircare", brand: "the-ordinary", sku: "PR-1029", image: "https://images.unsplash.com/photo-1535585209827-a15fcdbc4c2d?auto=format&fit=crop&w=800&q=80" },
      { name: "سيروم لوريال أفسيليات المغذي لشعر لامع وحريري", slug: "loreal-elvive-extraordinary-oil", price: 55, cost_price: 24, category: "haircare", brand: "mac", sku: "PR-1030", image: "https://images.unsplash.com/photo-1535585209827-a15fcdbc4c2d?auto=format&fit=crop&w=800&q=80" },
      { name: "بخاخ حماية الشعر من الحرارة كيراتين ثيرابي", slug: "keratin-thermo-protect-spray", price: 72, cost_price: 32, category: "haircare", brand: "mac", sku: "PR-1031", image: "https://images.unsplash.com/photo-1535585209827-a15fcdbc4c2d?auto=format&fit=crop&w=800&q=80" },
      { name: "قناع الشعر المرطب العميق بزبدة الشيا والأرجان", slug: "shea-moisture-deep-treatment-mask", price: 92, cost_price: 44, category: "haircare", brand: "mac", sku: "PR-1032", image: "https://images.unsplash.com/photo-1535585209827-a15fcdbc4c2d?auto=format&fit=crop&w=800&q=80" },

      // Bodycare (33-36)
      { name: "كريم الجسم المرطب الفاخر بالفانيليا والعنبر من لورا مارسيه", slug: "laura-mercier-amber-vanille-body-cream", price: 295, cost_price: 140, category: "bodycare", brand: "charlotte-tilbury", sku: "PR-1033", image: "https://images.unsplash.com/photo-1556228720-195a672e8a03?auto=format&fit=crop&w=800&q=80" },
      { name: "مقشر الجسم العضوي بالقهوة وزيت جوز الهند النقي", slug: "organic-coffee-body-scrub-coconut", price: 85, cost_price: 38, category: "bodycare", brand: "charlotte-tilbury", sku: "PR-1034", image: "https://images.unsplash.com/photo-1556228720-195a672e8a03?auto=format&fit=crop&w=800&q=80" },
      { name: "زيت الاستحمام المرطب والمغذي للبشرة الجافة من باودر", slug: "nourishing-shower-oil-dry-skin", price: 95, cost_price: 44, category: "bodycare", brand: "charlotte-tilbury", sku: "PR-1035", image: "https://images.unsplash.com/photo-1556228720-195a672e8a03?auto=format&fit=crop&w=800&q=80" },
      { name: "لوشن الجسم المنعم والمرطب برائحة الورد الجوري", slug: "rose-velvet-body-lotion", price: 78, cost_price: 35, category: "bodycare", brand: "charlotte-tilbury", sku: "PR-1036", image: "https://images.unsplash.com/photo-1556228720-195a672e8a03?auto=format&fit=crop&w=800&q=80" },

      // Beauty Devices (37-40)
      { name: "جهاز تنظيف وشد الوجه لوميسبا صونيك المتطور", slug: "lumispa-io-skin-cleansing-device", price: 899, cost_price: 480, category: "beauty-devices", brand: "dyson", sku: "PR-1037", image: "https://images.unsplash.com/photo-1522337360788-8b13dee7a37e?auto=format&fit=crop&w=800&q=80" },
      { name: "جهاز إزالة الشعر بالليزر المنزلي فلص للصبايا - إصدار مطور", slug: "philips-lumea-ipl-hair-removal", price: 1699, cost_price: 1100, category: "beauty-devices", brand: "dyson", sku: "PR-1038", image: "https://images.unsplash.com/photo-1522337360788-8b13dee7a37e?auto=format&fit=crop&w=800&q=80" },
      { name: "مرآة مكياج مضيئة ذكية مع إضاءة ليد تكبير 10 أضعاف", slug: "smart-led-makeup-mirror-magnifying", price: 185, cost_price: 85, category: "beauty-devices", brand: "dyson", sku: "PR-1039", image: "https://images.unsplash.com/photo-1522337360788-8b13dee7a37e?auto=format&fit=crop&w=800&q=80" },
      { name: "جهاز تدليك وعناية بمنطقة حول العينين لتقليل الهالات", slug: "eye-care-sonic-massager-device", price: 145, cost_price: 65, category: "beauty-devices", brand: "dyson", sku: "PR-1040", image: "https://images.unsplash.com/photo-1522337360788-8b13dee7a37e?auto=format&fit=crop&w=800&q=80" },
    ];

    let insertedCount = 0;
    for (const p of sampleProducts) {
      const catId = categoryMap.get(p.category) ?? firstCatId;
      const bId = brandMap.get(p.brand) ?? firstBrandId;

      const { data: existing } = await supabaseAdmin
        .from("products")
        .select("id")
        .eq("sku", p.sku)
        .maybeSingle();

      if (!existing) {
        const { error } = await supabaseAdmin.from("products").insert({
          name: p.name,
          slug: p.slug,
          description: `منتج أصلي 100% من أشهر الماركات العالمية للعناية والجمال. جودة مضمونة وتوصيل سريع.`,
          price: p.price,
          cost_price: p.cost_price,
          discount_price: Math.round(p.price * 0.85), // تخفيض 15% افتراضي جذاب
          stock: 50,
          sku: p.sku,
          category_id: catId,
          brand_id: bId,
          images: [p.image],
          is_featured: p.price > 300 || p.price < 60,
          is_bestseller: p.price > 100 && p.price < 600,
          status: true,
        });
        if (!error) insertedCount++;
        else console.error(`Error inserting product ${p.sku}:`, error.message);
      }
    }

    return { success: true, count: insertedCount };
  });
