import { strict as assert } from "node:assert";
import { readFileSync } from "node:fs";
import { test } from "node:test";

const migration = readFileSync(
  new URL("../drizzle/migrations/0014_disable_public_admin_bootstrap.sql", import.meta.url),
  "utf8",
);

test("retired bootstrap cannot award roles even when no administrator exists", () => {
  assert.match(migration, /SECURITY INVOKER/i);
  assert.match(migration, /SET search_path = public/i);
  assert.match(migration, /SELECT false;/i);
  assert.doesNotMatch(migration, /\b(INSERT|UPDATE|DELETE)\b/i);
});

test("anonymous and signed-in callers cannot execute administrator bootstrap", () => {
  assert.match(
    migration,
    /REVOKE EXECUTE ON FUNCTION public\.claim_first_admin\(\) FROM PUBLIC, anon, authenticated;/i,
  );
});

test("sign-in pages do not offer or call administrator self-claim", () => {
  for (const route of ["admin.login.tsx", "auth.tsx"]) {
    const source = readFileSync(new URL(`../src/routes/${route}`, import.meta.url), "utf8");
    assert.doesNotMatch(source, /claim_first_admin|claimAdmin|createFirstAdmin|needsSetup/);
  }
});