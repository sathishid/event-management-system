import { auth } from "@/auth";
import { query } from "@/server/db";
import { ApiError } from "@/server/http";
import { assertAdminAuthorization, assertSuperAdminAuthorization } from "@/server/policy";

export type AuthUser = import("@/server/policy").AuthorizationUser;

export async function getOptionalUser(): Promise<AuthUser | null> {
  const session = await auth();
  const email = session?.user?.email?.toLowerCase();
  if (!email) return null;
  const rows = await query<AuthUser>(
    `SELECT id, email, role, approved FROM app_users WHERE lower(email) = $1 LIMIT 1`,
    [email],
  );
  return rows[0] ?? null;
}

export async function requireUser(): Promise<AuthUser> {
  const user = await getOptionalUser();
  if (!user) throw new ApiError(401, "UNAUTHENTICATED", "Sign in with Google to continue.");
  return user;
}

export async function requireAdmin(): Promise<AuthUser> {
  const user = await requireUser();
  assertAdminAuthorization(user);
  return user;
}

export async function requireSuperAdmin(): Promise<AuthUser> {
  const user = await requireAdmin();
  assertSuperAdminAuthorization(user);
  return user;
}
