'use client'

import { usePathname, useRouter, useSearchParams } from 'next/navigation'
import { useTransition } from 'react'

import { translate } from '@/i18n/messages'
import { useAppLocale } from '@/i18n/useAppLocale'
import { cn } from '@/lib/legal/utils'

const OPTIONS = [7, 30, 90]

export function RangeTabs({ value }: { value: number }) {
  const router = useRouter()
  const locale = useAppLocale()
  const pathname = usePathname()
  const searchParams = useSearchParams()
  const [pending, startTransition] = useTransition()

  function select(days: number) {
    const params = new URLSearchParams(searchParams.toString())
    if (days === 30) params.delete('range')
    else params.set('range', String(days))
    const query = params.toString()
    startTransition(() => router.replace(query ? `${pathname}?${query}` : pathname))
  }

  return (
    <div
      aria-label={translate(locale, 'dashboard.home.range.aria')}
      className={cn(
        'inline-flex items-center gap-1 rounded-lg border border-zinc-200 bg-white p-1 dark:border-zinc-800 dark:bg-[#111113]',
        pending && 'opacity-60',
      )}
      role="group"
    >
      {OPTIONS.map((days) => (
        <button
          aria-pressed={value === days}
          className={cn(
            'app-focus-ring rounded-md px-3 py-1.5 text-xs font-medium transition-colors',
            value === days
              ? 'bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-950'
              : 'text-zinc-500 hover:bg-zinc-100 hover:text-zinc-950 dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-zinc-50',
          )}
          key={days}
          onClick={() => select(days)}
          type="button"
        >
          {translate(locale, 'dashboard.home.range.days', { days })}
        </button>
      ))}
    </div>
  )
}
