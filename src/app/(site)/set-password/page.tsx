import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { requireUser, SET_PASSWORD_PATH } from "@/lib/auth";
import { safeNextPath } from "@/lib/redirect";
import SiteHeader from "@/components/SiteHeader";
import { PageHeader } from "@/design";
import SetPasswordForm from "./SetPasswordForm";
import s from "./set-password.module.css";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("auth.setPassword");
  return { title: t("metaTitle"), robots: { index: false, follow: false } };
}

// Adding a password (it's optional: code and Google sign-in work without one), and where sign-up
// lands if the password chosen there couldn't be saved. The password goes through gventz-api, so
// profiles.password_set_at stays true to what happened.
export default async function SetPasswordPage({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const sp = await searchParams;
  await requireUser(SET_PASSWORD_PATH);
  const t = await getTranslations("auth.setPassword");
  return (
    <>
      <SiteHeader />
      <main className={s.page}>
        <PageHeader title={t("title")} subtitle={t("subtitle")} />
        <SetPasswordForm next={safeNextPath(sp.next ?? null, "/")} />
      </main>
    </>
  );
}
