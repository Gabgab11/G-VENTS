"use client";

import { useRef, useState, useTransition, type FormEvent } from "react";
import { useTranslations } from "next-intl";
import { Banner, Button, Card, CardHeader, Field, Input } from "@/design";
import Turnstile, { type TurnstileHandle } from "@/components/Turnstile";
import { env } from "@/lib/env";
import { PASSWORD_MIN, passwordProblem } from "@/lib/password";
import { changePassword } from "./actions";
import s from "./account.module.css";

// Change 9: changing the password needs the current one, which is the re-authentication: a session
// left open on a shared machine can't quietly take the account over. gventz-api checks it against
// Supabase, which is captcha-protected, so the robot check is here too when one is configured.
// An account without a password (code or Google sign-in, 2026-12-10) can add one: no current
// password to give, and the API allows a first password with the session alone.
export default function ChangePasswordSection({ passwordSet }: { passwordSet: boolean }) {
  const t = useTranslations("account.page.password");
  const siteKey = env.turnstileSiteKey;
  const [current, setCurrent] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [show, setShow] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const [pending, start] = useTransition();
  const [captchaToken, setCaptchaToken] = useState<string | null>(null);
  const captcha = useRef<TurnstileHandle>(null);

  const problem = passwordProblem(password, confirm);
  const mismatch = problem === "mismatch" && confirm.length > 0;
  const ready = (!passwordSet || current.length > 0) && problem === null;

  function submit(event: FormEvent) {
    event.preventDefault();
    if (!ready || pending) return;
    if (siteKey && !captchaToken) return setError(t("captchaWait"));
    setError(null);
    setDone(false);
    start(async () => {
      const result = await changePassword({ current, password, confirm, captchaToken: siteKey ? captchaToken : null }).catch(
        () => ({ ok: false, message: t("failed") }) as const,
      );
      captcha.current?.reset();
      setCaptchaToken(null);
      if (!result.ok) return setError(result.message);
      setCurrent("");
      setPassword("");
      setConfirm("");
      setDone(true);
    });
  }

  return (
    <Card as="section" id="password">
      <CardHeader title={t("title")} />
      <form onSubmit={submit} className={s.passwordForm}>
        <p className={s.passwordIntro}>{passwordSet ? t("intro") : t("introNone")}</p>
        {done && <Banner tone="success" title={passwordSet ? t("saved") : t("added")} />}
        {error && <Banner tone="danger" title={error} />}
        {passwordSet && (
          <Field label={t("currentLabel")}>
            <Input name="current" type={show ? "text" : "password"} autoComplete="current-password" required
              value={current} onChange={(e) => setCurrent(e.target.value)} />
          </Field>
        )}
        <Field label={t("newLabel")} hint={t("hint", { min: PASSWORD_MIN })}>
          <Input name="password" type={show ? "text" : "password"} autoComplete="new-password" required
            value={password} onChange={(e) => setPassword(e.target.value)} />
        </Field>
        <Field label={t("confirmLabel")} error={mismatch ? t("mismatch") : undefined}>
          <Input name="confirm" type={show ? "text" : "password"} autoComplete="new-password" required
            value={confirm} onChange={(e) => setConfirm(e.target.value)} />
        </Field>
        <Button type="button" variant="ghost" size="sm" onClick={() => setShow((v) => !v)} aria-pressed={show}>
          {show ? t("hide") : t("show")}
        </Button>
        {siteKey && <Turnstile ref={captcha} siteKey={siteKey} onToken={setCaptchaToken} onError={() => setError(t("failed"))} />}
        <Button variant="primary" type="submit" loading={pending} disabled={!ready || pending}>
          {pending ? t("saving") : passwordSet ? t("save") : t("add")}
        </Button>
      </form>
    </Card>
  );
}
