// The business enquiry form: topics, limits and the checks made before the message goes to
// gventz-api (POST /v1/support/messages), which checks everything again. Pure, so the rules are
// unit-tested.

/**
 * Hivaprod's self-service support portal (owner's request, 2026-12-17). G-ventZ is one product
 * inside Hivaprod's Jira Service Management, so customers raise tickets there rather than emailing
 * an address: a ticket is tracked, routed to the G-ventZ queue and acknowledged. The website shows
 * this link instead of a support address. The form below is for business enquiries only.
 */
export const SUPPORT_PORTAL_URL = "https://hivaprod.atlassian.net/servicedesk/customer/";

// Business only since 2026-12-20: customer support goes through the portal above, so the topics
// here are the commercial ones, and every submission reaches Business Relations.
export const CONTACT_TOPICS = ["partnerships", "sponsorship", "collaboration", "business", "other"] as const;
export type ContactTopic = (typeof CONTACT_TOPICS)[number];

export const CONTACT_LIMITS = { name: { min: 2, max: 100 }, email: 254, company: 120, message: { min: 10, max: 4000 } } as const;

export type ContactInput = {
  name: string;
  email: string;
  company: string;
  topic: string;
  message: string;
  /** The hidden honeypot: people leave it empty. */
  website: string;
};

export type ContactField = "name" | "email" | "company" | "topic" | "message";
/** A field's problem, named after its message id (info.help.contact.errors.{error}). */
export type ContactError = "nameLength" | "emailInvalid" | "companyLong" | "topicMissing" | "messageShort" | "messageLong";

export type ContactBody = {
  name: string;
  email: string;
  company: string;
  topic: ContactTopic;
  message: string;
  website: string;
};

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export function isContactTopic(value: unknown): value is ContactTopic {
  return typeof value === "string" && (CONTACT_TOPICS as readonly string[]).includes(value);
}

/** Characters as people count them (an emoji is one), for the message counter and its limit. */
export function messageLength(message: string): number {
  return [...message.trim()].length;
}

/** The form's values, trimmed and checked: the body to send, or each field's problem. */
export function validateContact(input: ContactInput): { ok: true; body: ContactBody } | { ok: false; errors: Partial<Record<ContactField, ContactError>> } {
  const name = input.name.trim().replace(/\s+/g, " ");
  const email = input.email.trim().toLowerCase();
  const company = input.company.trim().replace(/\s+/g, " ");
  const message = input.message.trim();
  const errors: Partial<Record<ContactField, ContactError>> = {};
  const nameLength = [...name].length;
  if (nameLength < CONTACT_LIMITS.name.min || nameLength > CONTACT_LIMITS.name.max) errors.name = "nameLength";
  if (email.length > CONTACT_LIMITS.email || !EMAIL.test(email)) errors.email = "emailInvalid";
  if ([...company].length > CONTACT_LIMITS.company) errors.company = "companyLong";
  if (!isContactTopic(input.topic)) errors.topic = "topicMissing";
  const length = messageLength(message);
  if (length < CONTACT_LIMITS.message.min) errors.message = "messageShort";
  else if (length > CONTACT_LIMITS.message.max) errors.message = "messageLong";
  if (Object.keys(errors).length > 0) return { ok: false, errors };
  return { ok: true, body: { name, email, company, topic: input.topic as ContactTopic, message, website: input.website } };
}

