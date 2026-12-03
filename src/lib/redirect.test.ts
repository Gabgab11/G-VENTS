import { describe, expect, it } from "vitest";
import { safeNextPath, signInPath } from "./redirect";

describe("safeNextPath", () => {
  it("keeps same-site paths, including query and hash", () => {
    expect(safeNextPath("/e/lagos-tech-abc12")).toBe("/e/lagos-tech-abc12");
    expect(safeNextPath("/dashboard/1?tab=guests#top")).toBe("/dashboard/1?tab=guests#top");
  });

  it("falls back when there is no value", () => {
    expect(safeNextPath(null)).toBe("/my-tickets");
    expect(safeNextPath("")).toBe("/my-tickets");
    expect(safeNextPath(undefined, "/")).toBe("/");
  });

  it.each([
    "javascript:alert(document.cookie)",
    "JavaScript:alert(1)",
    "https://evil.example",
    "//evil.example",
    "/\\evil.example",
    "\\\\evil.example",
    "/\t/evil.example",
    "data:text/html,hi",
    "dashboard",
  ])("rejects %s", (input) => {
    expect(safeNextPath(input)).toBe("/my-tickets");
  });
});

describe("signInPath", () => {
  it("sends the admin dashboard to its own sign-in, and comes back", () => {
    expect(signInPath("/admin")).toBe("/admin/sign-in?next=%2Fadmin");
    expect(signInPath("/admin/orders?page=2")).toBe("/admin/sign-in?next=%2Fadmin%2Forders%3Fpage%3D2");
    expect(signInPath("/admin/sign-in")).toBe("/admin/sign-in");
  });

  it("uses the public sign-in for everything else", () => {
    expect(signInPath("/host/events/abc")).toBe("/sign-in?next=%2Fhost%2Fevents%2Fabc");
    expect(signInPath("/administrator")).toBe("/sign-in?next=%2Fadministrator");
    expect(signInPath("/")).toBe("/sign-in");
    expect(signInPath(null)).toBe("/sign-in");
    expect(signInPath("/sign-in?next=/x")).toBe("/sign-in");
  });

  it("drops an unsafe next instead of following it", () => {
    expect(signInPath("https://evil.example/admin")).toBe("/sign-in");
    expect(signInPath("//evil.example/admin")).toBe("/sign-in");
  });

  it("puts extra values first", () => {
    expect(signInPath("/admin", { reason: "idle" })).toBe("/admin/sign-in?reason=idle&next=%2Fadmin");
  });
});
