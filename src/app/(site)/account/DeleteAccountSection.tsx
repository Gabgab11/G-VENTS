"use client";

import { useState } from "react";
import { useFormStatus } from "react-dom";
import { useTranslations } from "next-intl";
import { Banner, Button, Card, CardHeader, Field, Input } from "@/design";
import { deleteAccount } from "./actions";
import s from "./account.module.css";

// The phrase the user types to confirm. It must match gventz-api's DELETE_CONFIRMATION exactly and
// stay the same in every language (the API compares against this literal), so it is never translated
// — only the sentence around it is. The server checks it again: this is a guard against slips.
const PHRASE = "delete my account";

export default function DeleteAccountSection({ failed }: { failed?: boolean }) {
  const t = useTranslations("account.page.danger");
  const [typed, setTyped] = useState("");
  const matches = typed.trim().toLowerCase() === PHRASE;

  return (
    <Card id="danger" as="section" className={s.dangerCard}>
      <CardHeader title={t("title")} />
      <form action={deleteAccount} className={s.dangerForm}>
        <p className={s.dangerIntro}>{t("intro")}</p>
        <ul className={s.dangerList}>
          <li>{t("consequenceEvents")}</li>
          <li>{t("consequenceData")}</li>
          <li>{t("consequenceSignIn")}</li>
        </ul>
        {failed ? <Banner tone="danger" title={t("failed")} /> : null}
        <Field label={t.rich("typeToConfirm", { phrase: PHRASE, b: (c) => <b>{c}</b> })}>
          <Input
            name="confirmation"
            value={typed}
            onChange={(e) => setTyped(e.target.value)}
            autoComplete="off"
            spellCheck={false}
            placeholder={PHRASE}
          />
        </Field>
        <DeleteButton enabled={matches} />
      </form>
    </Card>
  );
}

function DeleteButton({ enabled }: { enabled: boolean }) {
  const t = useTranslations("account.page.danger");
  const { pending } = useFormStatus();
  return (
    <Button variant="danger" type="submit" disabled={!enabled || pending} aria-disabled={!enabled || pending}>
      {t(pending ? "deleting" : "button")}
    </Button>
  );
}
