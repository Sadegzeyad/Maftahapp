import test from "node:test";
import assert from "node:assert/strict";
import {
  isMissingColumnError,
  selectAuthorizedOrderCandidate,
  type OrderLookupCandidate,
} from "../lib/order-lookup";
import { phonesMatch } from "../lib/yemen";

const olderOrder: OrderLookupCandidate = {
  id: "order-older-1020",
  order_number: 1020,
  legacy_order_number: null,
  phone: "771688782",
  public_token: "aaaa1111bbbb2222",
  user_id: "user-older",
  archived_at: null,
};

const renumberedOrder: OrderLookupCandidate = {
  id: "order-newer-1069",
  order_number: 1069,
  legacy_order_number: 1020,
  phone: "737406642",
  public_token: "cccc3333dddd4444",
  user_id: "user-newer",
  archived_at: null,
};

test("selectAuthorizedOrderCandidate resolves legacy_order_number collision using phone + token", () => {
  const matchNewer = selectAuthorizedOrderCandidate(
    [olderOrder, renumberedOrder],
    {
      orderNumber: 1020,
      phone: "+967 737 406 642",
      token: "CCCC3333DDDD4444",
      requirePhoneMatch: true,
    },
    phonesMatch,
  );
  assert.equal(matchNewer?.order.id, "order-newer-1069");
  assert.equal(matchNewer?.tokenOk, true);

  const matchOlder = selectAuthorizedOrderCandidate(
    [renumberedOrder, olderOrder],
    {
      orderNumber: 1020,
      phone: "771688782",
      token: "aaaa1111bbbb2222",
      requirePhoneMatch: true,
    },
    phonesMatch,
  );
  assert.equal(matchOlder?.order.id, "order-older-1020");
  assert.equal(matchOlder?.tokenOk, true);
});

test("selectAuthorizedOrderCandidate prioritizes active order_number for admin lookup", () => {
  const match = selectAuthorizedOrderCandidate(
    [renumberedOrder, olderOrder],
    {
      orderNumber: 1020,
      caller: { userId: "admin-1", isAdmin: true },
      requirePhoneMatch: false,
    },
    phonesMatch,
  );
  assert.equal(match?.order.id, "order-older-1020");
  assert.equal(match?.tokenOk, false);
});

test("selectAuthorizedOrderCandidate excludes archived orders even with valid token", () => {
  const archived: OrderLookupCandidate = {
    ...olderOrder,
    archived_at: "2026-12-11T18:00:00.000Z",
  };
  const match = selectAuthorizedOrderCandidate(
    [archived],
    {
      orderNumber: 1020,
      phone: "771688782",
      token: "aaaa1111bbbb2222",
      requirePhoneMatch: true,
    },
    phonesMatch,
  );
  assert.equal(match, null);
});

test("selectAuthorizedOrderCandidate rejects unauthorized caller without matching token or ownership", () => {
  const match = selectAuthorizedOrderCandidate(
    [olderOrder, renumberedOrder],
    {
      orderNumber: 1020,
      phone: "771688782",
      caller: { userId: "stranger-user", isAdmin: false },
      requirePhoneMatch: true,
    },
    phonesMatch,
  );
  assert.equal(match, null);
});

test("isMissingColumnError detects Postgres 42703 and PostgREST PGRST204 column errors", () => {
  assert.equal(
    isMissingColumnError(
      { code: "42703", message: "column orders.archived_at does not exist" },
      "archived_at",
    ),
    true,
  );
  assert.equal(
    isMissingColumnError(
      {
        code: "PGRST204",
        message: "Could not find the 'legacy_order_number' column of 'orders' in the schema cache",
      },
      "legacy_order_number",
    ),
    true,
  );
  assert.equal(
    isMissingColumnError(
      { code: "23505", message: "duplicate key value violates unique constraint" },
      "archived_at",
    ),
    false,
  );
  assert.equal(isMissingColumnError(null, "archived_at"), false);
});
