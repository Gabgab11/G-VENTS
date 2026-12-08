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

// Change 9: sign-in is moving to a password plus the email code. Accounts made before passwords
// existed sign in with a code and land here: requireUser sends them to this page from everywhere
// else, and gventz-api refuses everything but GET /v1/me with auth.password_setup_required until
// the password is set. This page passes allowWithoutPassword, or it would send itself here for ever.
export default async function SetPasswordPage({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const sp = await searchParams;
  await requireUser(SET_PASSWORD_PATH, { allowWithoutPassword: true });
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
