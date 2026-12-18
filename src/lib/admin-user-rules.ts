/** Only trusted authentication records may establish mailbox verification. */
export function assertVerifiedStaffEmail(
  target: { email_confirmed_at?: string | null },
  role: string,
): void {
  // Removing staff access must remain possible even for unverified accounts.
  if (role === "user") return;
  if (!target.email_confirmed_at || !Number.isFinite(Date.parse(target.email_confirmed_at))) {
    throw new Error("يجب أن يؤكد صاحب الحساب بريده الإلكتروني قبل منحه صلاحيات إدارية");
  }
}