"use client";

import { markLeavingSignIn } from "@/lib/auth-floor";
import { IDLE_LIMIT_MS } from "@/lib/idle-sign-out";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { useTranslations } from "next-intl";
import Link from "next/link";
import { pageFonts } from "@/app/fonts";
import { finishSignUp, sendEmailCode, signInWithPassword, startGoogleSignIn, startSignUp, verifyEmailCode } from "@/app/(site)/auth/actions";
import { PASSWORD_MIN } from "@/lib/password";
import type { AuthMode } from "@/lib/email-code";
import { safeNextPath } from "@/lib/redirect";
import BackLink from "@/components/BackLink";
import OtpInput from "@/components/OtpInput";
import Turnstile, { type TurnstileHandle } from "@/components/Turnstile";
import { env } from "@/lib/env";
import ColorModeToggle from "@/components/ColorModeToggle";

// Log in and sign up share one screen (2026-12-10). Log in has three equal ways in: email and
// password, a 6-digit emailed code, or Google. Sign up is email and a chosen password, then the
// emailed code to confirm the address; the password is saved only once the code is right. Log in
// only sends codes to existing accounts, so a typo or a new visitor is pointed to sign up instead
// of silently creating one. Google does both. Every Supabase call runs in a
// server action (src/app/auth/actions.ts): the browser never talks to Supabase. The picture (`art`,
// SignInArt) is rendered on the server by the page, so its text is translated there.
//
// `adminIntro` makes it the admin dashboard's own sign-in (/admin/sign-in): email code only (no Google, no
// sign-up link), English like the rest of the admin pages (D69), and it always returns to the
// admin area. It may create the account on first sign-in, so a newly added staff address can get
// in; that's no more than the public sign-up allows. Being let into the dashboard is still decided
// by the API (staff list and two-step sign-in), not by this page.
export default function AuthScreen({ mode, art, adminIntro }: { mode: AuthMode; art: ReactNode; adminIntro?: ReactNode }) {
  const admin = adminIntro !== undefined;
  const t = useTranslations("auth.screen");
  const tp = useTranslations("auth.password");
  const tr = useTranslations();
  const [email, setEmail] = useState("");
  const [sent, setSent] = useState(false);
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [next, setNext] = useState("");
  // Bot protection (FR-1.7): with a site key set, a code is only requested with a Turnstile token.
  const siteKey = env.turnstileSiteKey;
  const [captchaToken, setCaptchaToken] = useState<string | null>(null);
  const captcha = useRef<TurnstileHandle>(null);
  // Visitors who tapped a "Create event" button see a sign-up welcome.
  const [fromCreate, setFromCreate] = useState(false);
  // Sent here by the idle sign-out (src/components/IdleSignOut.tsx): say why.
  const [signedOutIdle, setSignedOutIdle] = useState(false);
  // Sent back by the admin dashboard: staff sign in there with the emailed code, not a password.
  const [codeRequired, setCodeRequired] = useState(false);
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    setFromCreate(["/events/new", "/host/events/new"].includes(params.get("next") ?? ""));
    const n = params.get("next");
    setNext(n ? `?next=${encodeURIComponent(safeNextPath(n, "/my-tickets"))}` : "");
    if (params.get("error") === "google") setError(t("googleDidntFinish"));
    setSignedOutIdle(params.get("reason") === "idle");
    setCodeRequired(params.get("reason") === "code");
  }, [t]);

  function nextPath() {
    const fallback = admin ? "/admin" : "/my-tickets";
    // No (or an unsafe) `next`: a guest's tickets, not the host dashboard (D82).
    if (typeof window === "undefined") return fallback;
    const next = safeNextPath(new URLSearchParams(window.location.search).get("next"), fallback);
    // The admin sign-in only ever leads into the admin area.
    return admin && next !== "/admin" && !next.startsWith("/admin/") && !next.startsWith("/admin?") ? fallback : next;
  }

  // Google returns to /auth/callback, which sets the session and continues to `next`.
  async function continueWithGoogle() {
    setError(null);
    setBusy(true);
    const result = await startGoogleSignIn(nextPath()).catch(() => ({ error: t("googleUnavailable") }));
    if ("url" in result) {
      markLeavingSignIn();
      window.location.href = result.url;
      return;
    }
    setBusy(false);
    setError(result.error);
  }

  /** Each Turnstile token works once: get a fresh one for the next request. */
  function freshCaptcha() {
    captcha.current?.reset();
    setCaptchaToken(null);
  }
  const failed = () => ({ ok: false, reason: "failed", message: tr("shared.emailCode.sendFailed") }) as const;

  function leave(path: string) {
    markLeavingSignIn();
    // replace, not a new entry: the sign-in page doesn't stay in this tab's history.
    window.location.replace(path);
  }

  /** Email me a code: the admin screen's only way in, and "instead of a password" on log in. */
  async function sendCode(e?: React.FormEvent) {
    e?.preventDefault();
    setError(null);
    if (siteKey && !captchaToken) return setError(t("captchaWait"));
    setBusy(true);
    const result = await sendEmailCode({ email, mode: admin ? "signup" : "signin", admin, captchaToken: siteKey ? captchaToken : null }).catch(failed);
    setBusy(false);
    freshCaptcha();
    if (!result.ok) return setError(result.message);
    setPassword("");
    setSent(true);
  }

  /** Log in with email and password: signed in straight away, no code. */
  async function logIn(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (siteKey && !captchaToken) return setError(t("captchaWait"));
    setBusy(true);
    const result = await signInWithPassword({ email, password, captchaToken: siteKey ? captchaToken : null }).catch(failed);
    freshCaptcha();
    if (!result.ok) {
      setBusy(false);
      return setError(result.message);
    }
    setPassword("");
    leave(nextPath());
  }

  /** Sign up, step 1: choose a password, then we email the code. The password stays here until then. */
  async function signUp(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (password !== confirm) return setError(tr("auth.setPassword.mismatch"));
    if (siteKey && !captchaToken) return setError(t("captchaWait"));
    setBusy(true);
    const result = await startSignUp({ email, password, confirm, captchaToken: siteKey ? captchaToken : null }).catch(failed);
    setBusy(false);
    freshCaptcha();
    if (!result.ok) return setError(result.message);
    setSent(true);
  }

  async function verifyCode(code: string) {
    setError(null);
    setBusy(true);
    const signingUp = mode === "signup" && !admin;
    const result = await (signingUp ? finishSignUp({ email, code, password }) : verifyEmailCode({ email, code })).catch(
      () => ({ ok: false, message: t("verifyFailed") }) as const,
    );
    setBusy(false);
    if (!result.ok) return setError(result.message);
    setPassword("");
    setConfirm("");
    // Signed in, but the chosen password couldn't be saved: let them set it again.
    if ("passwordSaved" in result && !result.passwordSaved) return leave(`/set-password?next=${encodeURIComponent(nextPath())}`);
    leave(nextPath());
  }

  const passwordInput = (id: string, value: string, onChange: (v: string) => void, autoComplete: string) => (
    <div className="si-password">
      <input id={id} className="si-input" type={showPassword ? "text" : "password"} required autoComplete={autoComplete}
        value={value} onChange={(e) => onChange(e.target.value)} />
      <button type="button" className="si-reveal" onClick={() => setShowPassword((v) => !v)} aria-pressed={showPassword} aria-controls={id}>
        {showPassword ? tp("hide") : tp("show")}
      </button>
    </div>
  );
  const robotCheck = siteKey ? <Turnstile ref={captcha} siteKey={siteKey} onToken={setCaptchaToken} onError={() => setError(t("captchaLoad"))} /> : null;

  return (
    <main className={`si ${pageFonts}`}>
      <section className="si-panel">
        <header className="si-top">
          <Link href="/" className="si-logo">G-vent<b>Z</b></Link>
          <div className="si-top-right">
            <ColorModeToggle />
            <BackLink fallback="/" label={t("back")} />
          </div>
        </header>

        <div className="si-body">
          {!sent ? (
            <>
              {admin ? adminIntro : (
              <>
              <p className="si-eyebrow">{mode === "signin" ? t("signin.eyebrow") : fromCreate ? t("signup.eyebrowCreate") : t("signup.eyebrow")}</p>
              <h1 className="si-title">
                {mode === "signin" ? (fromCreate ? t("signin.titleCreate") : t("signin.title")) : fromCreate ? t("signup.titleCreate") : t("signup.title")}
              </h1>
              <p className="si-sub">
                {mode === "signin"
                  ? t("signin.sub")
                  : fromCreate
                    ? t("signup.subCreate")
                    : t("signup.sub")}
              </p>
              </>
              )}
              {signedOutIdle && <p className="muted" role="status">{t("signedOutIdle", { minutes: IDLE_LIMIT_MS / 60_000 })}</p>}
              {codeRequired && admin && <p className="muted" role="status">{t("adminCodeRequired")}</p>}

              {!admin && (<>
              <button type="button" className="si-google" onClick={continueWithGoogle} disabled={busy}>
                <svg width="18" height="18" viewBox="0 0 48 48" aria-hidden="true">
              <path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z" />
              <path fill="#FF3D00" d="M6.3 14.7l6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z" />
              <path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-8l-6.5 5C9.5 39.6 16.2 44 24 44z" />
              <path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z" />
            </svg>
                {t("google")}
              </button>
              <div className="si-divider" role="separator"><span>{t("divider")}</span></div>
              </>)}
              {admin ? (
                <form onSubmit={sendCode} className="si-form">
                  <label className="si-label" htmlFor="sign-in-email">{t("emailLabel")}</label>
                  <input id="sign-in-email" className="si-input" type="email" required autoFocus autoComplete="email" value={email}
                    onChange={(e) => setEmail(e.target.value)} placeholder={t("emailPlaceholder")} />
                  {robotCheck}
                  <button className="si-primary" type="submit" disabled={busy}>{busy ? t("sending") : t("send")}</button>
                </form>
              ) : mode === "signin" ? (
                <form onSubmit={logIn} className="si-form">
                  <label className="si-label" htmlFor="sign-in-email">{t("emailLabel")}</label>
                  <input id="sign-in-email" className="si-input" type="email" required autoFocus autoComplete="email" value={email}
                    onChange={(e) => setEmail(e.target.value)} placeholder={t("emailPlaceholder")} />
                  <label className="si-label" htmlFor="sign-in-password">{tp("label")}</label>
                  {passwordInput("sign-in-password", password, setPassword, "current-password")}
                  {robotCheck}
                  {/* Two equal ways in, side by side: the password, or a code to the same address. */}
                  <div className="si-actions">
                    <button className="si-primary" type="submit" disabled={busy}>{busy ? tp("checking") : tp("logIn")}</button>
                    <button type="button" className="si-secondary" onClick={() => void sendCode()} disabled={busy}>
                      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                        <rect x="3" y="5" width="18" height="14" rx="2" /><path d="m3 7 9 6 9-6" />
                      </svg>
                      {busy ? t("sending") : t("sendInstead")}
                    </button>
                  </div>
                  {/* The email is not carried over in the URL; the reset page asks for it again. */}
                  <Link href="/forgot-password" className="si-link">{tp("forgot")}</Link>
                </form>
              ) : (
                <form onSubmit={signUp} className="si-form">
                  <label className="si-label" htmlFor="sign-in-email">{t("emailLabel")}</label>
                  <input id="sign-in-email" className="si-input" type="email" required autoFocus autoComplete="email" value={email}
                    onChange={(e) => setEmail(e.target.value)} placeholder={t("emailPlaceholder")} />
                  <label className="si-label" htmlFor="sign-up-password">{tp("create")}</label>
                  {passwordInput("sign-up-password", password, setPassword, "new-password")}
                  <p className="si-hint">{tp("hint", { min: PASSWORD_MIN })}</p>
                  <label className="si-label" htmlFor="sign-up-confirm">{tp("confirm")}</label>
                  {passwordInput("sign-up-confirm", confirm, setConfirm, "new-password")}
                  {robotCheck}
                  <button className="si-primary" type="submit" disabled={busy}>{busy ? t("sending") : tp("createAccount")}</button>
                </form>
              )}
            </>
          ) : (
            <div className="si-form">
              <p className="si-eyebrow">{t("code.eyebrow")}</p>
              <h1 className="si-title">{t("code.title")}</h1>
              <p className="si-sub">{t.rich(mode === "signin" && !admin ? "code.subSignin" : "code.sub", { email, address: (c) => <span className="auth-email">{c}</span> })}</p>
              <OtpInput length={6} onComplete={verifyCode} />
              {busy && <p className="muted" role="status">{t("code.checking")}</p>}
              <button type="button" className="si-link" onClick={() => { setSent(false); setError(null); }}>
                {t("code.differentEmail")}
              </button>
              {/* Log in by code answers the same for every address (no account is revealed), so a
                  mistyped address or a new visitor gets a next step here instead of a dead end. */}
              {mode === "signin" && !admin && (
                <p className="muted si-hint">
                  {t.rich("code.noCode", { link: (c) => <Link href={`/sign-up${next}`} className="gold">{c}</Link> })}
                </p>
              )}
            </div>
          )}

          {error && <p className="error si-error" role="alert">{error}</p>}

          {!sent && !admin && (
            <p className="si-switch">
              {mode === "signin" ? (
                <>{t.rich("switchToSignUp", { link: (c) => <Link href={`/sign-up${next}`} className="gold">{c}</Link> })}</>
              ) : (
                <>{t.rich("switchToSignIn", { link: (c) => <Link href={`/sign-in${next}`} className="gold">{c}</Link> })}</>
              )}
            </p>
          )}
        </div>

        <p className="si-legal">
          {t.rich("legal", { terms: (c) => <Link href="/terms">{c}</Link>, privacy: (c) => <Link href="/privacy">{c}</Link> })}
        </p>
      </section>

      {art}
    </main>
  );
}
