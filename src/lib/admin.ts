import "server-only";

import { notFound, redirect } from "next/navigation";
import { api } from "@/lib/api/server";
import { ApiError } from "@/lib/api/problem";
import { formatMinor } from "@/lib/money";
import { signInPath } from "@/lib/redirect";

export { formatMinor };

// G-ventZ admin dashboard (Change 2, FR-21). The API is the gatekeeper: non-staff get 404 (the
// pages say "not found" too, so the admin area isn't revealed), staff without two-step sign-in get
// 403 auth.mfa_required and are sent to confirm with their authenticator app, then come back.

export async function adminCall<T>(work: () => Promise<T>, returnTo: string): Promise<T> {
  try {
    return await work();
  } catch (error) {
    if (error instanceof ApiError) {
      if (error.status === 404) {
        // Not staff (yet): someone with an open invitation is sent to accept it instead of "not found".
        const invited = await hasStaffInvite();
        if (invited) redirect("/admin/invite");
        notFound();
      }
      if (error.code === "auth.mfa_required") redirect(`/host/settings/security?next=${encodeURIComponent(returnTo)}`);
      // Staff reach the dashboard with the emailed code, not a password (gventz-api, audit 2026-12-11).
      if (error.code === "staff.code_sign_in_required") redirect(`/admin/sign-in?next=${encodeURIComponent(returnTo)}&reason=code`);
      if (error.status === 401) redirect(signInPath(returnTo));
    }
    throw error;
  }
}

/** "₦2,500.00 · $40.00", or "—" when there is nothing. */
export function formatMoneyList(list: { currency: string; amountMinor: number }[]): string {
  const shown = list.filter((m) => m.amountMinor !== 0);
  return shown.length ? shown.map((m) => formatMinor(m.amountMinor, m.currency)).join(" · ") : "—";
}

export function formatDate(iso: string | null | undefined, withTime = false): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleString("en-GB", { day: "numeric", month: "short", year: "numeric", ...(withTime ? { hour: "2-digit", minute: "2-digit" } : {}), timeZone: "Africa/Lagos" });
}

/**
 * One CSV cell. Quotes when needed, and neutralises spreadsheet formulas: a value starting with
 * = + - @ (or a tab/return) gets a leading apostrophe, so opening the export can't run a formula
 * typed into an event title or a name (CSV injection).
 */
export function csvCell(value: unknown): string {
  let s = value === null || value === undefined ? "" : String(value);
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export function toCsv(header: string[], rows: unknown[][]): string {
  return [header, ...rows].map((r) => r.map(csvCell).join(",")).join("\r\n") + "\r\n";
}

async function hasStaffInvite(): Promise<boolean> {
  try {
    const res = await (await api()).GET("/v1/me/staff-invite");
    return !!res.data;
  } catch {
    return false;
  }
}
