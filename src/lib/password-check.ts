import "server-only";

import { env } from "@/lib/env";

/**
 * Change 9: is this the account's current password? Used when signing in and when changing it.
 *
 * Goes straight to Supabase's token endpoint rather than through the session client, so a correct
 * password does NOT create or replace a session on its own: signing in still needs the emailed code,
 * and changing a password must not quietly re-issue one.
 *
 * Reports what actually happened. An earlier version treated every 400 as a wrong password, which
 * made a captcha refusal look like a typo and sent people in circles.
 */
export type PasswordCheck = "ok" | "wrong" | "captcha" | "rate_limited" | "failed";

export async function checkPassword(email: string, password: string, captchaToken?: string): Promise<PasswordCheck> {
  let res: Response;
  let body: Record<string, unknown> = {};
  try {
    res = await fetch(`${env.supabaseUrl}/auth/v1/token?grant_type=password`, {
      method: "POST",
      headers: { apikey: env.supabaseAnonKey, "content-type": "application/json" },
      // Supabase takes the captcha token in the body (gotrue_meta_security), not as a header.
      body: JSON.stringify({ email, password, ...(captchaToken ? { gotrue_meta_security: { captcha_token: captchaToken } } : {}) }),
      signal: AbortSignal.timeout(10_000),
    });
    body = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  } catch {
    return "failed";
  }
  if (res.ok) return "ok";

  const code = String(body.error_code ?? body.error ?? "");
  const detail = String(body.msg ?? body.error_description ?? "");
  if (code === "invalid_credentials" || /invalid login credentials/i.test(detail)) return "wrong";
  if (res.status === 429 || code === "over_request_rate_limit") return "rate_limited";
  if (/captcha/i.test(code) || /captcha/i.test(detail)) {
    console.error(`[auth] password check captcha: ${res.status} ${code} ${detail}`);
    return "captcha";
  }
  console.error(`[auth] password check: ${res.status} ${code} ${detail}`);
  return "failed";
}
