import { describe, expect, it } from "vitest";
import { CONTACT_LIMITS, CONTACT_TOPICS, isContactTopic, messageLength, validateContact, type ContactInput } from "./contact";

const good: ContactInput = {
  name: "Ada Obi",
  email: "Ada@Example.com ",
  company: "Hivaprod Technologies",
  topic: "partnerships",
  message: "We'd like to sponsor your next event.",
  website: "",
};

describe("business enquiry form", () => {
  it("accepts a complete enquiry and tidies it for the API", () => {
    const r = validateContact({ ...good, name: "  Ada   Obi ", company: " Hivaprod   Technologies " });
    expect(r).toEqual({
      ok: true,
      body: { name: "Ada Obi", email: "ada@example.com", company: "Hivaprod Technologies", topic: "partnerships", message: "We'd like to sponsor your next event.", website: "" },
    });
  });

  it("names each field's problem", () => {
    const r = validateContact({ name: "A", email: "not-an-email", company: "", topic: "spam", message: "short", website: "" });
    expect(r).toEqual({ ok: false, errors: { name: "nameLength", email: "emailInvalid", topic: "topicMissing", message: "messageShort" } });
  });

  it("treats the company as optional but caps its length", () => {
    expect(validateContact({ ...good, company: "" }).ok).toBe(true);
    expect(validateContact({ ...good, company: "a".repeat(CONTACT_LIMITS.company) }).ok).toBe(true);
    expect(validateContact({ ...good, company: "a".repeat(CONTACT_LIMITS.company + 1) })).toEqual({ ok: false, errors: { company: "companyLong" } });
  });

  it("limits the message to 4,000 characters, counting an emoji as one", () => {
    expect(messageLength("🎉🎉")).toBe(2);
    expect(validateContact({ ...good, message: "🎉".repeat(4000) }).ok).toBe(true);
    expect(validateContact({ ...good, message: "a".repeat(4001) })).toEqual({ ok: false, errors: { message: "messageLong" } });
  });

  it("passes the honeypot through untouched (the API drops filled ones quietly)", () => {
    const r = validateContact({ ...good, website: "http://spam.example" });
    expect(r.ok && r.body.website).toBe("http://spam.example");
  });

  it("offers business topics only: customer support goes to the portal", () => {
    expect(CONTACT_TOPICS).toEqual(["partnerships", "sponsorship", "collaboration", "business", "other"]);
    expect(isContactTopic("sponsorship")).toBe(true);
    for (const gone of ["tickets", "refunds", "hosting", "account"]) expect(isContactTopic(gone)).toBe(false);
  });
});
