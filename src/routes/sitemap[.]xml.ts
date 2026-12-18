import { createFileRoute } from "@tanstack/react-router";
import {
  buildCategorySitemapPath,
  buildProductSitemapPath,
  buildSitemapXml,
  type SitemapEntryInput,
} from "@/lib/security/p2-guards";
import { normalizeSupabaseRuntimeEnv } from "@/lib/supabase-runtime.server";

const BASE_URL = (process.env["SITE_URL"] || "https://ehabstore.com").replace(/\/+$/, "");

export const Route = createFileRoute("/sitemap.xml")({
  server: {
    handlers: {
      GET: async () => {
        const entries: SitemapEntryInput[] = [
          { path: "/", changefreq: "daily", priority: "1.0" },
          { path: "/products", changefreq: "daily", priority: "0.9" },
          { path: "/categories", changefreq: "weekly", priority: "0.8" },
          { path: "/about", changefreq: "monthly", priority: "0.6" },
          { path: "/contact", changefreq: "monthly", priority: "0.6" },
          { path: "/loyalty", changefreq: "monthly", priority: "0.5" },
          { path: "/policy", changefreq: "monthly", priority: "0.4" },
          { path: "/influencer", changefreq: "monthly", priority: "0.4" },
        ];

        try {
          normalizeSupabaseRuntimeEnv();
          const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
          const { data } = await supabaseAdmin
            .from("products")
            .select("id, slug, updated_at")
            .eq("status", true)
            .order("created_at", { ascending: false });

          for (const p of data ?? []) {
            const updated = p.updated_at
              ? new Date(p.updated_at as string).toISOString().split("T")[0]
              : undefined;
            entries.push({
              path: buildProductSitemapPath({ id: String(p.id), slug: p.slug as string | null }),
              lastmod: updated,
              changefreq: "weekly",
              priority: "0.7",
            });
          }

          const { data: cats } = await supabaseAdmin
            .from("categories")
            .select("id, slug, updated_at")
            .eq("is_active", true);

          for (const c of cats ?? []) {
            entries.push({
              path: buildCategorySitemapPath({ id: String(c.id), slug: c.slug as string | null }),
              lastmod: c.updated_at ? new Date(c.updated_at).toISOString().slice(0, 10) : undefined,
              changefreq: "weekly",
              priority: "0.8",
            });
          }
        } catch (err) {
          console.error("[sitemap] failed to load dynamic entries", err);
        }

        const xml = buildSitemapXml(entries, BASE_URL);

        return new Response(xml, {
          headers: {
            "Content-Type": "application/xml; charset=utf-8",
            "Cache-Control": "public, max-age=3600",
          },
        });
      },
    },
  },
});
