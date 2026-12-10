"use client";

import { useRef, useState, useTransition, type FormEvent } from "react";
import { useTranslations } from "next-intl";
import { sendPasswordReset } from "@/app/(site)/auth/actions";
import Turnstile, { type TurnstileHandle } from "@/components/Turnstile";
import { env } from "@/lib/env";
import { Banner, Button, Card, CardHeader, Field, Input } from "@/design";
import s from "../set-password/set-password.module.css";

// Change 9: asks Supabase to email a reset link. The answer never says whether the address has an
// account -- it always reports "if there is an account, the link is on its way" -- so this can't be
// used to find out who is registered here.
export default function ForgotPasswordForm() {
  const t = useTranslations("auth.forgotPassword");
  const siteKey = env.turnstileSiteKey;
  const [email, setEmail] = useState("");
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const [captchaToken, setCaptchaToken] = useState<string | null>(null);
  const captcha = useRef<TurnstileHandle>(null);

  function submit(event: FormEvent) {
    event.preventDefault();
    if (pending) return;
    if (siteKey && !captchaToken) return setError(t("captchaWait"));
    setError(null);
    start(async () => {
      const result = await sendPasswordReset({ email, captchaToken: siteKey ? captchaToken : null }).catch(
        () => ({ ok: false, message: t("failed") }) as const,
      );
      captcha.current?.reset();
      setCaptchaToken(null);
      if (!result.ok) return setError("message" in result ? result.message : t("failed"));
      setSent(true);
    });
  }

  if (sent) {
    return (
      <Card as="section" className={s.card}>
        <CardHeader title={t("sentTitle")} />
        <p className={s.intro}>{t("sentBody", { email })}</p>
      </Card>
    );
  }

  return (
    <Card as="section" className={s.card}>
      <CardHeader title={t("cardTitle")} />
      <form onSubmit={submit} className={s.form}>
        <p className={s.intro}>{t("intro")}</p>
        {error && <Banner tone="danger" title={error} />}
        <Field label={t("emailLabel")}>
          <Input name="email" type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
        </Field>
        {siteKey && <Turnstile ref={captcha} siteKey={siteKey} onToken={setCaptchaToken} onError={() => setError(t("failed"))} />}
        <Button variant="primary" size="lg" fullWidth type="submit" loading={pending} disabled={pending}>
          {pending ? t("sending") : t("send")}
        </Button>
      </form>
    </Card>
  );
}
