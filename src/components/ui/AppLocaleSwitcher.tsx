'use client'

import { Languages } from 'lucide-react'
import { useRouter } from 'next/navigation'
import { useTransition } from 'react'

import { setDashboardLocaleAction } from '@/app/dashboard-actions'
import { translate, type MessageKey } from '@/i18n/messages'
import { useAppLocale } from '@/i18n/useAppLocale'
import { cn } from '@/lib/legal/utils'

const OPTIONS = ['id', 'en'] as const

export function AppLocaleSwitcher({
  labelKey = 'common.switchLanguage',
  className,
}: {
  labelKey?: MessageKey
  className?: string
}) {
  const router = useRouter()
  const locale = useAppLocale()
  const [pending, startTransition] = useTransition()

  function choose(next: (typeof OPTIONS)[number]) {
    if (next === locale || pending) return
    startTransition(async () => {
      await setDashboardLocaleAction(next)
      router.refresh()
    })
  }

  return (
    <div className={cn('inline-flex items-center gap-0.5', className)} aria-label={translate(locale, labelKey)}>
      <Languages aria-hidden="true" className="h-3.5 w-3.5 text-zinc-400" strokeWidth={1.75} />
      {OPTIONS.map((option) => (
        <button
          aria-pressed={locale === option}
          className={cn(
            'app-focus-ring rounded px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide transition-colors',
            locale === option
              ? 'bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-950'
              : 'text-zinc-500 hover:bg-zinc-100 dark:hover:bg-zinc-800',
          )}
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
