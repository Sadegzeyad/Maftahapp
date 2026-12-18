import { createFileRoute } from "@tanstack/react-router";
import { normalizeSupabaseRuntimeEnv } from "@/lib/supabase-runtime.server";
import { resolveMetaCatalogImages } from "@/lib/meta/catalog.functions";
import {
  buildMetaCatalogRssXml,
  resolveGoogleProductCategory,
  resolveMetaRetailerId,
  type MetaCatalogFeedItem,
} from "@/lib/meta/helpers";
import { getStoredMetaConfig } from "@/lib/meta/server";
import type { MetaConfig } from "@/lib/meta/types";

const BASE_URL = (process.env["SITE_URL"] || "https://ehabstore.com").replace(/\/+$/, "");

export const Route = createFileRoute("/api/public/meta-feed.xml")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const runtime = normalizeSupabaseRuntimeEnv();
        const origin = (() => {
          try {
            const u = new URL(request.url);
            return u.hostname === "localhost" || u.hostname === "127.0.0.1"
              ? BASE_URL
              : u.origin.replace(/\/+$/, "");
          } catch {
            return BASE_URL;
          }
        })();

        const items: MetaCatalogFeedItem[] = [];
        let storeName = "مفتاح الجمال";
        let storeDesc = "منتجات أصلية 100% من ماركات عالمية — عطور وعناية بالبشرة ومكياج";

        const supabaseUrl =
          runtime.url ||
          (typeof import.meta !== "undefined"
            ? (import.meta.env?.["VITE_SUPABASE_URL"] as string | undefined)
            : undefined) ||
          null;

        try {
          let dbClient:
            | Awaited<typeof import("@/integrations/supabase/client.server")>["supabaseAdmin"]
            | null = null;
          if (runtime.url && runtime.serviceRoleKey) {
            const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
            dbClient = supabaseAdmin;
          } else {
            const { supabase } = await import("@/integrations/supabase/client");
            dbClient = supabase as unknown as typeof dbClient;
          }
          if (!dbClient) {
            throw new Error("Supabase runtime config unavailable");
          }

          const [productsRes, categoriesRes, brandsRes, settingsRes, metaCfg] = await Promise.all([
            dbClient
              .from("products")
              .select("id,name,slug,description,price,discount_price,images,stock,sku,status,category_id,brand_id")
              .eq("status", true)
              .order("created_at", { ascending: false })
              .limit(2000),
            dbClient.from("categories").select("id,name"),
            dbClient.from("brands").select("id,name"),
            dbClient
              .from("store_settings")
              .select("store_name,description,about")
              .limit(1)
              .maybeSingle(),
            runtime.serviceRoleKey
              ? getStoredMetaConfig().catch((): Partial<MetaConfig> => ({}))
              : Promise.resolve({} as Partial<MetaConfig>),
          ]);

          if (settingsRes.data?.store_name) storeName = settingsRes.data.store_name;
          if (settingsRes.data?.description || settingsRes.data?.about) {
            storeDesc = settingsRes.data.description || settingsRes.data.about || storeDesc;
          }

          const currency = (metaCfg.ad_account_currency || "SAR").toUpperCase();
          const catById = new Map((categoriesRes.data ?? []).map((c) => [c.id, c.name]));
          const brandById = new Map((brandsRes.data ?? []).map((b) => [b.id, b.name]));

          for (const p of productsRes.data ?? []) {
            const { mainImage, additionalImages } = resolveMetaCatalogImages(
              p.images ?? [],
              origin,
              supabaseUrl,
            );
            const categoryName = p.category_id ? catById.get(p.category_id) : undefined;
            const brandName = (p.brand_id ? brandById.get(p.brand_id) : undefined) || storeName;
            const priceNum = Number(p.price || 0);
            const discountNum = p.discount_price ? Number(p.discount_price) : 0;

            items.push({
              id: resolveMetaRetailerId({ id: p.id, sku: p.sku }),
              title: brandName && brandName !== storeName ? `${p.name} — ${brandName}` : p.name,
              description: (p.description || p.name).trim(),
              availability: Number(p.stock ?? 0) > 0 ? "in stock" : "out of stock",
              condition: "new",
              price: `${priceNum.toFixed(2)} ${currency}`,
              salePrice:
                discountNum > 0 && discountNum < priceNum
                  ? `${discountNum.toFixed(2)} ${currency}`
                  : null,
              link: `${origin}/product/${p.slug || p.id}?utm_source=facebook&utm_medium=catalog_feed&utm_campaign=dpa`,
              imageLink: mainImage,
              additionalImageLinks: additionalImages,
              brand: brandName,
              googleProductCategory: resolveGoogleProductCategory(categoryName),
              productType: categoryName ? `العناية والتجميل > ${categoryName}` : "العناية والتجميل",
              inventory: Number(p.stock ?? 0),
            });
          }
        } catch (err) {
          console.error("[meta-feed] failed to build catalog XML", err);
        }

        const xml = buildMetaCatalogRssXml(items, {
          title: storeName,
          link: origin,
          description: storeDesc,
        });

        return new Response(xml, {
          headers: {
            "Content-Type": "application/xml; charset=utf-8",
            "Cache-Control": "public, max-age=1800",
          },
        });
      },
    },
  },
});
