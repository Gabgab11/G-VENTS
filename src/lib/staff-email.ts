// The only email domains G-ventZ staff can have (owner's request, 2026-12-03). The API decides
// (STAFF_EMAIL_DOMAINS in gventz-api: staff guard, invitations, and staff.admin_only on hosting
// and tickets); this copy lets the admin sign-in refuse other addresses before sending a code.
// Keep the two lists the same.

export const STAFF_EMAIL_DOMAINS: readonly string[] = ["hivaprod.com"];

/** Exact domain match: no subdomains, and look-alikes such as xhivaprod.com don't count. */
export function isStaffEmailDomain(email: string): boolean {
  const normalized = email.trim().toLowerCase();
  const at = normalized.lastIndexOf("@");
  if (at < 1 || normalized.indexOf("@") !== at) return false;
  return STAFF_EMAIL_DOMAINS.includes(normalized.slice(at + 1));
}
