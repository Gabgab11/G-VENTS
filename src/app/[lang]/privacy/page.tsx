import Link from "next/link";
import { getTranslations, setRequestLocale } from "next-intl/server";
import LegalDoc, { type LegalSection } from "@/components/LegalDoc";
import { withAlternates } from "@/i18n/seo";

export async function generateMetadata({ params }: { params: Promise<{ lang: string }> }) {
  const { lang } = await params;
  setRequestLocale(lang);
  const t = await getTranslations("legal.privacy");
  return withAlternates(params, "/privacy", { title: t("metaTitle") });
}

// PLACEHOLDER: mostly a section outline. Replace each "To be written" paragraph (legal.privacy.toBeWritten)
// with the reviewed policy text and set the effective date before paid tickets launch.
// Each section: [id, has its own first paragraph, bullets]. Text: legal.privacy.sections.{id}.{title, p1, b1..}.
// Sections in WRITTEN already have their full text: paragraphs p1..pN, bullets b1..bN, then a1..aN.
const SECTIONS: [string, boolean, number][] = [
  ["introduction", true, 0],
  ["informationWeCollect", false, 6],
  ["howWeUseYourInformation", false, 0],
  ["sharingWithEventHosts", false, 0],
  ["thirdPartyServices", false, 0],
  ["cookiesAndLocalStorage", false, 0],
  ["dataRetention", false, 0],
  ["yourRights", false, 0],
  ["security", false, 0],
  ["children", false, 0],
  ["changesToThisPolicy", false, 0],
  ["contactUs", false, 0],
];

const WRITTEN: Record<string, { p: number; b: number; a: number }> = {
  // Draft, pending legal review. Keep it in step with what the site stores: src/lib/supabase/options.ts
  // (sign-in cookies), the localStorage/sessionStorage keys, and the click-to-load map (ShowMap, LocationFields).
  cookiesAndLocalStorage: { p: 2, b: 8, a: 2 },
};

const range = (n: number, prefix: string) => Array.from({ length: n }, (_, i) => `${prefix}${i + 1}`);

export default async function Page({ params }: { params: Promise<{ lang: string }> }) {
  const { lang } = await params;
  setRequestLocale(lang);
  const t = await getTranslations("legal");
  const todo = t("privacy.toBeWritten");
  const sections: LegalSection[] = SECTIONS.map(([id, p1, b]) => {
    const written = WRITTEN[id];
    const key = (k: string) => t(`privacy.sections.${id}.${k}`);
    if (written) {
      return {
        title: key("title"),
        paragraphs: range(written.p, "p").map(key),
        bullets: range(written.b, "b").map(key),
        after: range(written.a, "a").map(key),
      };
    }
    return {
      title: key("title"),
      paragraphs: p1 ? [key("p1"), todo] : [todo],
      ...(b ? { bullets: range(b, "b").map(key) } : {}),
    };
  });
  return (
    <LegalDoc title={t("privacy.title")} effective={t("privacy.effective")} intro={t("privacy.intro")} sections={sections}
      notice={lang !== "en" ? t.rich("notice", { link: (c) => <Link href="/privacy" hrefLang="en">{c}</Link> }) : undefined} />
  );
}
