import { describe, expect, it } from "vitest";
import { PASSWORD_MAX_BYTES, PASSWORD_MIN, passwordProblem } from "./password";

describe("passwordProblem (Change 9)", () => {
  it("accepts a long enough password typed the same twice", () => {
    const password = "a".repeat(PASSWORD_MIN);
    expect(passwordProblem(password, password)).toBeNull();
  });

  it("refuses one that is too short", () => {
    const short = "a".repeat(PASSWORD_MIN - 1);
    expect(passwordProblem(short, short)).toBe("tooShort");
  });

  it("refuses one over bcrypt's 72 bytes, which would otherwise be cut short in silence", () => {
    const long = "a".repeat(PASSWORD_MAX_BYTES + 1);
    expect(passwordProblem(long, long)).toBe("tooLong");
  });

  it("counts bytes, not characters: emoji fill the limit faster", () => {
    // Each of these is 4 bytes, so 19 of them fit and 20 do not.
    expect(passwordProblem("😀".repeat(18), "😀".repeat(18))).toBeNull();
    const over = "😀".repeat(19);
    expect(passwordProblem(over, over)).toBe("tooLong");
  });

  it("refuses two that do not match", () => {
    expect(passwordProblem("correct horse", "battery staple")).toBe("mismatch");
  });

  it("checks the length before the match, so a short pair says so", () => {
    expect(passwordProblem("abc", "xyz")).toBe("tooShort");
  });
});
