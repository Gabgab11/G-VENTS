// Where to send someone after they sign in. Only same-site paths are allowed:
// anything else (other sites, "//host", "javascript:", backslash tricks) falls back to My tickets (D82: after sign-in, back where you were going, else My tickets).
export function safeNextPath(raw: string | null | undefined, fallback = "/my-tickets"): string {
  if (!raw) return fallback;
  if (!raw.startsWith("/") || raw.startsWith("//") || raw.includes("\\")) return fallback;
  // Reject control characters, which some browsers strip before parsing.
  if (/[\u0000-\u001f\u007f]/.test(raw)) return fallback;
  try {
    const url = new URL(raw, "https://g-vents.invalid");
    if (url.origin !== "https://g-vents.invalid") return fallback;
    return `${url.pathname}${url.search}${url.hash}`;
  } catch {
    return fallback;
  }
}

/** The admin dashboard's own sign-in page. Staff only, so it has no sign-up or Google. */
export const ADMIN_SIGN_IN = "/admin/sign-in";

const isAdminPath = (path: string) => path === "/admin" || path.startsWith("/admin/") || path.startsWith("/admin?");

/**
 * The sign-in page for a signed-out visitor heading to `next`: the admin sign-in for the admin
 * dashboard, the public one for everything else. `next` is kept (when it's a safe same-site path)
 * so sign-in returns there; extra query values (like reason=idle) go first.
 */
export function signInPath(next: string | null | undefined, extra: Record<string, string> = {}): string {
  const params = new URLSearchParams(extra);
  const safe = next ? safeNextPath(next, "") : "";
  const admin = safe !== "" && isAdminPath(safe);
  if (safe && safe !== "/" && !safe.startsWith("/sign-in") && !safe.startsWith("/sign-up") && !safe.startsWith(ADMIN_SIGN_IN)) params.set("next", safe);
  const query = params.toString();
  return `${admin ? ADMIN_SIGN_IN : "/sign-in"}${query ? `?${query}` : ""}`;
}
