// Change 9: the account password. Sign-in is moving to a password plus the email code; accounts
// made before passwords existed are sent to /set-password before they can do anything else.
// Shared by the server action that sets it and the form that collects it, so both agree.

/** Supabase's own floor is 6; we ask for a little more. */
export const PASSWORD_MIN = 8;
/** bcrypt only uses the first 72 bytes, so anything longer would silently be cut short. */
export const PASSWORD_MAX_BYTES = 72;

export type SetPasswordResult = { ok: true } | { ok: false; message: string };

/** The same checks the action makes, for instant feedback in the form. */
export function passwordProblem(password: string, confirm: string): "tooShort" | "tooLong" | "mismatch" | null {
  if (password.length < PASSWORD_MIN) return "tooShort";
  if (new TextEncoder().encode(password).length > PASSWORD_MAX_BYTES) return "tooLong";
  if (password !== confirm) return "mismatch";
  return null;
}

/** Message keys (account.page.password) for what gventz-api answered to a password change. */
export type PasswordChangeProblem = "currentWrong" | "currentRequired" | "recentSignIn" | "breached" | "captcha" | "tooMany" | "tooShort" | "tooLong" | "failed";

/**
 * Maps the API's refusal to the message to show. gventz-api checks the current password itself
 * (2026-12-10), so its codes are the truth: a wrong current password must read as one, never as a
 * generic failure, and nothing here may turn a refusal into success.
 */
export function passwordChangeProblem(error: { status?: number; code?: string } | null): PasswordChangeProblem {
  switch (error?.code) {
    case "auth.current_password_wrong":
      return "currentWrong";
    case "auth.current_password_required":
      return "currentRequired";
    // A first password needs a fresh sign-in (gventz-api, audit 2026-12-11).
    case "auth.recent_sign_in_required":
      return "recentSignIn";
    case "account.password_breached":
      return "breached";
    case "auth.captcha_failed":
      return "captcha";
    case "auth.busy":
    case "rate_limit.exceeded":
      return "tooMany";
    case "account.password_too_short":
      return "tooShort";
    case "account.password_too_long":
      return "tooLong";
  }
  return error?.status === 429 ? "tooMany" : "failed";
}
