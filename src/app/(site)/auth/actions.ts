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

  // Change 9: an account that has a password must give it before it gets a code, or the password
  // step would be no more than a screen anyone could skip by calling this action directly. The
  // password flow checks the password and then calls deliverCode below, which has no such guard.
  if (mode === "signin" && input.admin !== true && (await passwordRequired({ email })).required) {
    return { ok: false, reason: "invalid", message: t("auth.password.required") };
  }
  return deliverCode(email, mode, captchaToken);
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

/**
 * Change 9: does this address sign in with a password? Asked by the sign-in screen after the email
 * is typed, so it can show the password box only for accounts that have one. Accounts made before
 * passwords existed, Google accounts and unknown addresses all answer false and go to the code.
 * gventz-api rate limits it and never says whether the account exists.
 */
export async function passwordRequired(input: { email: unknown }): Promise<{ required: boolean }> {
  const email = normalizeEmail(input.email);
  if (!email) return { required: false };
  try {
    const { required } = await (await api({ anonymous: true })).POST("/v1/auth/password-required", { body: { email } }).then(data);
    return { required };
  } catch (error) {
    // Never block sign-in because this lookup failed: fall back to the code on its own.
    if (!(error instanceof ApiError)) console.error("[auth] password required", error);
    return { required: false };
  }
}

/**
 * Change 9: checks the password, then emails the code. Both are needed to sign in, so the password
 * is only a gate here -- the session is created later by verifyEmailCode.
 *
 * The check goes straight to Supabase's token endpoint rather than through the session client, so a
 * correct password does NOT write a session cookie on its own: without the code, nobody is signed in.
 */
export async function verifyPasswordAndSendCode(input: {
  email: unknown;
  password: unknown;
  mode?: unknown;
  /** Turnstile token for the password check itself. */
  captchaToken?: unknown;
  /** A second, fresh token for the code that follows: a Turnstile token is only good once. */
  codeCaptchaToken?: unknown;
}): Promise<SendCodeResult> {
  const email = normalizeEmail(input.email);
  const password = typeof input.password === "string" ? input.password : "";
  const t = await getTranslations();
  if (!email || !password) return { ok: false, reason: "invalid", message: t("auth.password.required") };
  const token = (v: unknown) => (typeof v === "string" && v.length <= 4096 && v ? v : undefined);
  const captchaToken = token(input.captchaToken);

  // Change 9: count the attempt before checking it, so guessing is limited by our own API (per
  // address and per client IP) and not only by Supabase. 429 means too many; nothing is locked out.
  try {
    await (await api({ anonymous: true })).POST("/v1/auth/password-attempt", { body: { email } });
  } catch (error) {
    if (error instanceof ApiError && error.status === 429) {
      return { ok: false, reason: "rate_limited", message: t(sendFailureReasonKey("rate_limited")) };
    }
    // The limiter being unreachable must not stop people signing in; Supabase still limits too.
    if (!(error instanceof ApiError)) console.error("[auth] password attempt limit", error);
  }

  let res: Response;
  let body: Record<string, unknown> = {};
  try {
    res = await fetch(`${env.supabaseUrl}/auth/v1/token?grant_type=password`, {
      method: "POST",
      headers: { apikey: env.supabaseAnonKey, "content-type": "application/json" },
      // Supabase takes the captcha token here, not as a header (gotrue_meta_security).
      body: JSON.stringify({ email, password, ...(captchaToken ? { gotrue_meta_security: { captcha_token: captchaToken } } : {}) }),
      signal: AbortSignal.timeout(10_000),
    });
    body = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  } catch {
    return { ok: false, reason: "failed", message: t(sendFailureReasonKey("failed")) };
  }

  // The password was right; now the code, which is what actually signs them in.
  if (res.ok) return deliverCode(email, isAuthMode(input.mode) ? input.mode : "signin", token(input.codeCaptchaToken));

  // Only a genuinely wrong password is reported as one. Anything else said "that password isn't
  // right" before, which sent people in circles over a captcha or a misconfiguration.
  const code = String(body.error_code ?? body.error ?? "");
  const detail = String(body.msg ?? body.error_description ?? "");
  if (code === "invalid_credentials" || /invalid login credentials/i.test(detail)) {
    return { ok: false, reason: "invalid", message: t("auth.password.wrong") };
  }
  if (res.status === 429 || code === "over_request_rate_limit") {
    return { ok: false, reason: "rate_limited", message: t(sendFailureReasonKey("rate_limited")) };
  }
  if (/captcha/i.test(code) || /captcha/i.test(detail)) {
    console.error(`[auth] password sign-in captcha: ${res.status} ${code} ${detail}`);
    return { ok: false, reason: "captcha", message: t(sendFailureReasonKey("captcha")) };
  }
  console.error(`[auth] password sign-in: ${res.status} ${code} ${detail}`);
  return { ok: false, reason: "failed", message: t(sendFailureReasonKey("failed")) };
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
