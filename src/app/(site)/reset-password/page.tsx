import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { requireUser } from "@/lib/auth";
import SiteHeader from "@/components/SiteHeader";
import { PageHeader } from "@/design";
import SetPasswordForm from "../set-password/SetPasswordForm";
import s from "../set-password/set-password.module.css";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("auth.resetPassword");
  return { title: t("metaTitle"), robots: { index: false, follow: false } };
}

// Change 9: where the reset link lands. The link goes through /auth/callback, which exchanges it for
// a session, so by the time anyone is here they have proved they can read that mailbox. Choosing the
// new password reuses the set-password form, and goes through the API the same way, so
// profiles.password_set_at stays true to what happened.
// An account that never had a password can arrive here too, and simply gets its first one.
export default async function ResetPasswordPage() {
  await requireUser("/reset-password");
  const t = await getTranslations("auth.resetPassword");
  return (
    <>
      <SiteHeader />
      <main className={s.page}>
        <PageHeader title={t("title")} subtitle={t("subtitle")} />
        <SetPasswordForm next="/" ns="auth.resetPassword" />
      </main>
    </>
  );
}
