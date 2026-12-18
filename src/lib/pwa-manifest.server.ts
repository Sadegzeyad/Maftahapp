import { buildPwaManifest, type PwaDisplayMode } from "@/lib/pwa";
import { normalizeSupabaseRuntimeEnv } from "@/lib/supabase-runtime.server";
import {
  BRAND_BG_COLOR_DARK,
  BRAND_BG_COLOR_LIGHT,
  BRAND_DESCRIPTION,
  BRAND_NAME,
  BRAND_SHORT_NAME,
  BRAND_THEME_COLOR_DARK,
  BRAND_THEME_COLOR_LIGHT,
  resolveStoreName,
  sanitizeBrandText,
} from "@/lib/brand";

/** Shared server response builder for /manifest.json and /manifest.webmanifest. */
export async function buildPwaManifestResponse(request: Request): Promise<Response> {
  const url = new URL(request.url);
  const modeParam = url.searchParams.get("mode") || url.searchParams.get("theme");
  const rawDisplay = url.searchParams.get("display");
  const displayParam: PwaDisplayMode =
    rawDisplay === "fullscreen" ||
    rawDisplay === "minimal-ui" ||
    rawDisplay === "browser" ||
    rawDisplay === "standalone"
      ? rawDisplay
      : "standalone";

  const isDark = modeParam === "dark";
  let storeName = BRAND_NAME;
  let description = BRAND_DESCRIPTION;
  let logoUrl: string | null = null;
  let themeColor = isDark ? BRAND_THEME_COLOR_DARK : BRAND_THEME_COLOR_LIGHT;
  let bgColor = isDark ? BRAND_BG_COLOR_DARK : BRAND_BG_COLOR_LIGHT;

  try {
    normalizeSupabaseRuntimeEnv();
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    const { data: settings } = await supabaseAdmin
      .from("store_settings")
      .select("store_name, description, logo")
      .limit(1)
      .maybeSingle();

    if (settings) {
      if (settings.store_name) storeName = resolveStoreName(settings.store_name);
      if (settings.description) {
        description = sanitizeBrandText(settings.description) || BRAND_DESCRIPTION;
      }
      if (settings.logo) logoUrl = settings.logo;
    }

    const { data: themes } = await supabaseAdmin.from("themes").select("*").order("sort_order");

    const activeTheme = themes?.find((t) => t.is_default) || themes?.[0];
    if (activeTheme) {
      if (!isDark) {
        themeColor = activeTheme.primary_color || BRAND_THEME_COLOR_LIGHT;
        bgColor = activeTheme.background_color || BRAND_BG_COLOR_LIGHT;
      } else {
        themeColor = activeTheme.card_color || BRAND_THEME_COLOR_DARK;
        bgColor = BRAND_BG_COLOR_DARK;
      }
    }
  } catch {
    /* use fallback values when DB is unavailable */
  }

  const manifest = buildPwaManifest({
    name: storeName,
    short_name: storeName.length > 12 ? BRAND_SHORT_NAME : storeName,
    description,
    logoUrl,
    display: displayParam,
    isDark,
    theme_color: themeColor,
    background_color: bgColor,
  });

  return new Response(JSON.stringify(manifest, null, 2), {
    headers: {
      "Content-Type": "application/manifest+json; charset=utf-8",
      "Cache-Control": "public, max-age=300",
    },
  });
}
