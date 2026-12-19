import { describe, expect, it } from "vitest";
import { isEventOpen } from "./events";

describe("isEventOpen", () => {
  it("allows submissions before the event end and rejects at the end boundary", () => {
    const endsAt = new Date("2026-12-17T18:00:00.000Z");

    expect(isEventOpen(endsAt, new Date("2026-12-17T17:59:59.999Z"))).toBe(true);
    expect(isEventOpen(endsAt, endsAt)).toBe(false);
    expect(isEventOpen(endsAt, new Date("2026-12-17T18:00:00.001Z"))).toBe(false);
  });
});
