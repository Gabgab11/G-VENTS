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
