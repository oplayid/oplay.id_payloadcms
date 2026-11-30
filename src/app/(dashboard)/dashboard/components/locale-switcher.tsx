'use client'

import { Languages } from 'lucide-react'
import { useRouter } from 'next/navigation'
import { useSyncExternalStore, useTransition } from 'react'

import { setDashboardLocaleAction } from '@/app/dashboard-actions'
import { translate } from '@/i18n/messages'
import {
  DASHBOARD_LOCALE_COOKIE,
  normalizeDashboardLocale,
  type DashboardLocale,
} from '@/lib/dashboardLocale'
import { cn } from '@/lib/legal/utils'

const noopSubscribe = () => () => {}

function readLocaleCookie(): DashboardLocale {
  const entry = document.cookie
    .split(';')
    .map((item) => item.trim())
    .find((item) => item.startsWith(`${DASHBOARD_LOCALE_COOKIE}=`))
  return normalizeDashboardLocale(entry?.split('=')[1])
}

export function DashboardLocaleSwitcher() {
  const router = useRouter()
  const locale = useSyncExternalStore(noopSubscribe, readLocaleCookie, () => 'id' as DashboardLocale)
  const [pending, startTransition] = useTransition()

  function choose(next: DashboardLocale) {
    if (next === locale || pending) return
    startTransition(async () => {
      await setDashboardLocaleAction(next)
      router.refresh()
    })
  }

  return (
    <div
      aria-label={translate(locale, 'dashboard.shell.switchLanguage')}
      className="hidden items-center gap-1 rounded-lg border border-border bg-white p-0.5 sm:flex"
    >
      <Languages aria-hidden="true" className="ml-1.5 h-3.5 w-3.5 text-muted-foreground" />
      {(['id', 'en'] as const).map((option) => (
        <button
          aria-pressed={locale === option}
          className={cn(
            'rounded-md px-2 py-1 text-[11px] font-medium uppercase transition-colors',
            locale === option
              ? 'bg-primary text-primary-foreground'
              : 'text-muted-foreground hover:bg-muted',
          )}
          disabled={pending}
          key={option}
          onClick={() => choose(option)}
          type="button"
        >
          {option}
        </button>
      ))}
    </div>
  )
}
