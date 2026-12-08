import "server-only";

import { cache } from "react";
import { notFound, redirect } from "next/navigation";
import type { User } from "@supabase/supabase-js";
import { api, data } from "@/lib/api/server";
import { ApiError } from "@/lib/api/problem";
import type { components } from "@/lib/api/schema";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { isUuid } from "@/lib/forms";
import { signInPath } from "@/lib/redirect";

export type EventRole = "owner" | "admin" | "editor" | "checkin" | "finance" | "viewer";
export type EventDashboard = components["schemas"]["EventDashboardDto"];

export const SET_PASSWORD_PATH = "/set-password";

/**
 * Change 9: whether this account has a password. Accounts made before passwords existed have none,
 * so they are sent to the set-password page before they can do anything else. Loaded once per
 * request however many components ask.
 *
 * Fails open: if /v1/me can't be read we let the person through rather than trapping them on the
 * set-password page over a blip. gventz-api's own gate is the real enforcement.
 */
const hasPassword = cache(async (): Promise<boolean> => {
  try {
    return (await (await api()).GET("/v1/me").then(data)).passwordSet;
  } catch (error) {
    // The API refusing with this code is itself proof there is no password.
    if (error instanceof ApiError && error.code === "auth.password_setup_required") return false;
    return true;
  }
});

// Signed-in user (Supabase is used for sign-in only), or a redirect to sign-in that comes back.
// Without a password the person is sent to the set-password page first (Change 9); the page itself
// passes allowWithoutPassword so it doesn't send them to itself for ever.
export async function requireUser(returnTo: string, opts: { allowWithoutPassword?: boolean } = {}): Promise<{ user: User }> {
  const supabase = await createSupabaseServerClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect(signInPath(returnTo));
  if (!opts.allowWithoutPassword && !(await hasPassword())) {
    redirect(`${SET_PASSWORD_PATH}?next=${encodeURIComponent(returnTo)}`);
  }
  return { user };
}

/**
 * The event as its team sees it, from gventz-api: details, the caller's role and permissions, and
 * the counts. Anyone without a role gets a 404, so the page doesn't reveal the event exists (the
 * API answers 404 too). Loaded once per request however many components ask.
 */
export const requireEvent = cache(async (eventId: string): Promise<EventDashboard> => {
  if (!isUuid(eventId)) notFound();
  await requireUser(`/host/events/${eventId}`);
  try {
    return data(await (await api()).GET("/v1/events/{id}", { params: { path: { id: eventId } } }));
  } catch (error) {
    if (error instanceof ApiError && (error.status === 404 || error.status === 403)) notFound();
    throw error;
  }
});

export function can(event: EventDashboard, permission: string): boolean {
  return event.permissions.includes(permission);
}
