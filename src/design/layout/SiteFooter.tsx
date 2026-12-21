import Link from "next/link";
import { getTranslations } from "next-intl/server";
import FooterWordmark from "@/app/FooterWordmark";
import LanguageSwitcher from "@/components/LanguageSwitcher";
import SocialLinks from "@/components/SocialLinks";
import { SUPPORT_PORTAL_URL } from "@/lib/contact";
import "./site-footer.css";

// The one site footer (Change 4, DS4): the big wordmark, link columns, social links, language, the
// legal links and the Hivaprod line. Four columns, each destination listed once (review of staging,
// 2026-12-20). Always dark (data-theme="dark" fixes its tokens), whatever theme the page is in.
export default async function SiteFooter() {
  const t = await getTranslations("home");
  return (
    <footer className="site-footer" data-theme="dark">
      <FooterWordmark />
      <div className="site-footer-main">
        <div className="site-footer-brand">
          <Link href="/" className="site-footer-logo">G-vent<b>Z</b></Link>
          <p>{t("footer.tagline")}</p>
        </div>
        <div>
          <p className="site-footer-title">{t("footer.discover.title")}</p>
          <nav className="site-footer-links" aria-label={t("footer.discover.title")}>
            <Link href="/discover">{t("footer.discover.allEvents")}</Link>
            <Link href="/pricing">{t("footer.discover.pricing")}</Link>
          </nav>
        </div>
        <div>
          <p className="site-footer-title">{t("footer.hosts.title")}</p>
          <nav className="site-footer-links" aria-label={t("footer.hosts.title")}>
            <Link href="/host/events/new">{t("footer.hosts.host")}</Link>
            <Link href="/host/payouts">{t("footer.hosts.payouts")}</Link>
          </nav>
        </div>
        <div>
          <p className="site-footer-title">{t("footer.company.title")}</p>
          <nav className="site-footer-links" aria-label={t("footer.company.title")}>
            <Link href="/about">{t("footer.company.about")}</Link>
            <Link href="/help#contact">{t("footer.company.business")}</Link>
          </nav>
        </div>
        <div>
          <p className="site-footer-title">{t("footer.support.title")}</p>
          <nav className="site-footer-links" aria-label={t("footer.support.title")}>
            <Link href="/help">{t("footer.support.help")}</Link>
            <Link href="/refunds">{t("footer.support.refunds")}</Link>
            <a href={SUPPORT_PORTAL_URL} target="_blank" rel="noopener noreferrer">{t("footer.support.portal")}</a>
          </nav>
        </div>
      </div>
      <div className="site-footer-bottom">
        <div className="site-footer-meta">
          <p>{t("footer.rights", { year: new Date().getFullYear() })}</p>
          <SocialLinks />
          <LanguageSwitcher className="lang-menu-up" />
        </div>
        <nav className="site-footer-legal" aria-label={t("footer.legal.label")}>
          <Link href="/terms">{t("footer.legal.terms")}</Link>
          <Link href="/privacy">{t("footer.legal.privacy")}</Link>
        </nav>
      </div>
      {/* Hivaprod publishes G-ventZ. A link follows once the corporate site is up. */}
      <div className="site-footer-powered">
        <p>{t("footer.poweredBy")}</p>
      </div>
    </footer>
  );
}
