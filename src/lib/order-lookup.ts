/**
 * Pure helpers for safe order lookup (including legacy_order_number fallback)
 * and graceful degradation before schema migrations are applied.
 */

export type OrderLookupCandidate = {
  id: string;
  order_number: number;
  legacy_order_number?: number | null;
  phone: string;
  public_token?: string | null;
  user_id?: string | null;
  archived_at?: string | null;
};

export type OrderLookupCaller = {
  userId: string;
  isAdmin: boolean;
} | null;

export function isMissingColumnError(
  error: { code?: string | null; message?: string | null } | null | undefined,
  columnName: string,
): boolean {
  if (!error) return false;
  const code = String(error.code ?? "");
  const msg = String(error.message ?? "").toLowerCase();
  const col = columnName.toLowerCase();
  if (code === "42703" || code === "PGRST204") {
    return msg.includes(col) || msg.includes("column");
  }
  return msg.includes(col) && (msg.includes("does not exist") || msg.includes("could not find"));
}

/**
 * Selects the authorized non-archived order matching either the active
 * `order_number` or `legacy_order_number`.
 *
 * When both a current order and a renumbered order share a searched number,
 * only the candidate passing phone/token or account ownership checks can match,
 * with exact active `order_number` prioritized over `legacy_order_number`.
 */
export function selectAuthorizedOrderCandidate<T extends OrderLookupCandidate>(
  candidates: readonly T[],
  options: {
    orderNumber: number;
    phone?: string | undefined;
    token?: string | undefined;
    caller?: OrderLookupCaller | undefined;
    requirePhoneMatch?: boolean | undefined;
  },
  phonesMatchFn: (a: string, b: string) => boolean,
): { order: T; tokenOk: boolean } | null {
  const active = candidates.filter((row) => !row.archived_at);
  if (active.length === 0) return null;

  // Prioritize active order_number match over legacy_order_number match
  const ordered = [...active].sort((a, b) => {
    const aExact = a.order_number === options.orderNumber ? 0 : 1;
    const bExact = b.order_number === options.orderNumber ? 0 : 1;
    return aExact - bExact;
  });

  const normalizedToken = options.token?.trim().toLowerCase() ?? "";

  for (const row of ordered) {
    const matchesNumber =
      row.order_number === options.orderNumber ||
      (row.legacy_order_number != null && row.legacy_order_number === options.orderNumber);
    if (!matchesNumber) continue;

    const phoneOk = Boolean(options.phone && phonesMatchFn(row.phone, options.phone));
    if (options.requirePhoneMatch && !phoneOk) {
      continue;
    }

    const tokenOk = Boolean(
      normalizedToken &&
      row.public_token &&
      normalizedToken === row.public_token.toLowerCase() &&
      (!options.phone || phoneOk),
    );

    if (tokenOk) {
      return { order: row, tokenOk: true };
    }

    if (
      options.caller &&
      (options.caller.isAdmin || (row.user_id != null && row.user_id === options.caller.userId))
    ) {
      return { order: row, tokenOk: false };
    }
  }

  return null;
}
