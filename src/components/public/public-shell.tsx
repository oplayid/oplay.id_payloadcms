import type { ReactNode } from 'react'
import Link from 'next/link'

import { AppLocaleSwitcher } from '@/components/ui/AppLocaleSwitcher'
import type { MessageKey } from '@/i18n/messages'
import { translate } from '@/i18n/messages'
import type { TenantBranding } from '@/lib/webbuilder/tenantBranding'

export type PublicNavItem = {
  href: string
  labelKey: MessageKey
}

/** Shell generik untuk permukaan publik di luar Web Builder. */
export default function PublicShell({
  children,
  branding,
  locale,
  nav = [],
  footer,
  homeHref = '/',
}: {
  children: ReactNode
  branding: TenantBranding
  locale: string
  nav?: PublicNavItem[]
  footer?: string
  homeHref?: string
}) {
  return (
    <div className="min-h-screen bg-background text-foreground">
      <header className="border-b border-border bg-surface/80 backdrop-blur">
        <div className="mx-auto flex w-full max-w-6xl items-center justify-between gap-4 px-4 py-4">
          <Link className="flex items-center gap-2 font-semibold" href={homeHref}>
            {branding.logoLight ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img alt="" className="h-8 w-auto" src={branding.logoLight} />
            ) : null}
            <span>{branding.brandName}</span>
          </Link>
          <div className="flex items-center gap-4">
            {nav.map((item) => (
              <Link
                className="text-sm text-muted-foreground transition-colors hover:text-foreground"
                href={item.href}
                key={item.href}
              >
                {translate(locale, item.labelKey)}
              </Link>
            ))}
            <AppLocaleSwitcher />
          </div>
        </div>
      </header>
      <main className="mx-auto w-full max-w-6xl px-4 py-10">{children}</main>
      {footer ? (
        <footer className="border-t border-border py-6 text-center text-xs text-muted-foreground">
          {footer}
        </footer>
      ) : null}
    </div>
  )
}
