'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'

import { translate } from '@/i18n/messages'
import { useAppLocale } from '@/i18n/useAppLocale'
import { cn } from '@/lib/legal/utils'

export function PortalNav() {
  const pathname = usePathname()
  const locale = useAppLocale()
  const active = pathname === '/portal' || pathname.startsWith('/portal/matters')

  return (
    <nav aria-label={translate(locale, 'portal.nav.ariaLabel')} className="flex items-center gap-1">
      <Link
        aria-current={active ? 'page' : undefined}
        className={cn(
          'app-focus-ring inline-flex rounded-lg px-2 py-1.5 text-[11px] font-medium transition-colors sm:px-2.5 sm:text-xs',
          active
            ? 'bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-950'
            : 'text-zinc-500 hover:bg-zinc-100 hover:text-zinc-950 dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-zinc-50',
        )}
        href="/portal"
      >
        {translate(locale, 'portal.nav.summary')}
      </Link>
      <Link
        className="app-focus-ring inline-flex rounded-lg px-2 py-1.5 text-[11px] font-medium text-zinc-500 transition-colors hover:bg-zinc-100 hover:text-zinc-950 sm:px-2.5 sm:text-xs dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-zinc-50"
        href="/"
      >
        {translate(locale, 'common.home')}
      </Link>
    </nav>
  )
}
