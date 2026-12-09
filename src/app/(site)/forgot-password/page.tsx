import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import SiteHeader from "@/components/SiteHeader";
import { PageHeader } from "@/design";
import ForgotPasswordForm from "./ForgotPasswordForm";
import s from "../set-password/set-password.module.css";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("auth.forgotPassword");
  return { title: t("metaTitle"), robots: { index: false, follow: false } };
}

// Change 9: open to signed-out visitors -- the whole point is that they can't get in.
export default async function ForgotPasswordPage() {
  const t = await getTranslations("auth.forgotPassword");
  return (
    <>
      <SiteHeader back="/sign-in" />
      <main className={s.page}>
        <PageHeader title={t("title")} subtitle={t("subtitle")} />
        <ForgotPasswordForm />
      </main>
    </>
  );
}
