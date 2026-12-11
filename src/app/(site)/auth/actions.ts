"use server";

import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { getTranslations } from "next-intl/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { env } from "@/lib/env";
import { safeNextPath } from "@/lib/redirect";
import { syncLanguageAfterSignIn } from "@/i18n/sync";
import { isStaffEmailDomain } from "@/lib/staff-email";
import { PASSWORD_MAX_BYTES, PASSWORD_MIN, passwordProblem, type SetPasswordResult } from "@/lib/password";
import { api, data } from "@/lib/api/server";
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
 * Emails a 6-digit code to log in. Log in sends codes to existing accounts only; the admin screen
 * may create the account (mode "signup"), as a newly added staff address needs to get in. Both Supabase templates, "Magic link" and "Confirm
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

  // Log in by code works for every account, with or without a password (2026-12-10: password,
  // emailed code and Google are three equal ways in). Sign up goes through startSignUp instead.
  const result = await deliverCode(email, mode, captchaToken);
  // Never say whether an address has an account (audit 2026-12-11, S4): an unknown address gets the
  // same answer as a known one, and the screen says "if there's an account, we sent a code".
  if (!result.ok && result.reason === "no_account" && mode === "signin") return { ok: true };
  return result;
}

/** Sends the 6-digit code. Only reached once anything the account needs first has been given. */
async function deliverCode(email: string, mode: AuthMode, captchaToken?: string): Promise<SendCodeResult> {
  const t = await getTranslations();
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
 * Sets the password for the signed-in account: from /set-password (adding one, or when sign-up
 * couldn't save it) and /reset-password (after the emailed link). A password is optional
 * (2026-12-10): code and Google sign-in work without one.
 *
 * The password goes to gventz-api, which sets it in Supabase and records that it did. Replacing an
 * existing one needs a fresh sign-in by code or reset link (or the current password, on /account).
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
    // An existing password is replaced only right after a reset link or emailed code (gventz-api).
    if (error instanceof ApiError && error.code === "auth.current_password_required") return { ok: false, message: t("proofNeeded") };
    if (error instanceof ApiError && error.code === "auth.recent_sign_in_required") return { ok: false, message: t("proofNeeded") };
    if (error instanceof ApiError && error.code === "account.password_breached") return { ok: false, message: t("breached") };
    if (error instanceof ApiError && error.code === "account.password_too_short") return { ok: false, message: t("tooShort", { min: PASSWORD_MIN }) };
    if (error instanceof ApiError && error.code === "account.password_too_long") return { ok: false, message: t("tooLong") };
    if (!(error instanceof ApiError)) console.error("[auth] set password", error);
    return { ok: false, message: t("failed") };
  }
  revalidatePath("/", "layout");
  return { ok: true };
}

/**
 * Counts a password attempt with gventz-api (per address and per client IP). Fails closed (audit
 * 2026-12-11, S8): if the attempt can't be counted, the password isn't checked, so guessing is never
 * unlimited. Code and Google sign-in don't go through this and keep working.
 */
async function passwordAttemptAllowed(email: string): Promise<"ok" | "rate_limited" | "unavailable"> {
  try {
    await (await api({ anonymous: true })).POST("/v1/auth/password-attempt", { body: { email } });
    return "ok";
  } catch (error) {
    if (error instanceof ApiError && error.status === 429) return "rate_limited";
    console.error(`[auth] password attempt limit unavailable: ${error instanceof ApiError ? error.status : "network"}`);
    return "unavailable";
  }
}

const tokenOf = (v: unknown) => (typeof v === "string" && v && v.length <= 4096 ? v : undefined);

/**
 * Log in with email and password (2026-12-10). The session cookie is set here, through the server
 * client: the browser never talks to Supabase. Each attempt is counted by gventz-api first (and not
 * made if it can't be counted), and Supabase checks the captcha. A wrong password and an unknown
 * address get the same answer, so this never tells anyone which addresses have accounts.
 */
export async function signInWithPassword(input: { email: unknown; password: unknown; captchaToken?: unknown }): Promise<SendCodeResult> {
  const email = normalizeEmail(input.email);
  const password = typeof input.password === "string" ? input.password : "";
  const t = await getTranslations();
  if (!email) return { ok: false, reason: "invalid", message: t(sendFailureReasonKey("invalid")) };
  if (!password) return { ok: false, reason: "invalid", message: t("auth.password.required") };
  const allowed = await passwordAttemptAllowed(email);
  if (allowed === "rate_limited") return { ok: false, reason: "rate_limited", message: t(sendFailureReasonKey("rate_limited")) };
  if (allowed === "unavailable") return { ok: false, reason: "failed", message: t("auth.password.unavailable") };

  const captchaToken = tokenOf(input.captchaToken);
  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.auth.signInWithPassword({ email, password, ...(captchaToken ? { options: { captchaToken } } : {}) });
  if (error) {
    const code = error.code ?? "";
    if (code === "invalid_credentials" || /invalid login credentials/i.test(error.message)) {
      return { ok: false, reason: "invalid", message: t("auth.password.wrong") };
    }
    if (error.status === 429 || code === "over_request_rate_limit") return { ok: false, reason: "rate_limited", message: t(sendFailureReasonKey("rate_limited")) };
    if (code === "captcha_failed" || /captcha/i.test(error.message)) return { ok: false, reason: "captcha", message: t(sendFailureReasonKey("captcha")) };
    console.error(`[auth] password sign-in: ${error.status ?? "?"} ${code || "?"}`);
    return { ok: false, reason: "failed", message: t(sendFailureReasonKey("failed")) };
  }
  await syncLanguageAfterSignIn();
  revalidatePath("/", "layout");
  return { ok: true };
}

/**
 * Sign up, step 1 (2026-12-10): checks the chosen password and emails the 6-digit code. The
 * password is NOT sent anywhere yet: the browser keeps it until the code is entered, so an address
 * nobody confirmed never gets a password. Supabase creates the account unconfirmed.
 */
export async function startSignUp(input: { email: unknown; password: unknown; confirm: unknown; captchaToken?: unknown }): Promise<SendCodeResult> {
  const email = normalizeEmail(input.email);
  const t = await getTranslations();
  if (!email) return { ok: false, reason: "invalid", message: t(sendFailureReasonKey("invalid")) };
  const problem = passwordProblem(typeof input.password === "string" ? input.password : "", typeof input.confirm === "string" ? input.confirm : "");
  if (problem) return { ok: false, reason: "invalid", message: t(`auth.setPassword.${problem}`, { min: PASSWORD_MIN }) };
  return deliverCode(email, "signup", tokenOf(input.captchaToken));
}

/**
 * Sign up, step 2: the code confirms the address and signs in; then the password chosen in step 1
 * is saved through gventz-api (the only place passwords are set, so profiles.password_set_at is
 * true). An address that already had an account and a password keeps its password: signing up
 * again with the code only signs in, it doesn't replace anything.
 *
 * `passwordSaved: false` means signed in but the password wasn't saved; the screen then sends the
 * person to /set-password to try again.
 */
export async function finishSignUp(input: { email: unknown; code: unknown; password: unknown }): Promise<VerifyCodeResult | { ok: true; passwordSaved: boolean }> {
  const verified = await verifyEmailCode({ email: input.email, code: input.code });
  if (!verified.ok) return verified;
  const password = typeof input.password === "string" ? input.password : "";
  if (passwordProblem(password, password)) return { ok: true, passwordSaved: false };
  try {
    const client = await api();
    const me = await client.GET("/v1/me").then(data);
    if (me.passwordSet) return { ok: true, passwordSaved: true };
    await client.POST("/v1/me/password", { body: { password } });
    return { ok: true, passwordSaved: true };
  } catch (error) {
    if (!(error instanceof ApiError)) console.error("[auth] sign-up password", error);
    return { ok: true, passwordSaved: false };
  }
}

/**
 * Change 9: emails a password-reset link. The link returns through /auth/callback (the same
 * exchange Google uses), which sets a session and sends them to /reset-password to choose a new one.
 *
 * Always reports success, even for an address with no account: answering differently would turn this
 * into a way to find out who has an account here.
 */
export async function sendPasswordReset(input: { email: unknown; captchaToken?: unknown }): Promise<SendCodeResult> {
  const email = normalizeEmail(input.email);
  const t = await getTranslations();
  if (!email) return { ok: false, reason: "invalid", message: t(sendFailureReasonKey("invalid")) };
  const captchaToken = typeof input.captchaToken === "string" && input.captchaToken.length <= 4096 ? input.captchaToken : undefined;

  // Prefer the Origin header (Next verifies it against Host for Server Actions, so it can't be
  // spoofed) and fall back to the configured site URL, never the request Host header.
  const incoming = await headers();
  const origin = incoming.get("origin") ?? env.siteUrl;
  const redirectTo = new URL("/auth/callback", origin);
  redirectTo.searchParams.set("next", "/reset-password");

  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.auth.resetPasswordForEmail(email, {
    redirectTo: redirectTo.toString(),
    ...(captchaToken ? { captchaToken } : {}),
  });
  if (error) {
    // A captcha or rate-limit refusal is the sender's problem to fix, so it is worth saying.
    const code = error.code ?? "";
    if (code === "captcha_failed" || /captcha/i.test(error.message)) {
      return { ok: false, reason: "captcha", message: t(sendFailureReasonKey("captcha")) };
    }
    if (error.status === 429 || code === "over_email_send_rate_limit" || code === "over_request_rate_limit") {
      return { ok: false, reason: "rate_limited", message: t(sendFailureReasonKey("rate_limited")) };
    }
    // Anything else (including "no such user") is logged and still reported as sent.
    console.error(`[auth] password reset: ${error.status ?? "?"} ${code}`);
  }
  return { ok: true };
}
