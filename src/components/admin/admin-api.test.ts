import { afterEach, describe, expect, it, vi } from "vitest";
import {
  adminRequest,
  AdminApiError,
  formatKolkataInput,
  kolkataInputToIso,
} from "./admin-api";

afterEach(() => vi.unstubAllGlobals());

describe("admin API failure handling", () => {
  it.each([
    [401, "unauthenticated"],
    [403, "forbidden"],
    [503, "unavailable"],
  ] as const)("classifies HTTP %i as %s", async (status, kind) => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        new Response(
          JSON.stringify({ error: { message: "Request rejected." } }),
          { status, headers: { "Content-Type": "application/json" } },
        ),
      ),
    );

    await expect(adminRequest("/api/admin/events")).rejects.toMatchObject({
      name: "AdminApiError",
      status,
      kind,
      message: "Request rejected.",
    } satisfies Partial<AdminApiError>);
  });
});

describe("Asia/Kolkata event time conversion", () => {
  it("converts entered group time to UTC and back", () => {
    const iso = kolkataInputToIso("2026-12-17T09:00");
    expect(iso).toBe("2026-12-17T03:30:00.000Z");
    expect(formatKolkataInput(iso)).toBe("2026-12-17T09:00");
  });

  it("rejects an invalid calendar date", () => {
    expect(() => kolkataInputToIso("2026-02-30T09:00")).toThrow(
      "Enter a valid date and time.",
    );
  });
});
