import { ADMIN_ROLES, STAFF_ROLES } from "@/lib/security/p0-guards";

type HasRoleRpcClient = {
  rpc: (
    fn: "has_role",
    args: {
      _user_id: string;
      _role: "admin" | "super_admin" | "editor" | "viewer" | "editor_add_only";
    },
  ) => PromiseLike<{ data: boolean | null }>;
};

export type AuthContextLike = {
  supabase: HasRoleRpcClient;
  userId: string;
};

/** Verifies the authenticated caller has either `super_admin` or `admin` role. */
export async function assertAdminContext(
  context: AuthContextLike,
  errorMessage = "غير مصرح",
): Promise<{ roles: string[] }> {
  const matched: string[] = [];
  for (const role of ADMIN_ROLES) {
    const { data } = await context.supabase.rpc("has_role", {
      _user_id: context.userId,
      _role: role,
    });
    if (data) matched.push(role);
  }
  if (matched.length === 0) {
    throw new Error(errorMessage);
  }
  return { roles: matched };
}

/** Verifies the authenticated caller has the `super_admin` role strictly. */
export async function assertSuperAdminContext(
  context: AuthContextLike,
  errorMessage = "هذه العملية مخصصة للمدير الأعلى (super_admin) فقط",
): Promise<void> {
  const { data } = await context.supabase.rpc("has_role", {
    _user_id: context.userId,
    _role: "super_admin",
  });
  if (!data) {
    throw new Error(errorMessage);
  }
}

/** Verifies the authenticated caller has any recognized staff role. */
export async function assertStaffContext(
  context: AuthContextLike,
  errorMessage = "غير مصرح",
): Promise<void> {
  for (const role of STAFF_ROLES) {
    const { data } = await context.supabase.rpc("has_role", {
      _user_id: context.userId,
      _role: role,
    });
    if (data) return;
  }
  throw new Error(errorMessage);
}
