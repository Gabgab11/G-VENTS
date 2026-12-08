"use client";

import { useState, useTransition, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { setPassword } from "@/app/(site)/auth/actions";
import { PASSWORD_MIN, passwordProblem } from "@/lib/password";
import { Banner, Button, Card, CardHeader, Field, Input } from "@/design";
import s from "./set-password.module.css";

// The password is posted to the server action, which sets it through Supabase: the browser never
// talks to Supabase (the same rule as sign-in). Once it is set, everything that was refused works,
// so we go back where the person was heading.
export default function SetPasswordForm({ next }: { next: string }) {
  const t = useTranslations("auth.setPassword");
  const router = useRouter();
  const [password, setValue] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  const problem = passwordProblem(password, confirm);
  // Only nag about a mismatch once they have started typing the second one.
  const shown = problem === "mismatch" && confirm.length === 0 ? null : problem;

  function submit(event: FormEvent) {
    event.preventDefault();
    if (problem !== null || pending) return;
    setError(null);
    start(async () => {
      const result = await setPassword({ password, confirm });
      if (result.ok) {
        router.replace(next);
        router.refresh();
        return;
      }
      setError(result.message);
    });
  }

  return (
    <Card as="section" className={s.card}>
      <CardHeader title={t("cardTitle")} />
      <form onSubmit={submit} className={s.form}>
        <p className={s.intro}>{t("intro")}</p>
        {error && <Banner tone="danger" title={error} />}
        <Field label={t("passwordLabel")} hint={t("hint", { min: PASSWORD_MIN })}>
          <Input
            name="password"
            type="password"
            autoComplete="new-password"
            value={password}
            onChange={(e) => setValue(e.target.value)}
            required
          />
        </Field>
        <Field label={t("confirmLabel")} error={shown === "mismatch" ? t("mismatch") : undefined}>
          <Input
            name="confirm"
            type="password"
            autoComplete="new-password"
            value={confirm}
            onChange={(e) => setConfirm(e.target.value)}
            required
          />
        </Field>
        {shown === "tooLong" && <p className={s.note}>{t("tooLong")}</p>}
        <Button variant="primary" size="lg" fullWidth type="submit" loading={pending} disabled={problem !== null || pending}>
          {pending ? t("saving") : t("save")}
        </Button>
      </form>
    </Card>
  );
}
