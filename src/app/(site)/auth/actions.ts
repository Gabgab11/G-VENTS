"use server";

import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { getTranslations } from "next-intl/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { env } from "@/lib/env";
import { safeNextPath } from "@/lib/redirect";
import { syncLanguageAfterSignIn } from "@/i18n/sync";
import { isStaffEmailDomain } from "@/lib/staff-email";
import { PASSWORD_MAX_BYTES, PASSWORD_MIN, type SetPasswordResult } from "@/lib/password";
import { api } from "@/lib/api/server";
import { ApiError } from "@/lib/api/problem";
import {
  isAuthMode,
  isSixDigitCode,
  normalizeEmail,
  sendFailure,
  sendFailureReasonKey,
  verifyFailure,
  verifyFailureKey,
  type AuthFailure,
  type AuthMode,
  type SendCodeResult,
  type VerifyCodeResult,
} from "@/lib/email-code";

// Sign-in runs on the server: the browser only talks to this site, never to Supabase (the CSP's
// connect-src is 'self'). Supabase sets the session cookie through the server client. Messages come
// back already translated into the reader's language (shared.emailCode.*, auth.screen.*).

/**
 * Ends the session on this device only ("Sign out of all devices" on /account ends every session).
 * No redirect here: a server-action redirect is a soft navigation that keeps the browser's cached
 * session, so the header still looked signed in. The caller (useSignOut) reloads onto /sign-in.
 */
export async function signOut(): Promise<void> {
  const supabase = await createSupabaseServerClient();
  await supabase.auth.signOut({ scope: "local" });
  revalidatePath("/", "layout");
}

/**
 * Emails a 6-digit code. Log in sends codes to existing accounts only; sign up creates the account
 * (unconfirmed until the code is entered). Both Supabase templates, "Magic link" and "Confirm
 * signup", must carry {{ .Token }}, or new accounts get a link instead of a code.
 */
export async function sendEmailCode(input: { email: unknown; mode: unknown; captchaToken?: unknown; admin?: unknown }): Promise<SendCodeResult> {
  const email = normalizeEmail(input.email);
  const t = await getTranslations();
  if (!email) return { ok: false, reason: "invalid", message: t(sendFailureReasonKey("invalid")) };
  // The admin sign-in sends codes to staff addresses only (English, like the admin pages, D69).
  // A convenience: the API still refuses admin access, invitations and staff status to any other
  // address, however someone signs in.
  if (input.admin === true && !isStaffEmailDomain(email)) {
    return { ok: false, reason: "invalid", message: "Use your @hivaprod.com staff address to sign in to the admin dashboard." };
  }
  const mode: AuthMode = isAuthMode(input.mode) ? input.mode : "signin";
  const captchaToken = typeof input.captchaToken === "string" && input.captchaToken.length <= 4096 ? input.captchaToken : undefined;

  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.auth.signInWithOtp({
    email,
    options: { shouldCreateUser: mode === "signup", ...(captchaToken ? { captchaToken } : {}) },
  });
  if (!error) return { ok: true };
  const failure = sendFailure(error, mode);
  if (failure.reason === "failed") console.error(`[auth] send code: ${error.status ?? "?"} ${error.code ?? "?"}`);
  return { ...failure, message: t(sendFailureReasonKey(failure.reason)) };
}

/** Checks the code. On success the session cookie is set and the email counts as verified. */
export async function verifyEmailCode(input: { email: unknown; code: unknown }): Promise<VerifyCodeResult> {
  const email = normalizeEmail(input.email);
  const t = await getTranslations();
  const failed = (error: AuthFailure) => ({ ...verifyFailure(error), message: t(verifyFailureKey(error)) });
  if (!email || !isSixDigitCode(input.code)) return failed({});
  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.auth.verifyOtp({ email, token: input.code, type: "email" });
  if (error) return failed(error);
  await syncLanguageAfterSignIn();
  revalidatePath("/", "layout");
  return { ok: true };
}

/** The Google consent URL. The PKCE verifier goes in a cookie; /auth/callback finishes sign-in. */
export async function startGoogleSignIn(next: unknown): Promise<{ url: string } | { error: string }> {
  const incoming = await headers();
  // Prefer the Origin header — Next.js verifies it against Host for Server Actions, so it can't be
  // spoofed here — and fall back to the configured site URL, never the request Host header (a client
  // can set Host, which could steer the OAuth redirectTo). Security review 2026-11-26, Low 4.
  const origin = incoming.get("origin") ?? env.siteUrl;
  const callback = new URL("/auth/callback", origin);
  callback.searchParams.set("next", safeNextPath(typeof next === "string" ? next : null));
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.auth.signInWithOAuth({
    provider: "google",
    options: { redirectTo: callback.toString(), skipBrowserRedirect: true },
  });
  if (error || !data.url) return { error: (await getTranslations("auth.screen"))("googleUnavailable") };
  return { url: data.url };
}

/**
 * Change 9: sets the password for the signed-in account. Accounts made before passwords existed
 * sign in with an email code and are then sent here before they can do anything else
 * (gventz-api refuses everything else with auth.password_setup_required until it is done).
 *
 * Supabase stays server-side like every other call here: the browser posts to this action, never to
 * Supabase. Nothing is sent to gventz-api -- it reads the real state through public.has_password.
 */
export async function setPassword(input: { password: unknown; confirm: unknown }): Promise<SetPasswordResult> {
  const t = await getTranslations("auth.setPassword");
  const password = typeof input.password === "string" ? input.password : "";
  const confirm = typeof input.confirm === "string" ? input.confirm : "";
  if (password.length < PASSWORD_MIN) return { ok: false, message: t("tooShort", { min: PASSWORD_MIN }) };
  // bcrypt only uses the first 72 bytes, so a longer one would silently be cut short.
  if (new TextEncoder().encode(password).length > PASSWORD_MAX_BYTES) return { ok: false, message: t("tooLong") };
  if (password !== confirm) return { ok: false, message: t("mismatch") };

  try {
    // gventz-api sets it in Supabase itself and records that it did, which is what lifts the
    // auth.password_setup_required gate. It can't trust us to say the password was set, because
    // Supabase can't be asked afterwards whether one is real.
    await (await api()).POST("/v1/me/password", { body: { password } });
  } catch (error) {
    if (error instanceof ApiError && error.status === 401) return { ok: false, message: t("signedOut") };
    if (error instanceof ApiError && error.code === "account.password_too_short") return { ok: false, message: t("tooShort", { min: PASSWORD_MIN }) };
    if (error instanceof ApiError && error.code === "account.password_too_long") return { ok: false, message: t("tooLong") };
    if (!(error instanceof ApiError)) console.error("[auth] set password", error);
    return { ok: false, message: t("failed") };
  }
  revalidatePath("/", "layout");
  return { ok: true };
}
