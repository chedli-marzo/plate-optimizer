import { Mail } from "lucide-react"
import { getTranslations } from "next-intl/server"
import Link from "next/link"

import { AUTH_ROUTES } from "@/modules/auth/constants/auth-routes"

import { SITE_NAME, SOCIAL_LINKS } from "../_config/site"
import { MARKETING_ROUTES } from "../_config/routes"
import { Container } from "./container"
import { MarketingLogo } from "./marketing-logo"

/**
 * Marketing footer (FT-110). Server Component. Product links resolve to real routes; Contact is a real
 * `mailto:`; social links are external. Legal entries (Privacy/Terms) are shown as muted "soon" labels
 * rather than dead `#` links — writing real legal copy is out of scope, and a dead link fails a11y/SEO
 * (mirrors the app-shell `disabled` nav precedent). The current year is baked at build (static page).
 */
export async function MarketingFooter() {
  const t = await getTranslations("marketing")
  const year = new Date().getFullYear()

  const productLinks = [
    { href: `${MARKETING_ROUTES.home}#features`, label: t("nav.features") },
    { href: MARKETING_ROUTES.pricing, label: t("nav.pricing") },
    { href: MARKETING_ROUTES.faq, label: t("nav.faq") },
    { href: MARKETING_ROUTES.sampleReport, label: t("footer.sampleReport") },
  ]
  const resourceLinks = [
    { href: MARKETING_ROUTES.blog, label: t("nav.blog") },
    { href: AUTH_ROUTES.login, label: t("nav.login") },
    { href: AUTH_ROUTES.register, label: t("nav.getStarted") },
  ]

  return (
    <footer className="border-t border-border">
      <Container>
        <div className="grid gap-10 py-12 sm:grid-cols-2 lg:grid-cols-4">
          <div className="flex flex-col gap-4">
            <MarketingLogo />
            <p className="max-w-xs text-sm text-muted-foreground">{t("footer.tagline")}</p>
            <div className="flex items-center gap-2">
              <a
                href={SOCIAL_LINKS.linkedin}
                target="_blank"
                rel="noopener noreferrer"
                aria-label="LinkedIn"
                className="rounded-md p-2 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
              >
                <LinkedinIcon />
              </a>
              <a
                href={SOCIAL_LINKS.github}
                target="_blank"
                rel="noopener noreferrer"
                aria-label="GitHub"
                className="rounded-md p-2 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
              >
                <GithubIcon />
              </a>
              <a
                href={`mailto:${SOCIAL_LINKS.contactEmail}`}
                aria-label={t("footer.contact")}
                className="rounded-md p-2 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
              >
                <Mail className="size-4" />
              </a>
            </div>
          </div>

          <FooterColumn heading={t("footer.product")}>
            {productLinks.map((l) => (
              <FooterLink key={l.href} href={l.href} label={l.label} />
            ))}
          </FooterColumn>

          <FooterColumn heading={t("footer.resources")}>
            {resourceLinks.map((l) => (
              <FooterLink key={l.href} href={l.href} label={l.label} />
            ))}
          </FooterColumn>

          <FooterColumn heading={t("footer.legal")}>
            <FooterSoon label={t("footer.privacy")} soon={t("footer.soon")} />
            <FooterSoon label={t("footer.terms")} soon={t("footer.soon")} />
            <li>
              <a
                href={`mailto:${SOCIAL_LINKS.contactEmail}`}
                className="text-sm text-muted-foreground transition-colors hover:text-foreground"
              >
                {t("footer.contact")}
              </a>
            </li>
          </FooterColumn>
        </div>

        <div className="flex flex-col items-center justify-between gap-2 border-t border-border py-6 text-sm text-muted-foreground sm:flex-row">
          <p>{t("footer.copyright", { year, name: SITE_NAME })}</p>
          <p>{t("footer.builtWith")}</p>
        </div>
      </Container>
    </footer>
  )
}

function FooterColumn({ heading, children }: { heading: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-3">
      <h2 className="text-sm font-semibold text-foreground">{heading}</h2>
      <ul className="flex flex-col gap-2">{children}</ul>
    </div>
  )
}

function FooterLink({ href, label }: { href: string; label: string }) {
  return (
    <li>
      <Link
        href={href}
        className="text-sm text-muted-foreground transition-colors hover:text-foreground"
      >
        {label}
      </Link>
    </li>
  )
}

/** Brand glyphs — lucide-react v1.x dropped brand icons, so LinkedIn/GitHub are inlined (no external
 * asset, themes via `currentColor`). Decorative: labelled by the wrapping anchor's `aria-label`. */
function LinkedinIcon() {
  return (
    <svg viewBox="0 0 24 24" className="size-4 fill-current" aria-hidden="true" focusable="false">
      <path d="M20.45 20.45h-3.55v-5.57c0-1.33-.03-3.04-1.85-3.04-1.85 0-2.14 1.45-2.14 2.94v5.67H9.36V9h3.41v1.56h.05c.47-.9 1.63-1.85 3.36-1.85 3.6 0 4.27 2.37 4.27 5.45v6.29zM5.34 7.43a2.06 2.06 0 1 1 0-4.12 2.06 2.06 0 0 1 0 4.12zM7.12 20.45H3.56V9h3.56v11.45zM22.22 0H1.77C.79 0 0 .77 0 1.72v20.56C0 23.23.79 24 1.77 24h20.45c.98 0 1.78-.77 1.78-1.72V1.72C24 .77 23.2 0 22.22 0z" />
    </svg>
  )
}

function GithubIcon() {
  return (
    <svg viewBox="0 0 24 24" className="size-4 fill-current" aria-hidden="true" focusable="false">
      <path d="M12 .3a12 12 0 0 0-3.8 23.4c.6.1.8-.3.8-.6v-2c-3.3.7-4-1.6-4-1.6-.6-1.4-1.3-1.8-1.3-1.8-1.1-.7.1-.7.1-.7 1.2.1 1.8 1.2 1.8 1.2 1.1 1.8 2.8 1.3 3.5 1 .1-.8.4-1.3.8-1.6-2.7-.3-5.5-1.3-5.5-5.9 0-1.3.5-2.4 1.2-3.2-.1-.3-.5-1.5.1-3.2 0 0 1-.3 3.3 1.2a11.5 11.5 0 0 1 6 0c2.3-1.5 3.3-1.2 3.3-1.2.6 1.7.2 2.9.1 3.2.8.8 1.2 1.9 1.2 3.2 0 4.6-2.8 5.6-5.5 5.9.4.4.8 1.1.8 2.2v3.3c0 .3.2.7.8.6A12 12 0 0 0 12 .3z" />
    </svg>
  )
}

function FooterSoon({ label, soon }: { label: string; soon: string }) {
  return (
    <li className="flex items-center gap-2 text-sm text-muted-foreground">
      {label}
      <span className="rounded-full bg-muted px-1.5 py-0.5 text-[0.65rem] font-medium text-muted-foreground">
        {soon}
      </span>
    </li>
  )
}
