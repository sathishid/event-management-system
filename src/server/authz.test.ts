import { describe, expect, it } from "vitest";
import { ApiError } from "./http";
import {
  assertAdminAuthorization,
  assertSuperAdminAuthorization,
  type AuthorizationUser,
} from "./policy";

const user = (role: AuthorizationUser["role"], approved: boolean): AuthorizationUser => ({
  id: "00000000-0000-4000-8000-000000000001",
  email: "person@gmail.com",
  role,
  approved,
});

describe("server authorization policies", () => {
  it("allows registered users but denies pending users from admin operations", () => {
    expect(() => assertAdminAuthorization(user("user", true))).toThrowError(ApiError);
    expect(() => assertAdminAuthorization(user("admin", false))).toThrowError(ApiError);
    expect(() => assertAdminAuthorization(user("admin", true))).not.toThrow();
  });

  it("reserves super-admin operations for the approved seeded super admin", () => {
    expect(() => assertSuperAdminAuthorization(user("admin", true))).toThrowError(/super administrator/i);
    expect(() => assertSuperAdminAuthorization(user("super_admin", false))).toThrowError(ApiError);
    expect(() => assertSuperAdminAuthorization(user("super_admin", true))).not.toThrow();
  });
});
