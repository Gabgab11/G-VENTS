import { describe, expect, it } from "vitest";
import { passwordChangeProblem } from "./password";

describe("passwordChangeProblem: what gventz-api said about a password change", () => {
  it("names a wrong or missing current password, never a generic failure", () => {
    expect(passwordChangeProblem({ status: 400, code: "auth.current_password_wrong" })).toBe("currentWrong");
    expect(passwordChangeProblem({ status: 403, code: "auth.current_password_required" })).toBe("currentRequired");
  });

  it("names a first password that needs a fresh sign-in, and a breached password (audit 2026-12-11)", () => {
    expect(passwordChangeProblem({ status: 403, code: "auth.recent_sign_in_required" })).toBe("recentSignIn");
    expect(passwordChangeProblem({ status: 422, code: "account.password_breached" })).toBe("breached");
  });

  it("names the captcha, the limits and the length rules", () => {
    expect(passwordChangeProblem({ status: 400, code: "auth.captcha_failed" })).toBe("captcha");
    expect(passwordChangeProblem({ status: 429, code: "rate_limit.exceeded" })).toBe("tooMany");
    expect(passwordChangeProblem({ status: 503, code: "auth.busy" })).toBe("tooMany");
    expect(passwordChangeProblem({ status: 429 })).toBe("tooMany");
    expect(passwordChangeProblem({ status: 400, code: "account.password_too_short" })).toBe("tooShort");
    expect(passwordChangeProblem({ status: 400, code: "account.password_too_long" })).toBe("tooLong");
  });

  it("treats anything else, or no answer, as a failure to retry", () => {
    expect(passwordChangeProblem({ status: 503, code: "auth.unavailable" })).toBe("failed");
    expect(passwordChangeProblem({ status: 500 })).toBe("failed");
    expect(passwordChangeProblem(null)).toBe("failed");
  });
});
