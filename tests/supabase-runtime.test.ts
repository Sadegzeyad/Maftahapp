import { describe, expect, test } from "bun:test";
import {
  getSupabaseAdminEnvError,
  resolveSupabaseRuntimeEnv,
} from "../src/lib/supabase-runtime.server";

describe("Supabase server environment", () => {
  test("prefers canonical server variables", () => {
    const config = resolveSupabaseRuntimeEnv({
      SUPABASE_URL: "https://server.example",
      VITE_SUPABASE_URL: "https://browser.example",
      SUPABASE_PUBLISHABLE_KEY: "server-public",
      VITE_SUPABASE_PUBLISHABLE_KEY: "browser-public",
      SUPABASE_SERVICE_ROLE_KEY: "server-secret",
      SUPABASE_SECRET_KEY: "legacy-secret",
    });
    expect(config.url).toBe("https://server.example");
    expect(config.publishableKey).toBe("server-public");
    expect(config.serviceRoleKey).toBe("server-secret");
  });

  test("supports URL, publishable, anon and server-secret fallbacks", () => {
    const config = resolveSupabaseRuntimeEnv({
      VITE_SUPABASE_URL: "https://browser.example",
      VITE_SUPABASE_ANON_KEY: "anon-public",
      SUPABASE_SECRET_KEY: "legacy-secret",
    });
    expect(config.url).toBe("https://browser.example");
    expect(config.publishableKey).toBe("anon-public");
    expect(config.serviceRoleKey).toBe("legacy-secret");
  });

  test("never accepts a VITE-prefixed service-role key", () => {
    const config = resolveSupabaseRuntimeEnv({
      SUPABASE_URL: "https://server.example",
      VITE_SUPABASE_SERVICE_ROLE_KEY: "must-not-be-used",
    });
    expect(config.serviceRoleKey).toBeNull();
  });

  test("missing admin key returns actionable Arabic setup instructions", () => {
    const message = getSupabaseAdminEnvError(
      resolveSupabaseRuntimeEnv({ SUPABASE_URL: "https://server.example" }),
    );
    expect(message).toContain("SUPABASE_SERVICE_ROLE_KEY");
    expect(message).toContain(".env");
    expect(message).toContain("Vercel");
    expect(message).toContain("لا تستخدم بادئة VITE_");
  });
});
