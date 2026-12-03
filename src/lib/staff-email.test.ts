import { describe, expect, it } from "vitest";
import { isStaffEmailDomain } from "./staff-email";

describe("isStaffEmailDomain", () => {
  it("accepts @hivaprod.com in any case", () => {
    expect(isStaffEmailDomain("ada@hivaprod.com")).toBe(true);
    expect(isStaffEmailDomain(" Ada@HivaProd.COM ")).toBe(true);
  });

  it("refuses other domains, look-alikes and subdomains", () => {
    for (const email of ["ada@gmail.com", "ada@xhivaprod.com", "ada@hivaprod.co", "ada@hivaprod.com.example.org", "ada@sub.hivaprod.com", "hivaprod.com@gmail.com", "a@hivaprod.com@gmail.com", "@hivaprod.com", ""]) {
      expect(isStaffEmailDomain(email), email).toBe(false);
    }
  });
});
