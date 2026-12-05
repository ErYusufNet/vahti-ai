"use client";

import { useEffect, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import { LocaleSwitcher } from "@/components/LocaleSwitcher";
import { securityPath } from "./security-path";

/** Tumman heron päällä läpinäkyvä header, joka muuttuu kiinteäksi vieritettäessä. */
export function MarketingHeader() {
  const t = useTranslations("Landing.nav");
  const locale = useLocale();
  const [solid, setSolid] = useState(false);

  useEffect(() => {
    const onScroll = () => setSolid(window.scrollY > 16);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  return (
    <header className={`mkt-header ${solid ? "mkt-header--solid" : ""}`}>
      <div className="mkt-shell mkt-header__inner">
        <Link href="/" className="mkt-brand">
          <span className="mkt-brand__dot" />
          Vahti&nbsp;AI
        </Link>

        <nav className="mkt-header__nav">
          <Link href="/for-clinics">{t("forClinics")}</Link>
          <Link href="/modules">{t("modules")}</Link>
          <Link href="/pricing">{t("pricing")}</Link>
          <Link href="/calculator">{t("calculator")}</Link>
          <Link href="/partners">{t("partners")}</Link>
          <Link href="/demo">{t("demo")}</Link>
          <Link href={securityPath(locale)}>{t("security")}</Link>
        </nav>

        <div className="mkt-header__right">
          <LocaleSwitcher />
          <Link href="/login" className="mkt-header__login">
            {t("login")}
          </Link>
          <Link href="/signup" className="mkt-btn mkt-btn--primary mkt-btn--sm">
            {t("signup")}
          </Link>
        </div>
      </div>
    </header>
  );
}
