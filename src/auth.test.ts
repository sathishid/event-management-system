import { afterEach, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

afterEach(() => {
  vi.unstubAllEnvs();
  vi.resetModules();
});

it("redirects to the separate sign-in page instead of redirecting to itself", async () => {
  vi.stubEnv("AUTH_GOOGLE_ID", "test-client-id");
  vi.stubEnv("AUTH_GOOGLE_SECRET", "test-client-secret");
  vi.stubEnv("AUTH_SECRET", "test-session-secret-with-at-least-32-characters");
  vi.stubEnv("SUPER_ADMIN_EMAIL", "admin@gmail.com");
  vi.stubEnv("AUTH_TRUST_HOST", "true");

  const { GET } = await import("./app/api/auth/[...nextauth]/route");
  const response = await GET(new NextRequest("http://localhost:3000/api/auth/signin?callbackUrl=%2Fadmin"));

  expect(response.status).toBe(302);
  const location = new URL(response.headers.get("location")!, "http://localhost:3000");
  expect(location.pathname).toBe("/signin");
  expect(location.searchParams.get("callbackUrl")).toBe("http://localhost:3000/admin");
});
