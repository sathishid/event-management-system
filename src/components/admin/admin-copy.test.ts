import { describe, expect, it } from "vitest";
import { adminErrorText, adminText } from "./admin-copy";

describe("admin translations", () => {
  it("translates known validation errors and preserves API-provided details", () => {
    expect(adminErrorText("ta", "Event title is required.")).toBe(
      "நிகழ்வின் தலைப்பு தேவை.",
    );
    expect(adminErrorText("ta", "The event could not be saved: 409")).toBe(
      "The event could not be saved: 409",
    );
  });

  it("interpolates dynamic content in the selected language", () => {
    expect(adminText("ta", "scoreFor", { name: "Meena" })).toBe(
      "Meenaக்கான மதிப்பெண்",
    );
    expect(adminText("en", "scoreFor", { name: "Meena" })).toBe(
      "Score for Meena",
    );
  });
});
